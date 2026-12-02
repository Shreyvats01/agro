/*
 * Site configuration.
 *
 * Using .env (recommended)? Leave this file as it is. `npm run dev` and Vercel
 * generate the real config from .env / Vercel Environment Variables into dist/.
 * Edit this file directly only if you open index.html without a build step.
 *
 * 1. In Supabase, open Project Settings → API (or "API Keys").
 * 2. Copy the Project URL and the anon / publishable key into the fields below.
 *    The anon key is meant to be public: the database rules in supabase/schema.sql
 *    only let visitors ADD responses, never read, change or delete them.
 * 3. Never put the service_role / secret key in this file.
 */
window.SURVEY_CONFIG = {
  supabaseUrl: 'https://YOUR-PROJECT-REF.supabase.co',
  supabaseAnonKey: 'YOUR-ANON-OR-PUBLISHABLE-KEY',

  // Shown on the landing page and footer. Edit freely.
  project: {
    title: 'Hill Farms & Wildlife Survey',
    programme: "National Children's Science Congress 2026",
    school: 'Your School Name, District',
    guide: 'Guide teacher: Name',
    team: 'Student team: Name, Name, Name',
    contactEmail: '' // optional, e.g. 'team@example.com'
  }
};
