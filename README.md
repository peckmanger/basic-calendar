# Basic Calendar

A simple calendar that installs on iPhone, Mac and Windows as a web app and keeps events in sync between devices.

- Year, month, week and day on a computer; year, month, 3 days, 2 days and day on a phone
- Drag to move or resize, copy and paste, undo
- Several calendars, a default one for new events, groups of calendars, sharing with another person (view or edit)
- Repeating events with a list of all of them, reminders as push notifications, attachments
- Quick add: "Zahnarzt Freitag 15 Uhr" or "Dentist Friday 3pm"
- German public holidays, nationwide or per state
- Flights with airports, terminals and local times; an outbound and a return flight make a trip
- Copies one person's appointments from the Sauger app into a calendar of their own
- On phones: a day opens out of its week, two or three days slide under the finger and rest on any day, pinch sideways to see three days or the month and up or down to change the height of the hours, hold an event to change its length or copy it, swipe its window up to edit and down to close or save
- Countdowns to chosen events, a quiet hint when two events overlap, sharing one event as text and calendar file
- Place suggestions, search, `.ics` import and export (several calendars at once, also the `.zip` from Google Calendar)
- Icons for events, drawn for this app (`scripts/icons.py`); flights and trips have one by themselves
- Two looks (Classic and Glass), light and dark, German and English
- Works offline; changes sync later
- Sign-in with email, password and an authenticator app. Nobody can register on their own.

## Setting it up

See [docs/SETUP.md](docs/SETUP.md). Until a Supabase project is connected, the app works on one device only, without accounts.

## Working on it

```
npm install
npm run dev
npm test
npm run build
```

| Folder | What is in it |
| --- | --- |
| `src/lib` | Storage on the device, sync, repeating events, quick add, holidays, `.ics` |
| `src/ui` | Screens |
| `supabase/migrations` | Tables, access rules, reminder schedule |
| `supabase/functions` | Reminders, link previews and flight search, and the date rules shared with the app |

Every change is saved on the device first and then sent to Supabase. If two devices change the same event, the later change wins. Access rules live in the database: every table needs a session that passed the second sign-in step.

Place suggestions come from the public [Photon](https://photon.komoot.io) server, which is meant for occasional use. With a free [Geoapify](https://www.geoapify.com) key in `VITE_GEOAPIFY_KEY` the app uses that instead. Map data © OpenStreetMap contributors.

The small map of a place is drawn by the app in its own colours. The data comes from [OpenFreeMap](https://openfreemap.org), which is free and needs no key, as long as the credit on the map stays. `VITE_MAP_URL` sets another source. Offline there is no map.

The list of airports in `src/lib/airports.txt` comes from [OurAirports](https://ourairports.com/data/) (public domain), with time zones from [mwgg/Airports](https://github.com/mwgg/Airports) (MIT). `node scripts/airports.mjs` makes it anew. Flights are looked up at [AeroDataBox](https://aerodatabox.com) by the function `cal-flight`, which keeps the key.

The link to the Sauger app goes one way. The calendar app reads that app's public settings file and its fixed plans, at most every two weeks by itself and whenever someone taps Refresh. The Sauger app has no sign-in, so it holds no key or address of this calendar, and what it returns is treated as plain text. The address and the name are entered under Settings and stored with the account, not in this repository.
