# Mansour & Partners — law office case management (Next.js)

A web application for a small law office: clients, cases, hearings, deadlines, documents
and an audit trail. This is the **Next.js rebuild** of the ASP.NET Core build, made so it
can run on Vercel with an external Postgres database (Neon, or any hosted Postgres).

Arabic first, right to left, with an English toggle. The interface, the labels, the dates
and the dark/brass styling come from the .NET build; the stored values in the database
(`open`, `judgment`, `owner`, …) stay English, exactly as before.

```
Next.js 15 (App Router, TypeScript) · Postgres via DATABASE_URL · no custom server
```

## What you need

- Node.js 20 or newer (`node -v`).
- A Postgres database. Locally that can be a Postgres you install, or a free Neon database.
- Nothing else: `npm install` fetches the rest.

## Run it locally

```bash
cd lawoffice-next
npm install

cp .env.example .env.local
# edit .env.local:  DATABASE_URL=...   SESSION_SECRET=...

npm run db:apply     # creates the tables, the triggers and the view
npm run db:seed      # creates the one owner account and the five deadline rules

npm run dev          # http://localhost:3000
```

`db:seed` needs the owner's password in the environment, so no password is ever stored in
this repository:

```bash
SEED_OWNER_USERNAME=setate \
SEED_OWNER_FULL_NAME="Your Name" \
SEED_OWNER_PASSWORD='the password you want' \
npm run db:seed
```

Use the password the office already uses, or a new one. It is hashed with the same
`pbkdf2_sha256` format the .NET build used, so a database created there still signs in here.

To see the interface with records in it, there is a demo dataset (three staff accounts with
known passwords, six clients, six cases, hearings, deadlines, documents):

```bash
npm run db:seed-demo     # DEMO ONLY — never run this against the office database
```

It signs you in as `karim` / `lawyer123` (lawyer), `sara` / `secret123` (secretary) or
`adel` / `owner123` (owner).

For a **production** check locally, run `npm run build` and then `npm start`.

## Environment variables

| Name | Needed for | Notes |
|---|---|---|
| `DATABASE_URL` | everything | Postgres connection string. Hosted databases need `?sslmode=require`. |
| `SESSION_SECRET` | sign-in | Signs the sign-in cookie. 32+ random characters. The app refuses to sign anyone in without it in production. |
| `SEED_OWNER_USERNAME` | `db:seed` only | Default `setate`. |
| `SEED_OWNER_FULL_NAME` | `db:seed` only | Defaults to the username. |
| `SEED_OWNER_PASSWORD` | `db:seed` only | Required; never stored in a file. |
| `DATABASE_POOL_MAX` | optional | Postgres pool size per instance. Default 5. |

Generate a secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server on port 3000. |
| `npm run build` / `npm start` | Production build and server. |
| `npm run typecheck` | TypeScript, no emit. |
| `npm run db:apply` | Applies `db/schema.sql`. **Drops and rebuilds every table.** |
| `npm run db:seed` | Owner account + the five deadline rules. Safe to run once. |
| `npm run db:seed-demo` | Demo fixtures. Never on the office database. |

## Where things are

```
db/schema.sql              the whole database: 11 tables, 8 enum types, 4 triggers, 1 view
db/seed-data.json          the five deadline rules a fresh office starts with
scripts/apply-schema.mjs   applies schema.sql to DATABASE_URL
scripts/seed.mjs           the one owner account + the rules
scripts/seed-demo.mjs      demo fixtures (disposable)
src/middleware.ts          the language and the address, handed to every page
src/app/layout.tsx         the shell: top bar, banners, footer, fonts
src/app/page.tsx           case list (with search)
src/app/cases/new/         open a case, add a client
src/app/cases/[id]/        one case: hearings, deadlines, events, documents, audit trail
src/app/hearings/          agenda for the next 21 days
src/app/deadlines/         open deadlines + rules in force
src/app/documents/[id]/    document with its versions
src/app/admin/users/       owner only: accounts and roles
src/app/admin/rules/       owner only: deadline rules
src/app/audit/             owner only: the append-only log
src/app/login/             sign in
src/app/lang/[code]/       the Arabic/English switch (a cookie, 30 days)
src/app/actions.ts         every write: one server action per form
src/lib/queries.ts         every SQL statement, in one file
src/lib/auth.ts            session cookie, password check, role and record checks
src/lib/i18n.ts            Arabic/English text, labels, date formatting
src/lib/i18n-strings.ts    generated from the .NET build's Strings.g.cs — same keys, same text
src/lib/validate.ts        the form rules the DataAnnotations carried
public/style.css           the same stylesheet as the .NET build
public/fonts/              Cairo and Noto Naskh Arabic, bundled, no CDN
```

