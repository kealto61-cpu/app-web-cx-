import { test, expect } from "bun:test";
import { fileURLToPath } from "node:url";

// Each HTTP fixture creates its own in-memory PGlite and loopback server.
// Isolate their module mocks and exit handlers from the rest of the suite.
for (const moduleName of ["operational-controls", "patient-safety", "companion-private-pin", "backup-restore-drill"]) {
  test("Simulación local de " + moduleName, async () => {
    const child = Bun.spawn([process.execPath, "run", moduleName === "backup-restore-drill" ? "scripts/backup-restore-drill.ts" : "tests/" + moduleName + "-http.ts"], {
      cwd: fileURLToPath(new URL("../", import.meta.url)),
      env: { PATH: process.env.PATH, DATA_MODE: "SIMULATED", TZ: "America/Bogota" },
      stdout: "pipe", stderr: "pipe", timeout: 90000
    });
    const [status, text, errors] = await Promise.all([
      child.exited, new Response(child.stdout).text(), new Response(child.stderr).text()
    ]);
    if (status !== 0) throw new Error(moduleName + ": " + errors.slice(-1800));
    expect(text).toContain(moduleName === "backup-restore-drill" ? "OK: integridad" : "PASS:");
  }, 100000);
}
