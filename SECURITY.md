# Security Policy

## Supported Versions

Whiskey-DB follows [Semantic Versioning](https://semver.org/).

| Version | Supported          |
| ------- | ------------------ |
| 1.0.x   | ✅ Full support    |
| < 1.0   | ❌ Not supported   |

Security fixes will only be backported to the latest **minor** release line.

---

## Reporting a Vulnerability

If you discover a security issue, **please do not open a public GitHub issue**.

Instead:
 
- Open a [GitHub Security Advisory](https://docs.github.com/en/code-security/security-advisories/repository-security-advisories/creating-a-repository-security-advisory)

I will investigate and patch as soon as possible.

---

## Deployment Recommendations

This project is designed for **self-hosting**. To reduce your attack surface:

- Always run behind a **TLS-terminating reverse proxy** (Caddy, Nginx, Traefik).
- Expose only the **web frontend (Next.js)** to your LAN/WAN.  
  The FastAPI backend should remain internal to the Docker network.
- Build the flagship image from the repository root (`Dockerfile`) so FastAPI, Next.js, and the backup scheduler install their dependencies during the image build and runtime only launches the three processes under Tini (no `pip`/`npm` invocations as root on each boot).
- When exposing the app globally, terminate TLS upstream (e.g., Cloudflare Tunnel) and retain `COOKIE_SECURE=auto`; consider Cloudflare Access or another identity-aware proxy on `/admin` while keeping LAN-only installs on plain HTTP when desired. Requests routed through Cloudflare are always treated as external (authentication required) even if `ALLOW_LAN_GUEST=true`, so only direct LAN access receives guest privileges (the web proxy adds `x-whiskey-via=cloudflare` automatically). Use `LAN_GUEST_HOSTS` to enumerate which hostnames should still be treated as LAN for guest access. The unified image bakes `NEXT_PUBLIC_API_BASE`/`NEXT_BACKEND_ORIGIN` at build time, so set those env vars before rebuilding (e.g., `docker compose build whiskey`) when deploying behind different URLs. A new `lan_guest_decision` log line (INFO), response header (`X-Whiskey-Lan-Decision`), and in-memory counter in `app.deps` can be inspected whenever you need to audit why a request was accepted or denied as a LAN guest.
- Use strong, unique secrets in your `.env` file.
- Never commit your real `.env` or SQLite database files to version control.
- Manage application accounts through the Admin → User management console. New passwords are hashed with Argon2 server-side, usernames are unique, and the UI now exposes an explicit logout control for shared workstations.

---

## Data Security

- By default, Whiskey-DB uses **SQLite** stored in the `/data` volume.  
  For production or shared deployments, configure **Postgres**.
- Regularly **back up** your `/data` volume.
- Uploaded images are stored on disk. Consider serving them through the backend with authentication if hosting outside your LAN.
- Centralised application logs are written to the path defined by `LOG_FILE_PATH` (default `./logs/whiskey_db.log`). Keep that directory on trusted storage and rotate/ship it according to your retention requirements.
- When enabling automated market price polling, treat `MARKET_PRICE_PROVIDER_URL` and `MARKET_PRICE_PROVIDER_API_KEY` like other secrets; the provider endpoint should be HTTPS and scoped API keys should be stored only in your `.env` file.
- On first boot after upgrading to v1.3.1, the API auto-migrates the `users` table so emails can be optional and legacy `guest` roles are upgraded safely; no manual SQL steps are required.
- Supply `PUID`/`PGID` so dependency installs can run elevated but immediately reset ownership on generated artifacts, and always enable `COOKIE_SECURE` in HTTPS deployments to keep auth cookies encrypted in transit.
- UI sessions now default to dark mode, which reduces glare in low-light deployments while leaving the theme toggle available for users who prefer light mode.

---

## Dependencies

- Backend: [FastAPI](https://fastapi.tiangolo.com/), [SQLModel](https://sqlmodel.tiangolo.com/), [Uvicorn](https://www.uvicorn.org/)
- Frontend: [Next.js](https://nextjs.org/), [React](https://react.dev/)
- CI audits the backend requirements and the full frontend dependency tree, including development dependencies, without severity exclusions or advisory suppressions. Run the same checks locally:
  ```bash
  python -m pip install pip-audit==2.10.0
  python -m pip_audit -r api/requirements.txt
  (cd web && npm ci && npm audit --audit-level=low)
  ```

### Image uploads and dependency updates for v1.6.7

- Removed Pillow and pillow-heif because [GHSA-rr9w-vmjp-9cg9](https://github.com/advisories/GHSA-rr9w-vmjp-9cg9) affects the pinned Pillow version. Admin uploads use signature checks for JPEG, PNG, GIF, and WebP. These checks identify file types without validating every pixel. DNG conversion uses rawpy, NumPy, and simplejpeg.
- Updated both semver dependency lines for [GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6).
- Rebuild the container or install the API requirements in a fresh environment. Installing into an existing environment can leave unused packages installed.

### Dependency remediation (2026-11-15)

Auditing this checkout before remediation found 63 Python advisory findings across four packages and 12 npm package findings (one critical, four high, seven moderate). These are scanner findings, not a count of unique CVEs. Both audits reported zero known vulnerabilities after the updates.

- Backend: HTTPX2/HTTPCore2 2.16.0, PyJWT 2.15.1, and Pillow 13.0.0.
- Frontend: Next.js and its ESLint config 15.5.29; PostCSS 8.5.33, Sharp 0.35.5, brace-expansion 5.0.13, and refreshed transitive dependencies in the lockfile.
- The scoped `@typescript-eslint/typescript-estree` override currently selects minimatch 11.0.10 because its upstream dependency range still selects vulnerable releases. Keep this override until upstream permits a patched version; re-run lint, type checking, and the audit when removing it.

The audit covers package dependencies, not container operating-system packages or static code analysis. GitHub alert reconciliation requires security-alert access; the token available during remediation returned HTTP 403. Rebuild and redeploy the application image to apply the dependency changes to a running installation.

## Responsible Disclosure

We ask that you give us reasonable time to investigate and release a patch before any public disclosure. We are committed to being transparent about confirmed issues and fixes in the [CHANGELOG](./CHANGELOG.md).