## What is ported

Every page and every behaviour in the .NET build:

- **Sign-in, roles, sessions.** Owner, lawyer, secretary. A 12-hour signed cookie, no
  server-side session table. Every page and every form re-checks the role on the server;
  a refusal writes an `ACCESS_DENIED` row.
- **Cases.** The list reads the `case_overview` view; search over case number, title,
  client and court; a lawyer sees only the cases they are on; status changes
  (`open` → `on_hold` → `won`/`lost`/`closed`) with an audit row.
- **Case intake.** Owner only: case number, title, client, court, type, opening date, and
  at least one lawyer; the client can be added from the same page.
- **Hearings.** The agenda for the next 21 days (a lawyer sees only their own), booking
  with the conflict check: two hearings for one lawyer at the same time, or one case in two
  courts at once, are refused inside a transaction that locks the rows it read. The unique
  `(lead_lawyer_id, starts_at)` index is still the backstop.
- **Deadlines.** Computed by the database from the rules table when an event is recorded
  (`APPEAL` 40 days, `CASSATION` 60, `OBJECTION` 10, `EXHIBITS` 15, `FEE` 7). Marking one
  done or missed, and the owner's Recompute action, both audit the change.
- **Events.** Judgment, notification or filing; recording one creates every deadline its
  trigger type matches, in one `INSERT … SELECT`.
- **Documents.** Text bodies with append-only versions, SHA-256 per version, version history
  you can open any of, "save as version n+1" — the previous rows are never touched. The
  database itself refuses `UPDATE` and `DELETE` on `document_versions`.
- **Audit log.** Append-only, filterable by action and entity, with the Arabic labels the
  .NET build showed instead of the stored codes.
- **Admin.** Users (create, disable, enable, roles) and the deadline rules.
- **Arabic first.** Right to left by default, the pill switches to English and back (cookie,
  30 days), Latin digits inside Arabic sentences (`.n` isolation), Arabic month and weekday
  names, and every string from the same dictionaries.

## What is different, and why

- **Postgres instead of MySQL.** `ENUM` became eight Postgres enum types with the same
  English values; `AUTO_INCREMENT` became identity columns; `MEDIUMTEXT` became `text`;
  `DATE_ADD`/`DATEDIFF` became date arithmetic; the four append-only triggers are PL/pgSQL
  and raise the same messages; `GROUP_CONCAT` became `string_agg`.
- **One office clock.** Times are `timestamp` without a zone, in Cairo wall-clock time, and
  "today" is `office_now()` (`now() AT TIME ZONE 'Africa/Cairo'`). The .NET build used the
  server's local time.
- **No antiforgery token field.** Forms post to server actions, which Next accepts only from
  this site's own origin, and the session cookie is `SameSite=Lax`. The protection is the
  same kind; the mechanism is Next's rather than `@Html.AntiForgeryToken()`.
- **Refusals.** A refused page shows the same 403 card and writes the same audit row. Two
  details differ, both forced by the App Router: a page rendered as a refusal carries HTTP
  200 with the 403 body (a page cannot set a status code), and a refused form submission
  redirects to `/forbidden?rule=deny_book` instead of answering the POST with a 403.
- **URLs** have no trailing slash (`/hearings`, not `/hearings/`).
- **One-shot banners** live in a cookie, as before, but are cleared by a small request after
  the page has shown them, so a prefetched page can never swallow a message.
- **No file upload.** The .NET build had none either: a document is a text body with
  versions. There is no PDF storage and no full-text search, exactly as the original README
  said.

## Honest limits

- Documents are text, not files.
- Deadlines are calendar days; Egyptian court holidays are not modelled.
- There is no "sign out everywhere": the session is a cookie.
- The demo seed creates accounts with known passwords. Use `db:seed` and `admin/users` for a
  real office.
