# Ocanite

An illustrated planner for students, with three free tools.

| Page | Account needed | What it does |
| --- | --- | --- |
| Today | Yes, for planner data | Google Calendar timeline, free time, weekly goal, upcoming assignments |
| Applications | Yes | Add, edit, and delete job applications |
| Assignments | Yes, plus Google | Reads your "Assignments" calendar |
| Financial | Yes | Debt chart, Checking and Savings balances, transactions, recurring bills, income |
| HEIC to PNG | No | Up to 10 per batch, single or zip download |
| Resize images | No | Up to 10 per batch, aspect lock on by default |
| Link to QR | No | Preview and PNG download |

The three tools run entirely in the browser. Images and links are never uploaded.

## Run it

You need [Node.js](https://nodejs.org) 22.13 or newer (it provides the built-in SQLite database).

```bash
npm install
npm run dev
```

Open <http://localhost:3000>. Accounts, applications, goals, and all tools work right away.
Google Calendar needs the setup below.

For a production build:

```bash
npm run build
npm start
```

## Set up Google Calendar

1. Open the [Google Cloud console](https://console.cloud.google.com/) and create a project.
2. Under **APIs & Services > Library**, enable the **Google Calendar API**.
3. Open **Google Auth Platform** (also called the OAuth consent screen):
   - Choose the **External** audience and fill in the app name and contact email.
   - Under **Data access**, add the scope `https://www.googleapis.com/auth/calendar.readonly`.
   - Under **Audience**, add your own Google address as a **test user**.
4. Under **Clients**, create an OAuth client of type **Web application**.
   - Authorized redirect URI: `http://localhost:3000/api/google/callback`
5. Copy `.env.example` to `.env` and paste in the client ID and client secret.
6. Restart the server, log in to Ocanite, and choose **Connect Google Calendar**.

The redirect URI must match exactly. If you change `PORT` or `APP_URL`, update it in Google too,
and open the site at that same address.

**Testing mode expires access after 7 days.** While the Google app's publishing status is
"Testing", Google ends the connection weekly and Ocanite will ask you to reconnect. Publishing the
app removes that limit. For use by people outside your test list, Google also requires app
verification for calendar scopes.

## How the calendar features behave

**Today** shows events from the calendars ticked in Google Calendar, in your browser's time zone.
Declined events are hidden. Events marked "Free" are drawn with a dashed outline and don't count as
busy. Free time is only the gap *between* busy events. The Assignments calendar isn't drawn as time
blocks; items due today appear in the all-day row.

**Assignments** come from the calendar named `Assignments` (any capitalisation). If there isn't one,
you can pick another. Ocanite reads events from 90 days back to a year ahead and only has read access.

- **Due date:** the start time of a timed event, or the last day of an all-day event.
- **Time estimate:** worked out on your server from quantities in the description, such as pages,
  questions, problems, words to write, video length, or a stated duration. These are rough rules of
  thumb, not an AI model. Vague descriptions get no estimate, and you can type your own.
- **Completion:** checked automatically only for explicit statements such as `Done`,
  `Status: Submitted`, or "This assignment is complete". A past due date never checks the box.
- **Your changes** to checkboxes and estimates are saved and take priority on every later sync.

## How the Financial page behaves

Everything is typed in by hand; Ocanite doesn't connect to banks.

- **Balances:** enter what the account holds today. Transactions you add afterwards, dated that day
  or later, move it. Earlier-dated ones are treated as already included.
- **Income** is only transactions of type Income. Transfers between your own accounts, including
  credit card payments, are totalled separately.
- **Next due dates** roll forward automatically once a date passes.
- **Debts** are tracked on their own; transactions don't change them.

## Data and security

- Data is stored in `data/ocanite.db`. Back up the whole `data` folder.
- Passwords are hashed with scrypt. Sessions use HTTP-only cookies and last 30 days.
- Google tokens are encrypted with `APP_SECRET`, or with the key generated in `data/secret.key`.
  If that key is lost, users need to reconnect Google.
- Every planner query is limited to the signed-in user.
- There is no password reset or email verification yet.

## Putting it online

Run `npm run build && npm start` on a host with a persistent disk. Set `APP_URL` to your `https://`
address (this also marks cookies as secure), set `APP_SECRET` to a long random string, set `HOST`
as your provider requires, and add `APP_URL/api/google/callback` as a redirect URI in Google.
Put it behind HTTPS.

## Tests

```bash
npm test
```

Covers estimates, completion detection, free-time gaps, link and resize validation, accounts,
privacy between users, persistence across restarts, and calendar syncing against a stand-in for
Google.

## Layout

```
server/   Express API, SQLite, sessions, Google OAuth and Calendar
shared/   Logic used by both sides (estimates, schedule, validation)
src/      React pages, components, and styles
test/     Automated tests
```

HEIC decoding uses [heic-to](https://github.com/hoppergee/heic-to) (LGPL-3.0).
