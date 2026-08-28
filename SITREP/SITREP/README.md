# XN Academy Phase 1

XN Academy is a Node.js/Express player platform with separate authenticated player accounts and administrator accounts. Every player self-registers and receives a permanent, server-assigned XN-ID. Player activity, profiles, statistics, and evidence submissions are linked to the authenticated account rather than to a client-supplied IGN or XN-ID.

## Run locally

```bash
npm install
cp .env.example .env
# Set JWT_SECRET and ADMIN_BOOTSTRAP_SECRET to long random values
npm start
```

Open `http://localhost:3000`. The public experience includes account registration, player login, dashboards, profile editing, public XN-ID profiles, leaderboard search, and authenticated screenshot submissions. The dedicated admin portal is available at `#/admin` and uses a separate token type and role system.

## Secure first-admin bootstrap

The first administrator is created only when `ADMIN_BOOTSTRAP_SECRET` is configured server-side and supplied in the `x-setup-secret` header. The endpoint is permanently closed after the first admin exists. The credential is not present in the frontend. In production, use a deployment-time secret and remove or rotate it after bootstrapping.

Example one-time request:

```bash
curl -X POST http://localhost:3000/api/admin/setup \
  -H 'Content-Type: application/json' \
  -H 'x-setup-secret: your-server-side-bootstrap-secret' \
  -d '{"username":"root","password":"a-long-password","email":"admin@example.com"}'
```

## Architecture

The persistence boundary is `store.js`. The data model separates `users` from `playerProfiles`, and keeps administrator records in a separate `admins` collection. Passwords are bcrypt hashes only. JWTs carry an explicit `type` (`player` or `admin`), expiration, and a revocable token identifier. Authorization is enforced by server-side middleware and administrator roles (`SUPER_ADMIN` and `REVIEWER`).

Registration is serialized around data loading, XN-ID allocation, and persistence so simultaneous registrations cannot allocate the same identifier. The data store also migrates legacy `members` and `players` data, preserves existing XN-IDs when available, and marks imported records as legacy profiles.

## Key API boundaries

| Area | Routes | Access |
|---|---|---|
| Player auth | `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me` | Public / player |
| Player account | `/api/player/me`, `/api/player/me/submissions`, `/api/player/me/stats` | Player only |
| Public identity | `/api/players/xn/:xnId`, `/api/leaderboard` | Public, private fields removed |
| Submissions | `POST /api/submissions` | Player only; ownership is derived from token |
| Admin auth | `/api/admin/auth/login`, `/api/admin/auth/logout`, `/api/admin/me` | Admin only after login |
| Admin operations | `/api/admin/dashboard`, `/api/admin/players`, `/api/admin/submissions`, `/api/admin/audit-log`, `/api/admin/admins` | Role protected |

A submission never accepts a player identity as an authority. The backend derives the owner from the authenticated player token. Evidence is hashed for duplicate detection; flagged submissions do not update official statistics until an administrator takes action. Approval updates statistics, XP, rank, peak rank, recent performance, and the audit log. Rejection requires a reason visible to the player.

## Frontend structure

The frontend is no longer a single inline HTML application. `public/index.html` is a small entry shell, `public/app.js` contains modular route/view functions, and `public/styles.css` contains the responsive visual system. The player and admin portals are distinct experiences, while public leaderboard and XN-ID search remain accessible without authentication.

## Validation

Run:

```bash
npm test
```

The integration suite verifies secure bootstrap, concurrent registration and unique XN-ID generation, duplicate email handling, valid and invalid authentication, player-to-admin isolation, server-side submission ownership, private-field redaction, submission retrieval, approval idempotency, leaderboard/statistics updates, and audit logging.

Runtime data (`data.json`) and backups (`data-backups/`) are intentionally excluded from source control.
