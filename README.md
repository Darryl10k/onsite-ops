# On-site ops: standalone setup guide

This folder is your On-site ops app, set up to run on its own website instead of inside Claude. Staff sign in with an email and password. Records are kept in your own database, and the assistant uses your own Anthropic account.

You'll use four free or low-cost services. Each account is in your name.

- **Supabase:** the database, file storage and staff logins.
- **GitHub:** holds a copy of these files.
- **Vercel:** hosts the website.
- **Anthropic:** runs the assistant. This one is optional, and you're billed for each question.

## What's in this folder

- `index.html`, `courses.js`: the app itself.
- `platform.js`: connects the app to Supabase and handles sign-in.
- `api/ai.js`: the assistant's server code. Your Anthropic key stays here and never reaches the browser.
- `api/config.js`: passes your public Supabase settings to the browser.
- `supabase/schema.sql`: creates the database tables, security rules and file storage.
- `supabase/seed.sql`: optional made-up sample records, so you can try the app.
- `package.json`, `vercel.json`: settings Vercel needs.

## Step 1: Create the database

1. Go to supabase.com and create a free account.
2. Click **New project**. Pick a name like `onsite-ops`, set a strong database password and save it somewhere safe, and choose the region closest to you (a US Central or US East region for Houston).
3. When the project is ready, open **SQL Editor** in the left menu, then **New query**.
4. Open `supabase/schema.sql` from this folder, copy all of it, paste it in, and click **Run**. You should see "Success".
5. Optional: do the same with `supabase/seed.sql` to load the sample records. You can delete them later with the line at the top of that file.

## Step 2: Turn off public sign-ups

Only people you invite should get in.

1. In Supabase, open **Authentication**, then **Sign In / Providers**.
2. Turn off **Allow new users to sign up** and save.

## Step 3: Copy your Supabase settings

Click **Connect** at the top of your project (or open **Project Settings**, then **API**). Copy these two values into a note:

- **Project URL**: looks like `https://abcd1234.supabase.co`
- **anon public key**: a long string. Newer projects call it the **publishable key**. Either one works.

Never use the **service_role** or **secret** key in this app. That key skips all security rules.

## Step 4: Put the files on GitHub

1. Go to github.com and create a free account.
2. Click **New repository**. Name it `onsite-ops`, choose **Private**, and create it.
3. Click **uploading an existing file**. Unzip this folder on your computer, then drag everything inside it into the page, including the `api` and `supabase` folders.
4. Click **Commit changes**.

## Step 5: Put the website online with Vercel

1. Go to vercel.com and sign up with your GitHub account.
2. Click **Add New**, then **Project**, and import your `onsite-ops` repository.
3. Leave **Framework Preset** as **Other**.
4. Open **Environment Variables** and add:
   - `SUPABASE_URL`: your Project URL from step 3
   - `SUPABASE_ANON_KEY`: your anon or publishable key from step 3
   - `ANTHROPIC_API_KEY`: leave this out for now if you don't have one yet (step 9)
5. Click **Deploy**. When it finishes, Vercel shows your website address, like `https://onsite-ops.vercel.app`. Copy it.

If you open the site and see "Setup needed", the two Supabase values are missing or mistyped. Fix them under **Settings**, **Environment Variables**, then open **Deployments** and choose **Redeploy**.

## Step 6: Point sign-in emails to your website

1. In Supabase, open **Authentication**, then **URL Configuration**.
2. Set **Site URL** to your Vercel address.
3. Under **Redirect URLs**, add the same address and save.

## Step 7: Invite yourself and become a manager

1. In Supabase, open **Authentication**, then **Users**, then **Add user**, then **Send invitation**. Enter your email.
2. Open the invite email and click the link. Your website opens and asks you to choose a password.
3. Back in Supabase, open **SQL Editor** and run this line with your email in place of the example:

   `update public.profiles set role = 'admin' where email = 'you@example.com';`

4. On your website, sign out and sign back in. The bottom of the menu should say **Manager**.

Managers can see and change private details (dates of birth, ID details and private files). Staff can't.

## Step 8: Invite your team

Invite each person the same way as step 7, part 1. They start as **Staff**. Make someone a manager with the same SQL line and their email.

To remove someone, open **Authentication**, then **Users**, find them, and delete the user.

Supabase's built-in email sender only sends a few emails an hour. That's fine for testing. For a full team, set up your own email sender under **Authentication**, then **Emails**, then **SMTP Settings**.

## Step 9: Turn on the assistant (optional)

1. Go to console.anthropic.com and create an account. This is separate from your Claude account.
2. Add a payment method or credits under **Billing**.
3. Open **API Keys** and create a key. Copy it. You won't be able to see it again.
4. In Vercel, open your project, then **Settings**, then **Environment Variables**. Add `ANTHROPIC_API_KEY` with your key.
5. Open **Deployments** and choose **Redeploy**.

The assistant uses Claude Opus 5.5. It's billed for each question, and each question sends a summary of your records, so cost grows with how much data you have. To use the lower-priced Claude Sonnet 5.5 instead, add an environment variable `ANTHROPIC_MODEL` set to `claude-sonnet-5-5`, then redeploy. You can set a monthly spending limit in the Anthropic console.

## What it costs

- **Supabase:** free to start. Free projects pause after about a week with no use, and the free plan has no automatic backups. For daily use with real data, the Pro plan is the safer choice.
- **Vercel:** the free Hobby plan is for personal, non-commercial use. A business should use the Pro plan.
- **GitHub:** free for a private repository.
- **Anthropic:** billed for each assistant question.

Check each company's pricing page for current prices.

## Before you add real residents

- Decide who gets a manager account and who gets a staff account.
- Turn on backups (Supabase Pro), and download key reports regularly from the Reports page.
- Don't store full Social Security numbers, bank account numbers or card numbers anywhere in the app.
- Have an attorney review the e-signing, the lease and notice templates, the tenant selection plan, and the handbook and SOPs.
- Collecting rent online would need a payment processor, which this version doesn't include.
- If you record calls, check Texas law and your phone system's rules first.

## How security works

- Nobody can read or change anything without signing in.
- The database checks every request. Staff can read and change normal records. Only managers can see private details and private files, or delete files.
- Files are private. The app opens them with links that expire after an hour.
- Every change to a record is saved in a history table that managers can read in Supabase.
- Your Anthropic key stays on the server.

## Good to know

- This website and the version inside Claude are separate copies. Data doesn't move between them.
- When the app gets new features, upload the new files to GitHub the same way. Vercel updates the website on its own.
- If something breaks, the **Logs** tab in Vercel and the **Logs** section in Supabase show what went wrong.
