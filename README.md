# YOGA Accounts

Rent, reimbursements and shared expenses for the YOGA community. An installable phone app (PWA) that runs entirely on free tiers.

## What it does

- **Rent.** Rent is added for every resident on the 25th, then reminders go out every 2 days until it's paid (in the app, by phone notification and by email). Part payments carry forward. A resident can say "I'll pay on the 5th", which pauses their reminders until that day.
- **Payments.** A resident taps Pay, which opens their UPI app with the amount filled in. Back in the app they confirm with a screenshot, or mark a cash payment. The accounts team swipes to approve.
- **Reimbursements.** Claims with a bill photo and a category. The admin approves each one to be paid back, or taken off rent.
- **Shared expenses.** Splitwise-style: split equally, by amount or by shares. The admin can move a share into rent.
- **Admin.** Who owes what, approvals, people, UPI accounts, settings and CSV downloads.

## Stack

Next.js 16 (App Router) on **Vercel Hobby**, Postgres and file storage on **Supabase Free**, email through Gmail SMTP, and Web Push for notifications. No paid services.

## Set up (first time)

1. **Supabase.** Create a project (region: Mumbai). In the SQL Editor, run `db/migrations/001_init.sql`. Under Storage, create a **private** bucket named `uploads`.
2. **Gmail.** Use the community Gmail, turn on 2-Step Verification, then create an App password.
3. **Keys.** Run `npx web-push generate-vapid-keys` and make two random secrets with `openssl rand -hex 32`.
4. **Vercel.** Import this GitHub repo, add every variable from `.env.example`, and deploy. `vercel.json` schedules the daily job at 09:00 IST.
5. **First admin.** In the Supabase SQL Editor:
   `insert into members (email, name, is_resident, is_admin) values ('you@gmail.com', 'Your Name', true, true);`
   Then log in and add everyone else under Admin > People, and the UPI accounts under Admin > Settings.

## Moving to another account or email later

Nothing in the code is tied to one person. Every account and key is an environment variable.

| What | How to move it |
|---|---|
| GitHub repo | Repo Settings > Transfer ownership |
| Vercel project | Project Settings > Transfer, or invite the new owner and then leave |
| Supabase project | Organization Settings > invite the new owner as Owner, then leave (or Project > Transfer) |
| Sending Gmail | Change `GMAIL_USER` and `GMAIL_APP_PASSWORD` in Vercel, then redeploy |
| Admins | Admin > People: tick "Accounts team" for the new people |

Moving does not lose any data, logins or phone notification subscriptions. Only changing `SESSION_SECRET` logs people out, and only changing the VAPID keys makes people turn notifications on again.

## Free-tier notes

- A Supabase Free project pauses after 7 days with no activity. The daily cron job keeps it active.
- Vercel Hobby runs cron once a day; timing can drift within the hour.
- Gmail sends up to about 500 emails a day, far more than 30 residents need.

## Develop

```bash
npm install
cp .env.example .env.local   # point DATABASE_URL at a local or Supabase Postgres
npm run dev
TEST_DATABASE_URL=postgres://... npx vitest run   # money-flow tests need an empty test database
```
