# YOGA Accounts

Rent, reimbursements and shared expenses for the YOGA community. An installable phone app (PWA) that runs entirely on free tiers.

## What it does

- **Rent.** Rent is added for every resident on the 25th, then reminders go out every 2 days until it's paid (in the app, by phone notification and by email). Part payments carry forward. A resident can say "I'll pay on the 5th", which pauses their reminders until that day.
- **Short stays.** A resident who stayed 15 days or less the month before can ask for a lower rent (₹9,500, or ₹7,000 for under a week; both editable in Settings), even after paying. The rent changes when an admin approves, and anything overpaid carries forward.
- **Signing up.** People add themselves: they confirm their email with a code, then give their name and WhatsApp number. The app only accepts valid Indian mobile numbers nobody else uses. They see nothing until an admin messages that number and approves them under Admin > People.
- **Payments.** A resident taps Pay, which opens their UPI app with the amount filled in. Back in the app they confirm with a screenshot, or mark a cash payment. The accounts team swipes to approve.
- **Reimbursements.** Claims with a bill photo and a category. The admin approves each one to be paid back, or taken off rent.
- **Shared expenses.** Splitwise-style: split equally, by amount or by shares. The admin can move a share into rent.
- **Services.** A service manager (Admin > People, "Service manager"; they see no rent or payments) lists the services and sets how many a week each resident does and which ones they can do. The app shares out each week fairly: it never goes over anyone's limit, skips people who are away, and gives people their top three when it can. The manager checks the plan, changes any name, and publishes it.
- **Can't make it.** A resident taps "I can't", or adds days away, and everyone who could do it is asked. The first to accept gets the service and earns credits (5 by default). Managers can also give credits or use them up.
- **Service reminders.** 30 minutes before each service, and in Google Calendar through an emailed invitation, which is updated or cancelled when the plan changes.
- **Phone notifications.** On by default: the app asks each person to allow them the first time they open it (iPhones need the app on the Home Screen first). They can be tested or turned off under Alerts.
- **Admin.** Who owes what, approvals, people, UPI accounts, settings and CSV downloads.

## Stack

Next.js 16 (App Router) on **Vercel Hobby**, Postgres and file storage on **Supabase Free**, email through Gmail SMTP, and Web Push for notifications. No paid services.

## Set up (first time)

1. **Vercel.** Sign in with GitHub and import this repo.
2. **Database.** In the Vercel project, go to Storage > Create > Supabase (free). This creates the Supabase project and adds `POSTGRES_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_JWT_SECRET` to the project automatically.
3. **Variables.** Add `FIRST_ADMIN_EMAIL` (your Gmail) and `FIRST_ADMIN_NAME`, plus `GMAIL_USER` and `GMAIL_APP_PASSWORD` for sending email (Google Account > Security > App passwords). Then redeploy.
4. **Open the app.** On first use the app creates its tables, its photo storage and its notification keys, and makes `FIRST_ADMIN_EMAIL` the first admin. Log in, add the UPI accounts under Admin > Settings, and share the app link so residents can sign up.

`vercel.json` runs the daily job at about 09:00 IST. Everything in `.env.example` beyond the variables above is optional.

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

## Changing the database

Add a numbered file to `db/migrations`. The app runs any file it hasn't run yet the next time it starts.

## Free-tier notes

- A Supabase Free project pauses after 7 days with no activity. The daily cron job keeps it active.
- Vercel Hobby runs cron once a day; timing can drift within the hour.
- Vercel Hobby can't run a job every few minutes, so service reminders are started by Supabase Cron (`pg_cron` and `pg_net`, free). The app sets this up by itself on the live site and shows a warning under Services > Manage if it isn't running. If the app's address or `SESSION_SECRET` changes, the next daily job updates it.
- Gmail sends up to about 500 emails a day, enough for 30 residents. Each service sends one calendar email (about 60 a week).

## Develop

```bash
npm install
cp .env.example .env.local   # point DATABASE_URL at a local or Supabase Postgres
npm run dev
TEST_DATABASE_URL=postgres://... npx vitest run   # money-flow tests need an empty test database
```
