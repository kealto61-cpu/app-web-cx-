#!/usr/bin/env bash
# Run in a trusted Linux/WSL administrator shell from the extracted Servidor/ folder.
set -euo pipefail
umask 077
die(){ printf '%s\n' "$*" >&2; exit 1; }
[[ -f docker-compose.yml ]] || die 'Ejecuta desde la carpeta Servidor.'
for c in docker age mktemp sha256sum; do command -v "$c" >/dev/null || die "Falta $c."; done

temp=''
trap '[[ -z "$temp" ]] || rm -rf -- "$temp"' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
case "${1:-}" in
 backup)
  [[ $# == 2 ]] || die 'Uso: compose-backup.sh backup ARCHIVO.dump.age'
  : "${QX_BACKUP_RECIPIENT:?Configura la clave pública age.}"
  [[ "$QX_BACKUP_RECIPIENT" =~ ^age1[a-z0-9]{58}$ ]] || die 'Clave pública age X25519 no válida.'
  output=$2
  [[ "$output" == *.dump.age && ! -e "$output" && ! -L "$output" ]] || die 'Usa un nombre nuevo con extensión .dump.age.'
  temp=$(mktemp -d -- "$(dirname -- "$output")/.qx-copy.XXXXXX")
  # Custom-format dump stays in the pipeline, never on disk unencrypted.
  docker compose exec -T db sh -ec 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-password -Fc --no-owner --no-privileges' |
   age -r "$QX_BACKUP_RECIPIENT" -o "$temp/backup.age"
  [[ -s "$temp/backup.age" ]] || die 'Copia vacía.'
  ln -T -- "$temp/backup.age" "$output"
  sha256sum -- "$output"
  ;;
 restore-drill)
  [[ $# == 4 ]] || die 'Uso: compose-backup.sh restore-drill ARCHIVO.dump.age ENTORNO qx-restore-NOMBRE'
  : "${QX_BACKUP_IDENTITY_FILE:?Indica el archivo de llave privada age.}"
  [[ -r "$2" && -f "$3" && -r "$QX_BACKUP_IDENTITY_FILE" ]] || die 'No se puede leer la copia, configuración o llave.'
  [[ "$4" =~ ^qx-restore-[a-z0-9][a-z0-9-]{0,29}$ ]] || die 'El proyecto de restauración debe comenzar con qx-restore-.'
  docker --context default compose --env-file "$3" -p "$4" ps --status running --quiet db | grep -q . || die 'Primero levanta solo la BD del entorno aislado.'
  tmpdir=${QX_RESTORE_TMPDIR:-/dev/shm}
  [[ -d "$tmpdir" ]] || die 'Configura almacenamiento temporal en RAM o volumen cifrado.'
  temp=$(mktemp -d -- "$tmpdir/qx-restore.XXXXXX")
  # Validate authenticated encryption end-to-end before opening a write connection.
  age -d -i "$QX_BACKUP_IDENTITY_FILE" -o "$temp/verified.dump" -- "$2"
  localdb="qx_recuperada_$(date -u +%Y%m%d%H%M%S)_${RANDOM}_${RANDOM}"
  dc=(docker --context default compose --env-file "$3" -p "$4" exec -T db)
  "${dc[@]}" pg_restore --list <"$temp/verified.dump" >/dev/null
  "${dc[@]}" sh -ec 'exec createdb -U "$POSTGRES_USER" --no-password --template=template0 "$1"' sh "$localdb"
  "${dc[@]}" sh -ec 'exec pg_restore -U "$POSTGRES_USER" --no-password --single-transaction --exit-on-error --no-owner --no-privileges --dbname="$1"' sh "$localdb" <"$temp/verified.dump"
  "${dc[@]}" sh -ec 'exec psql -X -U "$POSTGRES_USER" --no-password -d "$1" -At -v ON_ERROR_STOP=1 -c "$2"' sh "$localdb" "select count(*) from information_schema.tables where table_schema not in ('pg_catalog','information_schema') and table_type='BASE TABLE'"
  printf 'Base nueva restaurada: %s. Valida la aplicación antes de decidir cualquier reemplazo.\n' "$localdb"
  ;;
 *) die 'Usa backup o restore-drill.' ;;
esac
