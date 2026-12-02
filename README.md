# Hill Farms & Wildlife Survey

A survey website for an NCSC project on wildlife damage and farmland degradation in hilly regions.
Responses are stored in Supabase. There is also a private dashboard where the team can see the results.

It is plain HTML, CSS and JavaScript with no dependencies. A tiny build script turns your `.env` settings into the site's config.

```
index.html              Landing page and the survey
dashboard.html          Team dashboard (sign-in required)
assets/js/questions.js  All survey questions (edit wording or add questions here)
assets/js/survey.js     Survey engine
assets/js/dashboard.js  Dashboard
assets/css/styles.css   Design
assets/js/config.js     Fallback config, only for opening index.html without a build
supabase/schema.sql     Database setup, run once in Supabase
.env                    Your Supabase keys and project credits (never committed)
.env.example            Template for .env (committed)
scripts/                setup.mjs (first run), build.mjs (makes dist/), dev.mjs (local preview), check.mjs (health check)
vercel.json             Vercel build settings and security headers
.github/workflows/      GitHub Actions check that runs on every push
```

You need **Node.js 18 or newer** (https://nodejs.org) and **Git** (https://git-scm.com).

## 1. Create the database
1. Create a free project at https://supabase.com.
2. Open **SQL Editor → New query**, paste everything from `supabase/schema.sql`, then click **Run**.
   This creates the `survey_responses` table and the security rules:
   - Anyone with the survey link can **add** a response.
   - Nobody can read, change or delete responses except team members you list.

## 2. Fill in `.env`
Open a terminal in this folder and run this once:
```bash
npm run setup
```
It creates `.env` from `.env.example` and adds the GitHub Actions check (`.github/workflows/ci.yml`). Existing files are never overwritten.

1. In Supabase, open **Project Settings → API** (or **API Keys**).
2. Open `.env` and paste the **Project URL** into `SUPABASE_URL` and the **anon** or **publishable** key into `SUPABASE_ANON_KEY`.
3. Fill in the `PROJECT_…` lines with your school, guide teacher and team.

The anon key is safe in a browser because the database rules protect the data.
**Never** use the `service_role` or `sb_secret_` key. The build stops with an error if you try.

## 3. Run it on your computer
```bash
npm run dev
```
Open http://localhost:3000 for the survey and http://localhost:3000/dashboard for the dashboard.
The page rebuilds when you save a file or change `.env`.
Other commands: `npm run build` creates the `dist/` folder, and `npm run check` checks scripts and questions.

## 4. Give the team dashboard access
1. In Supabase, open **Authentication → Users → Add user → Create new user**. Enter an email and password, and tick *Auto confirm*.
2. In the SQL Editor, run this, using the same email:
   ```sql
   insert into public.survey_admins (email) values ('teacher@example.com');
   ```
3. Under **Authentication → Sign In / Providers**, turn off *Allow new users to sign up*, so only people you add can sign in.

## 5. Put it on GitHub
Create an empty repository at https://github.com/new. Name it something like `hill-farms-survey`, choose Private or Public, and **don't** add a README. Then, in this folder:

```bash
git init -b main
git add .
git commit -m "Hill Farms & Wildlife Survey"
git remote add origin https://github.com/YOUR-USERNAME/hill-farms-survey.git
git push -u origin main
```

`.env` is listed in `.gitignore`, so your keys stay on your computer. Run `git status` before committing if you want to confirm `.env` isn't listed.
After each push, the **Actions** tab on GitHub runs a check (`.github/workflows/ci.yml`). A red cross there means something broke.

## 6. Deploy on Vercel
1. Sign in at https://vercel.com with your GitHub account.
2. Click **Add New… → Project**, then **Import** your `hill-farms-survey` repository.
3. Leave *Framework Preset* as **Other**. `vercel.json` already sets the build command (`npm run build`) and output folder (`dist`).
4. Open **Environment Variables** and add the same names and values as your `.env`. `SUPABASE_URL` and `SUPABASE_ANON_KEY` are required, and the `PROJECT_…` lines are optional.
   A quick way is to copy the whole `.env` file and paste it into the first *Key* box. Vercel splits it into separate variables.
5. Click **Deploy**. You get a link like `https://hill-farms-survey.vercel.app`.

**Custom domain (agro.shrey.online):** in Vercel open **Settings → Domains**, add `agro.shrey.online`, then at your DNS provider for `shrey.online` add a **CNAME** record: name `agro`, value `cname.vercel-dns.com`. In Supabase, set **Authentication → URL Configuration → Site URL** to `https://agro.shrey.online`.

After that, every `git push` to `main` deploys automatically, and pull requests get their own preview links.
If the Supabase variables are missing, the Vercel build stops with a clear message instead of publishing a broken survey.
To change a key later, edit it in **Vercel → Settings → Environment Variables**, then click **Redeploy**.

`vercel.json` also adds security headers: a Content Security Policy, no embedding in other sites, location access only for this site, and no search indexing of the dashboard.
If you use a custom Supabase domain instead of `*.supabase.co`, add it to `connect-src` in `vercel.json`.

## Features

**Survey**
- One question per screen, with a hill-ridge progress line.
- Follow-up questions appear only when they apply. For example, "Which one causes the most loss?" lists only the animals that person chose.
- Keyboard shortcuts on computers: press A, B, C… to choose, 1–5 on the rating question, and Enter to continue.
- Progress saves on the device after every answer. People can leave and continue later.
- A review screen before submitting, where any answer can be changed.
- Works with poor signal: if there is no internet at submit time, the response is kept on the phone and sent automatically the next time the page opens online.
- Optional GPS location, so results can be mapped.
- Interviewer mode: students recording answers for villagers can choose "Record another response". Their name and village carry over to the next response.
- Spam protection with a hidden honeypot field. Each response gets a reference code such as `HF-7KQ2MX`.
- Accessible: screen-reader labels, visible keyboard focus, and support for reduced-motion settings. Works on phones, tablets and computers.

**Dashboard**
- Secure sign-in. Only emails listed in `survey_admins` can see data.
- Live updates: new responses appear without refreshing.
- Summary numbers and charts: animals causing damage, how often crops are damaged, harvest lost, springs, preferred solutions, and responses by district.
- Filter by district, time period or interviewer. Search by village, name or reference.
- Open any response to see every answer. Responses can be deleted.
- Download CSV (opens in Excel or Google Sheets) or JSON for analysis.

## Handy links for field teams
Pre-fill the interviewer name and village by adding them to the link:

```
https://agro.shrey.online/?by=Asha%20Rawat&village=Khirsu&district=Pauri%20Garhwal&state=Uttarakhand
```

Add `#start` to the end of the link to open the survey directly.

## Changing questions
Edit `assets/js/questions.js`. Each question has an `id`, a `type` and `options`.
Option values (such as `wild_boar`) are what get stored, so keep them stable after collection starts.
The `answers` column stores every answer, so new questions need no database changes.
