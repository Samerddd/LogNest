# LogNest

LogNest is an MIT-licensed centralized log aggregator. Projects have independent ingestion keys, and the dashboard shows severity, message search, event context, ingestion latency, and recent volume. The browser polls for new data every five seconds while its tab is visible. The simulator refreshes the view after a successful write.

```text
  Applications                    Browser
  x-api-key                        operator cookie or public demo
       |                                  |
       v                                  v
  POST /api/v1/ingest               Next.js App Router
       |                       dashboard, projects, explorer
       |                                  |
       +------- auth + validation --------+
       |                                  |
       v                                  v
  Redis / Upstash                 PostgreSQL via Prisma
  sliding window + metrics cache  projects, key hashes, log events
```

## Local development

Install Node.js 24 and Docker with Compose. On Windows, open Docker Desktop and wait until the Linux engine is running. A missing `dockerDesktopLinuxEngine` pipe means the engine is unavailable. `docker info` should report a server version before setup. [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/)

```sh
npm ci
npm run setup:local
npm run dev
```

Open [localhost:3000](http://localhost:3000) and sign in with the generated `LOGNEST_ADMIN_PASSWORD` in `.env`. Setup starts PostgreSQL and Redis, waits for health checks, applies migrations, and seeds the demo project. It preserves existing credentials on subsequent runs.

| Dependency | Local endpoint | Container port |
| --- | --- | --- |
| PostgreSQL | `127.0.0.1:55432` | `5432` |
| Redis | `127.0.0.1:56379` | `6379` |

The host ports avoid the typical PostgreSQL and Redis defaults. If either is occupied, set `LOGNEST_POSTGRES_PORT` or `LOGNEST_REDIS_PORT` in `.env` and update the corresponding connection URL. Use `docker compose ps` to confirm both services are healthy. A Prisma `P1001` error indicates the server at the configured address could not be reached. Check the Compose status and `DATABASE_URL` before rerunning the seed. `docker compose stop` stops services while keeping database and Redis volumes.

## Send a log

Create a project in the dashboard, select it, then open **API keys**. Copy the secret when it appears. The project retains the key name, prefix, hash, and revocation time. To try the same storage path without a key, select the demo project and open **Test ingestion**.

```sh
curl http://localhost:3000/api/v1/ingest \
  -H "Content-Type: application/json" \
  -H "x-api-key: $LOGNEST_API_KEY" \
  --data-raw "{\"level\":\"ERROR\",\"message\":\"Payment authorization timed out\",\"service\":\"payment-api\",\"timestamp\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"metadata\":{\"timeoutMs\":5000}}"
```

The ingestion endpoint accepts one JSON object up to 64 KiB and returns `201` with its ID and receipt timestamp. A valid key gets 600 requests per rolling minute by default. On `429`, retry after the seconds in `Retry-After`. A rate limiter outage returns `503`. Header storage allows `content-type`, `user-agent`, `x-request-id`, and `traceparent` from the event payload. Keep credentials and personal information out of messages, traces, and metadata.

| Method and route | Access | Purpose |
| --- | --- | --- |
| `POST /api/v1/ingest` | Project key | Persist a log |
| `GET /api/v1/logs` | Dashboard session or enabled demo | Filter by `projectId`, `level`, `service`, and `q`. Pass the returned cursor to fetch older logs. |
| `GET /api/v1/overview` | Dashboard session or enabled demo | Fetch scoped 24-hour metrics and volume by severity |
| `POST /api/v1/projects` | Operator | Create a project |
| `GET / POST / DELETE /api/v1/projects/{projectId}/keys` | Operator | List, generate, or revoke API keys. Use `?id=` on DELETE. |
| `POST /api/v1/simulator` | Dashboard session or enabled demo | Send an INFO or ERROR fixture |

The overview uses server receipt time so client clock skew does not move events between buckets. P95 measures from request entry through the database's insert timestamp. The error rate includes ERROR and FATAL. An active project has received at least one log within the last 24 hours.

## Deploy to Vercel

1. Push LogNest to a GitHub repository and open [Vercel’s project import](https://vercel.com/new). Select the Next.js preset and Node.js 24.
2. Provision PostgreSQL with Neon or Supabase and provision Upstash Redis. Add the environment variables below before deploying. Separate preview and production credentials and place the function in a region close to the database.
3. Run `npm ci` and `npm run db:deploy` from a release job or shell configured with the target database’s `DIRECT_URL`. Run `npm run db:seed` if you want the demo project in that database. Apply migrations before sending traffic to the release. Client generation runs on Vercel at install time.
4. Deploy, then sign in and create a project. Set `LOGNEST_PUBLIC_DEMO=true` only on deployments intended to expose the seeded demo project. Public visitors may read that project and submit fixed sample events within a separate rate budget.

| Environment variable | Value |
| --- | --- |
| `DATABASE_URL` | Pooled, TLS-enabled PostgreSQL connection string |
| `DIRECT_URL` | Direct, TLS-enabled migration URL. With Supabase, the session pooler can be used on IPv4-only runners. |
| `UPSTASH_REDIS_REST_URL` | Upstash REST endpoint |
| `UPSTASH_REDIS_REST_TOKEN` | Upstash REST token |
| `LOGNEST_ADMIN_PASSWORD` | A random password of at least 16 characters |
| `LOGNEST_SESSION_SECRET` | A random secret of at least 32 characters |
| `LOGNEST_PUBLIC_DEMO` | Optional. Defaults to `false`. |
| `LOGNEST_INGEST_LIMIT` | Optional requests per minute per key. Defaults to `600`. |
| `DATABASE_POOL_SIZE` | Optional maximum connections per Node.js instance. Defaults to `3`. |

Use the hosted provider’s TLS guidance and set the pool size against your database’s connection budget. On Vercel leave `REDIS_URL` unset. LogNest uses Prisma over PostgreSQL. Disable Supabase’s Data API for this database if nothing else uses it.

### One-click deploy link

The Vercel Deploy Button needs the published Git repository URL. From a clone of that repository, generate a link that prompts for the required environment variable names:

```sh
node --input-type=module -e 'import { execFileSync } from "node:child_process"; const url = execFileSync("git", ["remote", "get-url", "origin"], { encoding: "utf8" }).trim().replace(/^git@github\.com:/, "https://github.com/").replace(/\.git$/, ""); const params = new URLSearchParams({ "repository-url": url, env: "DATABASE_URL,DIRECT_URL,UPSTASH_REDIS_REST_URL,UPSTASH_REDIS_REST_TOKEN,LOGNEST_ADMIN_PASSWORD,LOGNEST_SESSION_SECRET" }); console.log("https://vercel.com/clone?" + params);'
```

Share the generated URL or attach it to Vercel’s Deploy Button badge. Recipients supply their own secrets and migrate their own database. [Vercel Deploy Button environment variables](https://vercel.com/docs/deploy-button/environment-variables)

## Operations

- The dashboard uses one configured operator credential per deployment. Each project can have multiple revocable ingestion keys. Public demo access is limited to the seeded project and does not accept arbitrary ingestion payloads.
- Rotation of the operator password or session signing secret invalidates existing sessions. Rotate a project key by issuing a replacement, moving senders to the new key, and revoking the old key.
- Redis caches aggregate metrics for four seconds. The log explorer always reads current records from PostgreSQL.
- Back up the database and set a retention policy appropriate to ingestion volume and log contents. Verify with `npm run db:validate`, `npm run typecheck`, and `npm run build`.
