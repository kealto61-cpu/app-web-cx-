#!/usr/bin/env bash
# Private PostgreSQL -> public-key encrypted archive -> S3-compatible bucket.
# Restore drill writes only to a newly created database via local PostgreSQL.
set -euo pipefail
umask 077
export AWS_PAGER='' AWS_CLI_AUTO_PROMPT=off AWS_IGNORE_CONFIGURED_ENDPOINT_URLS=true
unset AWS_DEBUG BASH_XTRACEFD
set +x

die(){ printf '%s\n' "$*" >&2; exit 1; }
for command in aws python3 age sha256sum; do
  command -v "$command" >/dev/null || die "Falta el ejecutable requerido: $command"
done
: "${QX_BACKUP_BUCKET:?Defina QX_BACKUP_BUCKET}"
: "${QX_BACKUP_ENDPOINT:?Defina QX_BACKUP_ENDPOINT HTTPS aprobado}"
prefix=${QX_BACKUP_PREFIX:-qx-respaldos}
action=${1:-}
case "$action" in backup) [[ $# == 1 ]] || die 'Uso: external-backup.sh backup';; restore-drill) [[ $# == 2 ]] || die 'Uso: external-backup.sh restore-drill ID_COPIA';; *) die 'Uso: external-backup.sh backup | restore-drill ID_COPIA';; esac

# The endpoint must be a hostname, not a URL carrying secrets, path, port or query.
python3 - "$QX_BACKUP_ENDPOINT" "$QX_BACKUP_BUCKET" "$prefix" <<'PY' || die 'Destino S3 inválido.'
import re, sys
from urllib.parse import urlsplit
url, bucket, prefix = sys.argv[1:]
try:
    p = urlsplit(url)
    valid_url = (p.scheme == 'https' and p.netloc == p.hostname and not p.query
                 and not p.fragment and p.path in ('','/')
                 and bool(re.fullmatch(r'(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?',p.hostname or ''))
                 and p.hostname not in ('localhost',) and not p.hostname.endswith(('.local','.localhost','.internal'))
                 and not re.fullmatch(r'[0-9.]+',p.hostname))
    valid_bucket = bool(re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{1,61})[a-z0-9]',bucket))
    valid_prefix = bool(re.fullmatch(r'[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*',prefix)) and len(prefix) <= 120
    sys.exit(0 if valid_url and valid_bucket and valid_prefix else 1)
except (ValueError, AttributeError):
    sys.exit(1)
PY
s3(){ aws --endpoint-url "$QX_BACKUP_ENDPOINT" --no-cli-pager s3api "$@"; }
temp=''
trap 'if [[ -n "$temp" && -d "$temp" ]]; then rm -rf -- "$temp"; fi' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if [[ "$action" == backup ]]; then
  command -v pg_dump >/dev/null || die 'Falta pg_dump.'
  : "${PGSERVICE:?Defina un servicio libpq de solo lectura para el origen}"
  : "${PGSERVICEFILE:?Defina el archivo de servicio libpq dedicado}"
  : "${QX_BACKUP_RECIPIENT:?Defina la clave pública age de respaldo}"
  [[ "$QX_BACKUP_RECIPIENT" =~ ^age1[a-z0-9]{58}$ ]] || die 'Se requiere una clave pública X25519 de age.'
  # Prevent ambient DB variables from silently overriding the configured service.
  unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGPASSWORD PGOPTIONS PGSSLROOTCERT PGSSLCERT PGSSLKEY PGPASSFILE
  export PGSSLMODE=verify-full
  # SSL overrides in a service definition win over PGSSLMODE; pass verify-full
  # as an explicit connection parameter, not alongside a password/URI.
  [[ "$PGSERVICE" =~ ^[A-Za-z0-9_.-]{1,80}$ ]] || die 'Nombre de servicio libpq inválido.'
  python3 - "$PGSERVICEFILE" "$PGSERVICE" "${QX_BACKUP_DB_PRIVATE_SUFFIX:-.railway.internal}" <<'PYDB' || die 'El origen no es un servicio libpq privado aprobado.'
import configparser, os, re, stat, sys
path, name, suffix = sys.argv[1:]
try:
    if not os.path.isabs(path) or (stat.S_IMODE(os.stat(path).st_mode) & 0o077):
        sys.exit(1)
    if not re.fullmatch(r'\.[a-z0-9-]+(?:\.[a-z0-9-]+)+', suffix):
        sys.exit(1)
    cfg = configparser.ConfigParser(interpolation=None)
    with open(path, encoding='utf-8') as f:
        cfg.read_file(f)
    c = cfg[name]
    host = c.get('host','')
    if (not re.fullmatch(r'[a-z0-9-]+(?:\.[a-z0-9-]+)+',host)
        or not host.endswith(suffix)
        or any(k not in ('host','port','dbname','user','sslrootcert','passfile','connect_timeout','sslmode') for k in c)
        or not c.get('dbname') or not c.get('user') or not os.path.isabs(c.get('sslrootcert',''))
        or not os.path.isabs(c.get('passfile',''))):
        sys.exit(1)
    if stat.S_IMODE(os.stat(c['passfile']).st_mode) & 0o077:
        sys.exit(1)
except (OSError, KeyError, ValueError, configparser.Error):
    sys.exit(1)
PYDB

  temp=$(mktemp -d)
  id=$(python3 -c 'from datetime import datetime,timezone; from secrets import token_hex; print(datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")+"-"+token_hex(12))')
  key="$prefix/$id.dump.age"
  archive="$temp/backup.age"
  # No unencrypted dump is written on the source host. Do not emit provider/DB diagnostic logs.
  if ! pg_dump --no-password --format=custom --no-owner --no-privileges --dbname="service=$PGSERVICE sslmode=verify-full" 2>/dev/null \
      | age --encrypt --recipient "$QX_BACKUP_RECIPIENT" --output "$archive" 2>/dev/null; then
    die 'No se generó una copia completa. Revise permisos, CA, TLS, disco y clave pública en el equipo autorizado.'
  fi
  [[ -s "$archive" ]] || die 'La copia cifrada está vacía.'
  length=$(wc -c <"$archive")
  [[ "$length" -le 5000000000 ]] || die 'La copia supera el límite de una subida; no se transfirió.'
  digest=$(sha256sum "$archive"); digest=${digest%% *}
  # Conditional creation prevents an existing key from being overwritten.
  # Digest travels as metadata in the same request, so there is no out-of-sync sidecar.
  if ! s3 put-object --bucket "$QX_BACKUP_BUCKET" --key "$key" --body "$archive" \
      --if-none-match '*' --content-type application/octet-stream --metadata "sha256=$digest" >/dev/null 2>&1; then
    die "Subida no confirmada (ID $id); revise el registro privado del proveedor antes de repetir."
  fi
  # Use an independent read-only restore identity to verify actual bytes periodically.
  printf 'Copia cifrada aceptada por el destino. ID=%s; bytes=%s; SHA-256=%s\n' "$id" "$length" "$digest"
  exit 0
fi

for command in pg_restore psql createdb; do
  command -v "$command" >/dev/null || die "Falta el ejecutable requerido: $command"
done
: "${QX_BACKUP_IDENTITY_FILE:?Indique la llave privada age desde el gestor de secretos autorizado}"
[[ -r "$QX_BACKUP_IDENTITY_FILE" ]] || die 'No se puede leer la llave privada.'
: "${QX_RESTORE_TMPDIR:=/dev/shm}"
[[ -d "$QX_RESTORE_TMPDIR" && -w "$QX_RESTORE_TMPDIR" ]] || die 'Falta directorio temporal privado sobre RAM o volumen cifrado.'
[[ "${QX_RESTORE_LOCAL_CONFIRM:-}" == 'POSTGRES_LOCAL_DESECHABLE' ]] || \
  die 'Confirme QX_RESTORE_LOCAL_CONFIRM=POSTGRES_LOCAL_DESECHABLE y use una instancia local aislada.'
id=$2
[[ "$id" =~ ^[0-9]{8}T[0-9]{6}Z-[0-9a-f]{24}$ ]] || die 'ID de copia inválido.'
# New target: never accept a URL, service name, target database name or remote host.
# Set all network selections explicitly; block ambient libpq overrides.
local_port=${QX_RESTORE_LOCAL_PORT:-5432}
[[ "$local_port" =~ ^[0-9]{1,5}$ && "$local_port" -ge 1 && "$local_port" -le 65535 ]] || die 'Puerto local inválido.'
unset PGSERVICE PGSERVICEFILE PGHOST PGHOSTADDR PGPORT PGDATABASE PGOPTIONS PGPASSWORD PGSSLROOTCERT PGSSLCERT PGSSLKEY
export PGSSLMODE=disable
connection=(--host 127.0.0.1 --port "$local_port" --no-password)
if ! guard=$(psql "${connection[@]}" --dbname postgres -X -tA --set=ON_ERROR_STOP=1   --command "SELECT current_setting('qx.restore_drill',true);" 2>/dev/null); then
  die 'No se pudo comprobar la instancia de ensayos local.'
fi
[[ "$guard" == 'isolated' ]] || die 'Destino local sin marca de entorno aislado. No se descargó ni restauró la copia.' 
temp=$(mktemp -d -- "$QX_RESTORE_TMPDIR/qx-restore.XXXXXXXX")
archive="$temp/backup.age"
if ! digest=$(s3 get-object --bucket "$QX_BACKUP_BUCKET" --key "$prefix/$id.dump.age" \
    --query 'Metadata.sha256' --output text "$archive" 2>/dev/null); then
  die 'No se pudo descargar la copia solicitada del destino privado.'
fi
[[ "$digest" =~ ^[0-9a-f]{64}$ ]] || die 'El objeto no tiene un SHA-256 válido.'
printf '%s  %s\n' "$digest" "$archive" | sha256sum --check --status - || die 'Integridad de la copia no verificable.'
# Authenticate all encrypted bytes before pg_restore can issue any statements.
age --decrypt --identity "$QX_BACKUP_IDENTITY_FILE" --output "$temp/verified.dump" "$archive" 2>/dev/null || die 'Descifrado o autenticidad no verificables.'
pg_restore --list "$temp/verified.dump" >/dev/null 2>&1 || die 'El archivo no es una copia PostgreSQL compatible.'
target=$(python3 -c 'from secrets import token_hex; print("qx_restore_drill_"+token_hex(12))')
createdb "${connection[@]}" --maintenance-db postgres --template template0 "$target" 2>/dev/null || die 'No se pudo crear la base local nueva; no se ejecutó la restauración.'
if ! pg_restore "${connection[@]}" --dbname "$target" --single-transaction --exit-on-error \
      --no-owner --no-privileges "$temp/verified.dump" >/dev/null 2>&1; then
  die "Restauración fallida; destino aislado para diagnóstico: $target."
fi
# Avoid logging identifiers from the restored dataset.
psql "${connection[@]}" --dbname "$target" -X -tA --set=ON_ERROR_STOP=1 \
  --command "SELECT 'tablas restauradas: ' || count(*) FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema') AND table_type='BASE TABLE';" 2>/dev/null \
  || die "Restaurada la base local $target, pero falló la comprobación."
printf 'Restauración local terminada en %s. Falta validar la aplicación y eliminar la base desechable.\n' "$target"
