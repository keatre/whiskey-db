# Whiskey-DB 🥃
Self-hosted database for cataloging and valuing your whiskey collection.

[![GitHub release](https://img.shields.io/github/v/release/keatre/whiskey-db)](https://github.com/keatre/whiskey-db/releases)
![CI](https://github.com/keatre/whiskey-db/actions/workflows/ci.yml/badge.svg)

## ✨ Features
- Add, edit, and delete bottles with brand, expression, style, region, distillery, ABV, age, size, release year
- Upload bottle images
- Mash bill & tasting notes with full **Markdown support** (tables, lists, headers, etc.)
- Purchases tracking with quantity, price, and status
- Market valuation API (UPC lookup)
- Admin price management (manual uploads plus optional provider sync)
- Grouped bottle browser (by Style → Substyle → Brand/Expression)
- Mobile-friendly UI (Next.js 14, React 18, TypeScript)
- REST API powered by FastAPI + SQLModel
- Admin console for managing users (create, disable, reset credentials)
- SQLite by default (Postgres optional)

## 🚀 Getting Started

### Prerequisites
- Docker + Docker Compose
- Node.js 20 (if building outside Docker)
- Python 3.12 (if building outside Docker)

### Setup

For a new production install, copy `docker-compose.yml.example` to
`docker-compose.yml` and configure the host paths and environment file as
described below. This template uses the published GHCR image.

For an existing source checkout with a local `docker-compose.yml`, use
`make deploy` to pull the latest stable image and recreate the whiskey service
with its existing mounts, ports, and environment. This uses the
`compose.release.yml` overlay and requires Compose with `!reset` support.
Pin an exact release in `.env` with `WHISKEY_IMAGE` or specify one for a single deployment.

```bash
WHISKEY_IMAGE=ghcr.io/keatre/whiskey-db:v1.6.8 make deploy
curl -fsS http://localhost:8080/api/version
```

Wait for **Publish Image** to succeed before deploying a new release.
For a local development build, use a Compose file with a `build` section
pointing at this checkout and run `docker compose up -d --build`.

> The single `whiskey` service now bundles the FastAPI API, Next.js frontend, and scheduled backups. Rebuild it with `docker compose build whiskey` whenever you change backend requirements (`api/requirements.txt`), frontend dependencies (`web/package*.json`), or the backup scripts under `ops/backup/`.
> Legacy `.env` files that still set `API_BASE=http://api:8000` or `NEXT_BACKEND_ORIGIN=http://api:8000` are automatically rewritten to `http://127.0.0.1:8000`, and the container injects `/etc/hosts` with `api → 127.0.0.1` so existing deployments keep working. Update your `.env` (and rebuild) when convenient to drop the compatibility shim.

If Docker fails during build startup with:
```text
failed to discover GPU vendor from CDI: no known GPU vendor found
```
switch Buildx back to the default builder and retry:
```bash
docker buildx use default
docker compose up -d --build
```
Access:
- Frontend: http://localhost:8080
- API: http://localhost:8000/docs

### 🌐 Cloudflare Tunnel (Optional)
- Deploy the Cloudflare Tunnel agent alongside this stack and point it at the `whiskey` service (`http://whiskey:3000`) so TLS terminates at Cloudflare.
- Keep `COOKIE_SECURE=auto` (default) to emit Secure cookies only when requests arrive over HTTPS; local-only installs can override to `false` for plain HTTP.
- Ensure `TRUSTED_PROXIES` in `.env` includes the IP ranges that present requests (the defaults cover 127.0.0.1 and common private ranges used by the tunnel client).
- To lock down admin access for remote users, layer Cloudflare Access or another identity-aware proxy in front of `/admin` routes while leaving LAN guests untouched.
- Requests that pass through Cloudflare no longer qualify for LAN-guest viewing; they now require authentication even if `ALLOW_LAN_GUEST=true`, while direct LAN access keeps the guest experience.
- The proxy route adds `x-whiskey-via=cloudflare` when Cloudflare headers are present so the API can enforce the remote-only auth path; no extra configuration is required.
- Configure `LAN_GUEST_HOSTS` (comma-separated hostnames) to list the origins that should keep LAN guest access; leave the defaults for localhost-only development or add your LAN hostname/IP as needed.
- FastAPI now emits a `lan_guest_decision` log (INFO) whenever LAN guest access is granted or denied, including the host/IP/reason. Tail `docker compose logs -f whiskey | grep lan_guest_decision` while testing, or snapshot counters with:

  ```bash
  docker compose exec whiskey python - <<'PY'
  from app.deps import lan_guest_metrics_snapshot
  print(lan_guest_metrics_snapshot())
  PY
  ```
- 401 responses now include `X-Whiskey-Lan-Decision` and `/auth/me` exposes a `lan_guest_reason` field so you can see exactly why a browser was treated as “remote” (e.g., `host_not_allowed`, `cloudflare_forced_auth`).
- When building the unified image, the compose file forwards `NEXT_PUBLIC_API_BASE` and `NEXT_BACKEND_ORIGIN` build args so client-side fetches target the proxy (`/api`). Update those values in `.env` before running `docker compose build whiskey` if your deployment uses different URLs.

### 📚Usage
- Navigate to Bottles to browse by style
- Click + New Bottle to add
- Edit/Delete bottles from their detail page
- Add mash bill or notes using Markdown (tables, lists, headings, etc.)
- Track purchases with quantity & price
- UPC lookup auto-fetches current market values

#### Admin Console
- Visit `/admin` (link in the top navigation when signed in) to reach operational tools.
- On a fresh deployment, setting `ADMIN_USERNAME` and `ADMIN_PASSWORD` in `.env` will auto-create that admin user on first startup if it is not already present. Existing users are left unchanged.
- The **User management** section lets administrators invite new users, toggle roles, activate/deactivate accounts, and issue password resets. All passwords are hashed with Argon2 before storage.
- The **Market prices** page records manual price uploads, triggers one-off provider syncs, lets you adjust the latest stored valuation, and lists the freshest price per UPC. Configure external lookups with `MARKET_PRICE_PROVIDER_URL` (supports `{upc}` templating), optional `MARKET_PRICE_PROVIDER_API_KEY`, `MARKET_PRICE_PROVIDER_NAME`, and `MARKET_PRICE_PROVIDER_TIMEOUT_SECONDS`. See `.env.example` for sample values.
- The **Modules** panel lets admins enable optional areas like Wine; enabled modules appear in the top navigation.
- Use the in-page `Logout` button to end your session quickly, especially on shared devices.
- The UI now opens in dark mode by default; the theme toggle in the header lets you switch to light mode as needed and remembers your preference.

#### Modules
- Modules are optional features controlled from the Admin page.
- **Wine** adds a separate collection and uses its own database (`WINE_DATABASE_URL`) so it stays isolated when disabled.

## 🛡️ Disaster Recovery to NAS (v1.1.2)

Backups now run inside the primary `whiskey` service and push snapshots to your NAS over SMB/CIFS. By default they are encrypted with Restic, but you can opt into plaintext `.tar.gz` archives by flipping `BACKUP_ENCRYPTED=false` in your `.env`.

### Setup
1. Copy `.env.example` → `.env` and fill:
   - `APP_NAME` / `NEXT_PUBLIC_APP_NAME` to control the app/browser title (defaults to “Whiskey DB”).
   - `ACCESS_TOKEN_EXPIRE_MINUTES` sets the admin session lifetime for both backend and frontend (override via `NEXT_PUBLIC_SESSION_IDLE_MINUTES` only when testing shorter windows).
   - `COOKIE_SECURE=true` locks cookies to HTTPS; leave `COOKIE_DOMAIN` unset unless you need cross-subdomain auth.
   - `BACKUP_REPOSITORY` (path inside the container where your NAS is mounted, e.g. `/remote/restic-whiskey-db`)
   - `RESTIC_PASSWORD` (when `BACKUP_ENCRYPTED=true`, keep it safe)
   - Set `TZ=America/Chicago` (or your preferred zone); the frontend reuses this value for localized timestamps (bottle valuations, admin price history, etc.).
   - Set `BACKUP_ENCRYPTED=false` for plaintext archives and optionally point `BACKUP_ARCHIVE_DIR` elsewhere.
   - Flip `BACKUP_LOCAL_FILES=true` when you want backups to bundle your top-level `.env` and `docker-compose.yml` alongside the database.
   - Optionally tune `BACKUP_CRON`, retention, or enable `BACKUP_ON_START=true` for an immediate smoke-test run.
   - Mount your NAS share on the Docker host (e.g. `/mnt/restic-whiskey-db`) and ensure `docker-compose.yml` binds it into the container at `/remote`.
   - Configure logging with `LOG_LEVEL` (`none`, `error`, `info`, `debug`), `LOG_FILE_PATH` (default `/logs/whiskey_db.log`), `LOG_MAX_MB`, and `LOG_RETENTION_DAYS`.
   - (Optional) Set `PUID`/`PGID` so the install steps can reset ownership on generated files after running with elevated privileges.
2. Bring the stack up:
   ```bash
   docker compose up -d
   ```
   - Need to run that command from another directory (or keep `docker-compose.yml` outside the repo)? Export the helper variables first so Compose can still find your source tree:
     ```bash
     export WHISKEY_APP_ROOT=/opt/appdata/whiskey-db        # absolute path to this repo
     export WHISKEY_ENV_FILE=/opt/appdata/whiskey-db/.env   # app config consumed by the container
     export WHISKEY_COMPOSE_FILE_PATH=/opt/docker-compose.yml  # optional: bind the host compose file into /config
     docker compose up -d
     ```
     These variables drive the build context and bind mounts (`WHISKEY_APP_ROOT`), the `env_file` reference and `/config/.env` bind (`WHISKEY_ENV_FILE`), and the optional `/config/docker-compose.yml` snapshot (`WHISKEY_COMPOSE_FILE_PATH`). Skip the exports when running from the repo root—the defaults still resolve to `.`.

> The published image `ghcr.io/keatre/whiskey-db` ships multi-arch manifests for both `linux/amd64` and `linux/arm64/v8`, so Raspberry Pi and x86 hosts pull the correct variant automatically.
> Logging helpers ship with the image; do **not** bind-mount `ops/logging` unless you intentionally maintain your own wrapper scripts, otherwise `/logging/with-logging.sh` will be missing on hosts that only keep `/opt/appdata/whiskey-db`. Mount points such as `/data` and `/logs` are created automatically at container start (and chowned to `PUID`/`PGID` when set), and the compose files now request Docker to `create_host_path` for those binds so you no longer have to pre-create the host folders.

Prefer to keep your deployment compose outside the repo? Copy `docker-compose.yml.example` wherever you run Docker (e.g., `/opt/docker-compose.yml`). That example:
- Targets the prebuilt GHCR image so no local build runs.
- Defaults bind mounts to `/opt/appdata/whiskey-db` but honors `WHISKEY_HOST_ROOT`, `WHISKEY_ENV_FILE`, and `WHISKEY_COMPOSE_FILE_PATH` overrides.
- Mounts your host `.env` and compose file into `/config` so backups can capture them when `BACKUP_LOCAL_FILES=true`.
Because `docker-compose.yml` is now gitignored, you can drop that copied file next to the repo without Git trying to stage it.

## 📜 Logging

All core processes stream through a shared log sink that writes to `LOG_FILE_PATH` (defaults to `/logs/whiskey_db.log`, mounted from the host `./logs` directory).

- `LOG_LEVEL` controls what gets persisted: `none` keeps Docker-only logs, `error` records stderr only, `info` (default) captures normal activity, and `debug` keeps everything.
- The log includes ISO8601 timestamps, service name (`API`, `WEB`, `BACKUP`), and severity.
- Files auto-rotate once they reach `LOG_MAX_MB` (default 10 MB). Historical files are timestamped and trimmed after `LOG_RETENTION_DAYS`.
- Docker Compose binds the host `./logs` folder into every service; create it (or point `LOG_FILE_PATH` elsewhere) before deploying.
- When `PUID`/`PGID` are set, the log writer ensures both the active log file and its lock are owned by that user, preventing root-owned artifacts on restart.
- Host access is just a bind mount, so secure the `logs/` directory and include it in your backup policy if desired.

## 🧰 Environment Variables

### Core Service Parameters

| Environment Variable | Purpose | Default |
| --- | --- | --- |
| `APP_NAME` | Application name surfaced on the backend (emails, logs). | `Whiskey DB` |
| `NEXT_PUBLIC_APP_NAME` | Frontend-visible app name, injected into the bundle. | `Whiskey DB` |
| `API_HOST` | Address FastAPI listens on inside the container. | `0.0.0.0` |
| `API_PORT` | Port FastAPI binds to. | `8000` |
| `API_BASE` | Backend origin the Next.js proxy forwards to. | `http://127.0.0.1:8000` |
| `NEXT_PUBLIC_API_BASE` | Browser base path used by the frontend when calling the API (served via the `/api` proxy). | `/api` |
| `NEXT_BACKEND_ORIGIN` | Origin baked into the unified image for server rewrites (set before `docker compose build whiskey`). | `http://127.0.0.1:8000` |
| `TZ` | IANA timezone applied to API timestamps and the backup scheduler. | `America/Chicago` |
| `DATABASE_URL` | SQLModel database connection string. | `sqlite:////data/whiskey.db` |
| `WINE_DATABASE_URL` | Separate Wine module database connection string. | `sqlite:////data/wine.db` |
| `SECRET_KEY` | JWT signing key for auth tokens; set explicitly in `.env` for stable sessions across restarts. | *(auto-generated per process if unset)* |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Access-token lifetime in minutes. | `20` |
| `REFRESH_TOKEN_EXPIRE_DAYS` | Refresh-token lifetime in days. | `30` |
| `JWT_COOKIE_NAME` | Name of the access-token cookie. | `access_token` |
| `JWT_REFRESH_COOKIE_NAME` | Name of the refresh-token cookie. | `refresh_token` |
| `COOKIE_SECURE` | `auto`, `true`, or `false`; controls whether cookies carry the Secure flag. | `auto` |
| `COOKIE_SAMESITE` | SameSite policy for auth cookies. | `lax` |
| `COOKIE_DOMAIN` | Optional domain scope for cookies (leave unset for host-only). | *(unset)* |
| `CF_TUNNEL_TOKEN` | Cloudflare Tunnel token (if using the bundled `cloudflared` service). | *(unset)* |

### Access Control / Networking

| Environment Variable | Purpose | Default |
| --- | --- | --- |
| `ALLOW_LAN_GUEST` | Permit read-only access from trusted LAN addresses when unauthenticated. | `true` |
| `TRUSTED_PROXIES` | Comma-separated CIDRs whose `X-Forwarded-For` headers are honored. | `127.0.0.1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16` |
| `LAN_GUEST_HOSTS` | Hostnames that still receive LAN guest access (even behind tunnels). | `localhost,127.0.0.1` |
| `LOGIN_WINDOW_SECONDS` | Sliding window for login attempt tracking. | `60` |
| `LOGIN_MAX_ATTEMPTS` | Failed attempts allowed per window before lockout. | `10` |
| `LOGIN_LOCKOUT_SECONDS` | Lockout duration once attempts are exceeded. | `180` |
| `ALLOWED_ORIGINS` | CORS whitelist for the API. | `http://localhost:8080,http://127.0.0.1:8080` |

### Uploads & Media

| Environment Variable | Purpose | Default |
| --- | --- | --- |
| `UPLOAD_MAX_MB` | Maximum image upload size (MB). | `100` |
| `UPLOAD_DIR` | Directory where uploaded assets are stored. | `/data/uploads` |

### Logging & Runtime User

| Environment Variable | Purpose | Default |
| --- | --- | --- |
| `LOG_LEVEL` | Granularity captured by the shared log writer (`none`, `error`, `info`, `debug`). | `info` |
| `LOG_FILE_PATH` | Location of the aggregated log file (mounted from host). | `/logs/whiskey_db.log` |
| `LOG_MAX_MB` | Rotate log file after this many megabytes. | `10` |
| `LOG_RETENTION_DAYS` | Retain rotated logs for this many days. | `14` |
| `PUID` / `PGID` | Host user/group IDs applied to generated files (optional). | *(unset)* |

### Backups (Restic / Plain Tar)

| Environment Variable | Purpose | Default |
| --- | --- | --- |
| `BACKUP_ENABLED` | Toggle scheduled backups. | `true` |
| `BACKUP_SOURCE` | Path mounted into the container for snapshotting. | `/data` |
| `BACKUP_REPOSITORY` | Destination path for restic repos or plaintext archives. | `/remote/restic-whiskey-db` |
| `BACKUP_ENCRYPTED` | Choose encrypted restic (`true`) or plaintext tar archives (`false`). | `true` |
| `BACKUP_ARCHIVE_DIR` | Target directory for plaintext archives when encryption is disabled. | `/remote/whiskey-db-plain` |
| `RESTIC_PASSWORD` | Restic repository password (required when encrypted). | *(unset)* |
| `RESTIC_KEEP_DAILY` | Daily snapshots retained by restic. | `7` |
| `RESTIC_KEEP_WEEKLY` | Weekly snapshots retained. | `4` |
| `RESTIC_KEEP_MONTHLY` | Monthly snapshots retained. | `12` |
| `PLAINTEXT_RETENTION_DAYS` | Days to keep plaintext archives. | `30` |
| `BACKUP_CRON` | Cron schedule for recurring backups. | `0 3 * * *` |
| `BACKUP_TAG` | Optional label applied to snapshots. | `whiskey-db` |
| `BACKUP_LOCAL_FILES` | Include `.env` and `docker-compose.yml` in snapshots when mounted. | `false` |
| `BACKUP_ON_START` | Run an immediate backup when the container boots. | `false` |

### Optional Integrations

| Environment Variable | Purpose | Default |
| --- | --- | --- |
| `MARKET_PRICE_PROVIDER_URL` | External API endpoint for bottle valuations (`{upc}` templated). | *(unset)* |
| `MARKET_PRICE_PROVIDER_API_KEY` | API key for the valuation provider. | *(unset)* |
| `MARKET_PRICE_PROVIDER_NAME` | Friendly provider label shown in the UI. | *(unset)* |
| `MARKET_PRICE_PROVIDER_TIMEOUT_SECONDS` | Timeout for valuation HTTP requests. | `8` |


### 🔐Security Notes
- Default DB is SQLite (local file under /data/)
- For production, configure Postgres + TLS reverse proxy
- See SECURITY.md

### 🛠 Development
```bash
cd web
npm run dev

cd api
uvicorn app.main:app --reload

# Run combined lint/tests (creates .venv, installs deps, logs to logs/whiskey_db.log)
./scripts/run_ci_checks.py
```
Prefer `docker compose build whiskey` (or `docker compose up --build whiskey`) after changing backend requirements, frontend dependencies, or the backup scripts so the unified image stays current; create a local `docker-compose.override.yml` if you need to bind-mount the source directories for hot reloads.

#### Form accessibility helper
- Use `useFormFieldIds` (`web/src/lib/useFormFieldIds.ts`) inside any client form to generate stable `id`/`name` pairs and pair them with `label htmlFor` attributes. Example:
  ```tsx
  const field = useFormFieldIds('bottle-new');
  const brand = field('brand');
  <label htmlFor={brand.id}>Brand</label>
  <input {...brand} value={form.brand} onChange={…} />
  ```
- This keeps Chrome’s autofill and accessibility checks happy and avoids hand-managing unique IDs.


### 📦 Versioning
Use [Semantic Versioning](https://semver.org/). Merge ordinary feature and fix PRs into
`main` as needed. The release number is chosen explicitly.

1. Run `make release v=1.6.8` with the intended new version. Update the changelog,
   commit the release changes, and open the `dev/v1.6.8` PR against `main`.
2. Before merging, confirm the changelog heading includes the planned UTC
   publication date (`YYYY-MM-DD`). Update it in the same PR if the schedule changes.
   **Tag and draft release** tags the merge commit and drafts notes for that
   version. Keep published tags on their original commits.
3. Review and publish the draft in GitHub Releases. **Publish Image** builds the
   release commit for AMD64 and ARM64 and pushes the version tag to GHCR.
   Stable releases also update `latest`.
4. Deploy the published image. The header and `/api/version` show the tag and
   GitHub publication date in UTC, even after a later redeployment.
   Source builds show a commit ID and its UTC commit date, or `Local build`
   when Git metadata is unavailable.

### LoveScotch retail price tracking

Adding a purchase queues a background UPC lookup using the bottle's barcode. The purchase
saves immediately; the bottle page displays lookup progress and updates its existing
**Market Price** and **Delta** automatically after a match. **Current retail price** controls
and history are at the bottom of bottle and purchase pages, visible only to authenticated
admins. Other viewers still see the market price in the existing pricing table. **Try UPC match** retries discovery
for existing bottles or failed matches.

The LoveScotch discovery agent checks the bottle brand’s public product collection first,
including common retailer handle variations such as `oban-distillery`, then falls back to
the full public catalog if needed. It caches complete SKU/UPC indexes
for each catalog scope in the database for seven days. The first full-catalog lookup can take a few
minutes; subsequent purchases reuse the index. An exact catalog candidate is only linked after
its selected product variant's actual barcode is verified. Zero-padded UPC/EAN/GTIN forms are
normalized. Multiple candidates within the searched catalog, conflicting sizes, and bundles
require manual review. Release years are compared only when the retailer product or variant
title explicitly includes a year. Matching titled releases are preferred; otherwise an undated
UPC match is allowed. If only other titled years exist, the UI reports which years were found.
The requested year comes from the bottle release-year field, or a single year in its expression
when that field is empty. Years in tags/descriptions do not block a match. Catalog SKUs are discovery hints, not proof of a barcode match. The
agent does not use the site's search endpoint. Failed catalog downloads retain the previous
cache and back off for 15 minutes; incomplete catalogs never produce automatic matches.

If no confident match is found, an admin can paste a LoveScotch product URL, preview its
variants and barcode, confirm the expression, size, and release/batch, and save the link.
Manual links also work without a UPC. Existing links are reused when adding purchases, with
a fresh price check if the previous attempt is at least an hour old. **Refresh price** checks
linked products manually, at most once an hour. Unlinking preserves quote history; deleting
a bottle removes its retail link, match status, and observations.

Quotes use the selected variant's selling price, not its compare-at price. USD is verified
against the storefront before recording integer cents. Successful checks also append a
LoveScotch quote to the existing UPC market-price records. The bottle's pricing table prefers
the active linked quote (including bottles without a UPC), showing its date and stock status.
Availability and UTC check time are preserved with each observation. Failed checks keep the
previous price and show the error; quotes over seven days old are marked stale. Purchase
comparisons assume purchase prices are USD per bottle and exclude tax/shipping. These are
retail comparisons, not resale valuations. The latest 100 observations are displayed; older
observations remain stored. Historical prices accumulate from the start of tracking.

Scheduled weekly refresh is separate from purchase-triggered matching and manual checks.
After arranging recurring access with LoveScotch, set `RETAIL_PRICE_AUTO_REFRESH=true` and
restart the app. The API checks hourly for linked products with quotes at least seven days
old and retries failed checks no more than once a day. Scheduled refresh defaults to off.
Transient catalog network/500/502/503/504 failures receive up to three attempts; other failures
(including rate limits) stop the download and trigger the catalog backoff. Provider requests are serialized with a two-second gap, have a 10-second timeout, and never
follow redirects. Catalog discovery is bounded to 100 pages of 250 products and a five-minute budget. Use one API
worker (the bundled runtime default) to avoid duplicate schedulers/index downloads. Matching
jobs run in-process; if the API restarts during a lookup, use **Try UPC match** after ten minutes
to retry. New tables are created at startup without changing existing purchases.


### Admin price lookup setup

Open **Admin → Price lookup setup** to select a source (currently LoveScotch) and run
**Look up prices missing or older than 7 days**. The batch includes whiskey bottles with a
valid UPC or an existing product link, including bottles with no price yet. For linked
bottles, freshness uses the latest successful quote for that link; for unlinked bottles it
uses their existing UPC market-price date. Failed attempts do not make prices fresh.
Bottles lacking both a usable barcode and a product link are counted separately.

Lookups run sequentially in the background and reuse the existing provider throttle,
catalog cache, UPC/year matching, and hourly cooldown for linked products. The admin panel
shows progress, counts, and per-bottle results; individual failures do not stop the batch.
Only one admin batch can run at a time. Progress is persisted so leaving the page is safe.
An API restart marks unfinished batches as interrupted; starting another batch rechecks
eligibility and skips prices already updated. This button runs a one-time batch even when
scheduled refresh is disabled. Both setup/status and batch-start endpoints require admin
access; this feature does not include the Wine database.
