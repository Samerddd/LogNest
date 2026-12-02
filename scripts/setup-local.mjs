import { randomBytes } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.error || result.status !== 0) {
    throw new Error(command === "docker"
      ? "Docker setup failed. Start Docker Desktop and check the error above before retrying."
      : "Database setup failed. See the Prisma output above.");
  }
}

try {
  const file = ".env";
  const existing = existsSync(file) ? readFileSync(file, "utf8") : null;
  let contents = existing ?? readFileSync(".env.example", "utf8");
  // Move only the original LogNest URLs so external and customized databases are preserved.
  contents = contents.replace("postgresql://lognest:lognest_local@127.0.0.1:5432/lognest",
    "postgresql://lognest:lognest_local@127.0.0.1:55432/lognest")
    .replace(/^REDIS_URL="redis:\/\/127\.0\.0\.1:6379"$/m, 'REDIS_URL="redis://127.0.0.1:56379"');
  for (const [name, bytes] of [["LOGNEST_ADMIN_PASSWORD", 24], ["LOGNEST_SESSION_SECRET", 48]]) {
    const value = `${name}="${randomBytes(bytes).toString("base64url")}"`;
    const populated = new RegExp(`^${name}=.+$`, "m");
    const empty = new RegExp(`^${name}=(?:""|''|[ \\t]*)$`, "m");
    if (empty.test(contents)) contents = contents.replace(empty, value);
    else if (!populated.test(contents)) contents += `\n${value}\n`;
  }
  if (contents !== existing) writeFileSync(file, contents, { mode: 0o600 });

  // This command runs only against the project Compose service, even when .env holds cloud URLs.
  run("docker", ["compose", "up", "-d", "--wait"]);
  run("docker", ["compose", "exec", "-T", "postgres", "pg_isready", "-U", "lognest", "-d", "lognest"]);
  process.loadEnvFile(file);
  const port = process.env.LOGNEST_POSTGRES_PORT ?? "55432";
  if (!/^\d{1,5}$/.test(port)) throw new Error("LOGNEST_POSTGRES_PORT must be a TCP port.");
  process.env.DIRECT_URL = `postgresql://lognest:lognest_local@127.0.0.1:${port}/lognest`;
  run(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"]);
  run(process.execPath, ["node_modules/prisma/build/index.js", "db", "seed"]);
  console.info("Local services are ready. Run npm run dev and sign in with LOGNEST_ADMIN_PASSWORD from .env.");
} catch (error) {
  console.error(error instanceof Error ? error.message : "Local setup failed.");
  process.exitCode = 1;
}
