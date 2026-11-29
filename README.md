# AWP Event Planner — Samsung SDS Dubai

Internal web app for planning the quarterly team event (AWP): company memory of past events,
budget and taxi checks, venue research, email drafts for Knox, team polls and booking records.

**Status:** Phases 0–1 complete — app shell, settings, logins and roles, audit log, budget / taxi calculator,
and company memory: record and edit past events, venues, costs, team feedback and decisions,
with search, filters and an Excel import (template + preview). See the blueprint for the roadmap.

## How it runs

| Piece | Service | Notes |
| --- | --- | --- |
| App | Netlify (free plan) | Builds automatically from this repository's `main` branch |
| Database | Neon PostgreSQL (free plan) | Connection string in the `DATABASE_URL` environment variable |
| First login | `SETUP_CODE` environment variable | Needed once, to create the first Admin |

On every Netlify build, `npm run db:migrate` applies database changes and adds the starting data
(it never overwrites what you've edited), then the app is built.

## Environment variables (Netlify → Site configuration → Environment variables)

| Name | Value |
| --- | --- |
| `DATABASE_URL` | The Neon connection string (starts with `postgresql://`). Keep it private. |
| `SETUP_CODE` | Any long secret phrase you choose. You type it once on the first-time setup page. |

## For developers

```bash
npm install
npm run db:migrate          # creates a local PGlite database in .pglite/ (no Postgres install needed)
SETUP_CODE=dev npm run dev  # http://localhost:3000 → first-time setup
npm test                    # calculator unit tests
npm run build
```

- Next.js 16 (App Router, TypeScript), Tailwind CSS 4, Drizzle ORM.
- Without `DATABASE_URL`, the app uses PGlite (real PostgreSQL running inside Node) stored in `.pglite/`.
- Database structure: `src/lib/db/schema.ts`. After changing it, run `npm run db:generate` and commit the new file in `drizzle/`.
- Company defaults (AED 220.35 per person, AED 30 taxi limit, Dubai Taxi tariff, ranking weights): `src/lib/defaults.ts`, editable in the app under Settings.
- Every page and server action checks the login on the server (`requireUser` in `src/lib/auth.ts`).
- No external email is ever sent by this app; drafts are copied into Knox manually.
