# Setting up the calendar

You need the GitHub repository and one Supabase project. Everything the calendar creates in Supabase starts with `cal_`, so it does not touch other tables in the project. Accounts are the exception: they belong to the whole project, and so does the sign-up switch in step 2.

## 1. Create the tables

In Supabase, open **SQL Editor**, paste all of [`01_calendar.sql`](../supabase/migrations/01_calendar.sql) and run it once. Then do the same with [`03_links_and_time_zone.sql`](../supabase/migrations/03_links_and_time_zone.sql). `02` follows in step 5.

## 2. Sign-in settings

Under **Authentication**:

- Turn **off** new user sign-ups, so that strangers cannot register.
- Check that **TOTP (authenticator app)** is on for multi-factor sign-in.
- Under **URL Configuration**, set the site address to where the app runs, for example `https://peckmanger.github.io/basic-calendar/`, and add the same address to the redirect list. Password emails need this.

## 3. Add people

Under **Authentication > Users**, choose **Add user** and enter an email and a first password, or send an invitation. At the first sign-in the app asks each person to set up an authenticator app.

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

## 5. Reminders and link previews

1. Deploy the two functions, with the [Supabase CLI](https://supabase.com/docs/guides/cli):
   ```
   npx supabase login
   npx supabase functions deploy cal-reminders --project-ref YOUR-PROJECT --no-verify-jwt
   npx supabase functions deploy cal-preview --project-ref YOUR-PROJECT --no-verify-jwt
   ```
   `cal-reminders` checks its own secret, which the database made in step 1, so there is nothing to copy. `cal-preview` reads the title and picture of web pages for links on events, and only answers signed-in people.
2. Open [`02_reminders.sql`](../supabase/migrations/02_reminders.sql), put your project address into the last line, and run it in the SQL Editor.
3. Wait a minute, then turn notifications on in the app under **Einstellungen**, once per device.

## 6. Install the app

- **iPhone:** open the address in Safari, tap Share, then **Add to Home Screen**. Notifications only work from there.
- **Mac:** in Safari choose **File > Add to Dock**; in Chrome or Edge use the install icon in the address bar.
- **Windows:** in Edge or Chrome use the install icon in the address bar.
