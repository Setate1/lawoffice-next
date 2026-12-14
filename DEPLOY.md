# Deploying this app to Vercel, step by step

Written for someone who has never deployed a Next.js app. You will create a database at
Neon, put the code on GitHub, connect it to Vercel, set two secrets, and open the site.
Budget about 30 minutes.

You need: a GitHub account, a Vercel account (free), a Neon account (free), and this
project folder on your computer with Node.js 20+ installed.

---

## Step 1 — Create the database (Neon)

1. Go to <https://neon.tech> and sign up (GitHub login is fine).
2. Create a project. Any region close to Egypt is good (Frankfurt is usually the closest).
   Neon creates a database for you, usually called `neondb`.
3. Open **Connection string** / **Connect** and copy the string. It looks like:

   ```
   postgresql://neondb_owner:AbC123xyz@ep-cool-name-12345678-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require
   ```

   Copy the **pooled** one if Neon offers both (the host name contains `-pooler`). Keep
   `?sslmode=require` at the end. Treat this string as a password: anyone who has it can
   read and change the office data.

Vercel's own "Postgres" storage option also works; if you use it, Vercel puts the connection
string in the project's environment variables for you in Step 6, and you can skip copying it
here.

## Step 2 — Create the tables

You can do this from your computer or from the Neon console.

**From your computer (recommended, because it also creates your login):**

```bash
cd lawoffice-next
npm install
```

Create a file called `.env.local` in the project folder (copy `.env.example`) and put the
connection string in it:

```
DATABASE_URL=postgresql://...your neon string...?sslmode=require
SESSION_SECRET=anything-for-now
```

Then:

```bash
npm run db:apply
```

You should see `Schema applied.` and the list of eleven tables and the view.

**Or in the Neon console:** open the **SQL Editor**, paste the whole of `db/schema.sql`, and
run it.

> `db/schema.sql` drops and rebuilds every table. That is what you want on a fresh database,
> and never what you want on one that already has the office's cases.

## Step 3 — Create the owner account

Still in the project folder, with the same `.env.local`:

```bash
SEED_OWNER_USERNAME=setate \
SEED_OWNER_FULL_NAME="Your Full Name" \
SEED_OWNER_PASSWORD='the password you want' \
npm run db:seed
```

It prints `Owner account created` and `Deadline rules in force: 5`. The password is hashed
before it is stored; it is not written into any file.

(On Windows PowerShell, set the three variables with `$env:SEED_OWNER_PASSWORD="..."` on
separate lines first, then run `npm run db:seed`.)

Optional, to check everything works before deploying: `npm run dev`, open
<http://localhost:3000>, sign in, add a client and a case, then stop the server with Ctrl+C.

## Step 4 — Make a secret for the sign-in cookie

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Copy the line it prints. You will paste it into Vercel as `SESSION_SECRET`. Do not reuse the
placeholder from Step 2. If this value is missing, the app refuses to sign anyone in and
logs an error saying so.

## Step 5 — Put the code on GitHub

1. Create an empty repository at <https://github.com/new> (private is fine). Do not add a
   README.
2. In the project folder:

   ```bash
   git init
   git add .
   git commit -m "Law office case management"
   git branch -M main
   git remote add origin https://github.com/YOUR-NAME/YOUR-REPO.git
   git push -u origin main
   ```

`.gitignore` already keeps `.env.local` and `node_modules` out of the repository, so your
database password is not uploaded. Check with `git status` that `.env.local` is not listed.

## Step 6 — Import the project into Vercel

1. Go to <https://vercel.com/new> and sign in with GitHub.
2. Find your repository and press **Import**.
3. Vercel recognises Next.js by itself. Leave Framework Preset, Build Command and Output
   Directory alone.
4. Open **Environment Variables** and add two:

   | Name | Value |
   |---|---|
   | `DATABASE_URL` | the whole Neon connection string from Step 1 (with `?sslmode=require`) |
   | `SESSION_SECRET` | the line you generated in Step 4 |

   Leave the environments as they are (Production, Preview, Development).
5. Press **Deploy**. The first build takes a couple of minutes.

## Step 7 — Open the site

Vercel gives you an address like `https://your-repo-name.vercel.app`. Open it: you should
see the Arabic sign-in card. Sign in with the username and password from Step 3.

Then, in the app:

- **Users** (top bar) — create the lawyer and secretary accounts.
- **Rules** — check the five deadline rules are the ones the office uses.
- **Cases → Open a case** — add the first client and case.

## If something goes wrong

| What you see | What it means |
|---|---|
| `500` with "SESSION_SECRET is not set" in the Vercel logs | Add `SESSION_SECRET` in Vercel → Settings → Environment Variables, then redeploy (Deployments → ⋯ → Redeploy). |
| `500` with "DATABASE_URL is not set" | The variable is missing, or was added after the last deploy. Redeploy. |
| `relation "users" does not exist` | Step 2 was not run against this database. Run `npm run db:apply` with this database's `DATABASE_URL`. |
| `password authentication failed` / `no pg_hba.conf entry` | The connection string is wrong, or the `?sslmode=require` part was dropped. |
| Sign-in says the password is wrong | Step 3 hashed a different password than you typed. You can add a new owner directly: `npm run db:seed` only creates one if the `users` table is empty, so instead insert a new user from the app once you are in, or re-run `db:apply` on a fresh database and seed again. |
| The page loads but every table is empty | That is a fresh office: no demo data is created on purpose. Add clients and cases from the interface. |

## Updating the site later

Push to `main` on GitHub; Vercel rebuilds and redeploys automatically. Database changes are
not automatic: `db/schema.sql` is the only schema, and it rebuilds tables, so treat schema
changes as a deliberate job, done with a backup first.
