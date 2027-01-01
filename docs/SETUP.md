# Setting up the calendar

You need the GitHub repository and one Supabase project. Everything the calendar creates in Supabase starts with `cal_`, so it does not touch other tables in the project. Accounts are the exception: they belong to the whole project, and so does the sign-up switch in step 2.

## 1. Create the tables

In Supabase, open **SQL Editor**, paste all of [`01_calendar.sql`](../supabase/migrations/01_calendar.sql) and run it once. Then do the same with [`03_links_and_time_zone.sql`](../supabase/migrations/03_links_and_time_zone.sql) and [`04_flights.sql`](../supabase/migrations/04_flights.sql). `02` follows in step 5.

## 2. Sign-in settings

Under **Authentication**:

- Turn **off** new user sign-ups, so that strangers cannot register.
- Check that **TOTP (authenticator app)** is on for multi-factor sign-in.
- Under **URL Configuration**, set the site address to where the app runs, for example `https://peckmanger.github.io/basic-calendar/`, and add the same address to the redirect list. Password emails need this.

## 3. Add people

Under **Authentication > Users**, choose **Add user** and enter an email and a first password, or send an invitation. People who were invited choose their password first. At the first sign-in the app asks each person to set up an authenticator app.

If someone has no password yet or forgot it, **Passwort vergessen?** on the sign-in page sends them a new link.

If someone loses their phone, delete their authenticator factor for that user in Supabase. They then set up a new one at the next sign-in.

## 4. Connect the app

On GitHub, open **Settings > Secrets and variables > Actions > Variables** and add:

| Name | Value |
| --- | --- |
| `VITE_SUPABASE_URL` | `https://YOUR-PROJECT.supabase.co` |
| `VITE_SUPABASE_KEY` | the publishable key (or the older anon key) |
| `VITE_GEOAPIFY_KEY` | optional, for place suggestions |

These values end up in the public web page. That is how they are meant to be used: the access rules protect the data. **Never** put the secret or service_role key here.

Then open **Settings > Pages** and choose **GitHub Actions** as the source. Every change to `main` now tests and publishes the app. To publish again after changing a variable, open **Actions > Test and publish > Run workflow**.

## 5. Reminders, link previews and flight search

Reminders, previews of links and the flight search each need a small function on the server. GitHub uploads them for you, nothing has to be installed. Sign-in, sync and sharing work without this step.

1. Give GitHub permission to upload:
   - In Supabase, open [**Account > Access Tokens**](https://supabase.com/dashboard/account/tokens) and create a token. Limit it to **this one project** and to the single permission **Edge Functions: Read and write**. A token without these limits could change every project in the account.
   - Copy the token. It is shown only once.
   - On GitHub, open **Settings > Secrets and variables > Actions > Secrets** (not Variables), choose **New repository secret**, name it `SUPABASE_ACCESS_TOKEN` and paste the token.
   - Open **Actions > Test and publish > Run workflow**. When the job **functions** is green, `cal-reminders`, `cal-preview` and `cal-flight` appear in Supabase under **Edge Functions**. Later changes are uploaded by themselves.

   The token stops working on the day it expires. The app goes on as before; only new versions of the functions are no longer uploaded until you store a new token.
2. Open [`02_reminders.sql`](../supabase/migrations/02_reminders.sql), copy it into the SQL Editor, put your project address into the last line and run it. There is no secret to copy: the database made its own in step 1.
3. Wait a minute, then turn notifications on in the app under **Einstellungen**, once per device.

Supabase pauses free projects that are hardly used for a week. Once `cal-reminders` is uploaded, the job **Keep Supabase awake** under **Actions** prevents that by asking the database every four hours. If it ever turns red, open the Supabase dashboard and see whether the project is paused. GitHub may switch the schedule off if nothing changes in the repository for 60 days. The job renews itself to avoid that; if it was switched off anyway, open it under **Actions** and choose **Enable workflow**.

## 6. Flight search (optional)

Flights can always be entered by hand. To find them by number or route:

1. Create an account at [RapidAPI](https://rapidapi.com/aedbx-aedbx/api/aerodatabox) and subscribe to the **Basic** plan of AeroDataBox. It is free, for private use only, and has 400 units a month. A search by number costs 2 to 4 of them, a search by route at least 4.
2. Copy the key shown there and store it in Supabase under **Edge Functions > Secrets** with the name `RAPIDAPI_KEY`. **Never** put it into GitHub or the app: the web page is public.

Flights are found up to a year ahead, as far as the airline has published them. The terminal is often missing until shortly before. The credit "AeroDataBox" in the app has to stay with the free plan.

## 7. Install the app

- **iPhone:** open the address in Safari, tap Share, then **Add to Home Screen**. Notifications only work from there.
- **Mac:** in Safari choose **File > Add to Dock**; in Chrome or Edge use the install icon in the address bar.
- **Windows:** in Edge or Chrome use the install icon in the address bar.
