# BloodLink

BloodLink connects blood donors with patients who need them.
Built with plain HTML, CSS and JavaScript in the browser, and Node.js, Express and MySQL on the server.
There is no framework or template engine.

## Start it

You need Node.js 20.6 or newer (LTS) and MySQL 8, with MySQL running.

- **Windows:** double-click `START.bat`.
- **Any computer:** open a terminal in this folder and run `npm install`, then `npm start`.

Then open http://localhost:3000

The database, tables and demo data are created automatically the first time. You do not need to import anything in Workbench.
If MySQL refuses the login, put your own MySQL password after `DB_PASSWORD=` in the `.env` file.

`npm run reset` deletes everything and brings the demo data back.

## Demo accounts

Every demo password is `demo1234`.

| Who | Phone number |
| --- | --- |
| Donor, ready to give (Sara, O-) | 03000000001 |
| Another donor who is ready (Hamza, O+) | 03000000002 |
| Donor who is resting (Zainab, AB+) | 03000000005 |
| New donor (Maryam, O+) | 03000000007 |
| Requester (Ali) | 03000000101 |
| Requester with a half-filled request (Kashif) | 03000000103 |
| Admin (only on your own computer) | 03000000000 |

All names, CNICs and phone numbers in the demo data are made up.

## A good demo, in 2 minutes

1. Log in as **Kashif** and post a request for 1 unit of O+ blood in Lahore.
2. The page shows matching donors with Call and WhatsApp buttons.
3. In a private window, log in as **Sara**. She has an alert, and can see Kashif's contact number too.
4. As Sara, press **I donated today** on the dashboard. She rests for 112 days and leaves the donor list.
5. As Kashif, press **Blood received**. The bag fills up and the request is complete.

The demo phone numbers are made up. Do not call or message them.

## How a request works

`open` -> the family counts each unit with "Blood received" -> `fulfilled` when every unit has arrived.
A request can also be `cancelled`, or `expired` when its date passes.
Donors record their own donations with "I donated today", which starts their rest time.

## How a page works

1. The browser opens an address such as `/requests`, and the server sends `pages/requests.html`.
2. That page loads `public/js/pages/requests.js`.
3. The JavaScript asks the server for data with `fetch('/api/requests')`.
4. The server reads MySQL and answers with JSON.
5. The JavaScript turns the JSON into HTML and shows it.

`public/js/layout.js` adds the menu, Home button and footer to every page, so they are written only once.

## Folders

| Folder | What is in it |
| --- | --- |
| `pages/` | One HTML file for each page |
| `public/css/` | All the styles |
| `public/js/pages/` | One JavaScript file for each page that needs its own |
| `public/js/` | JavaScript shared by pages: `layout.js`, `api.js`, `forms.js`, `components.js`, `live-list.js` |
| `server.js` | Starts the app and connects everything |
| `routes/` | `pages.js` sends HTML files, `api.js` lists every API address |
| `controllers/` | `data.js` reads data, the others change it |
| `middleware/` | Who is logged in, who may do what, and protection |
| `lib/` | Shared rules: blood matching, validation, passwords, and which details may leave the server |
| `config/` | Database connection, first-time setup and demo data |
| `database/` | The table definitions |

## Security

- Passwords are stored as bcrypt hashes.
- Every action is checked on the server: who is asking, and whether they may do it.
- A donor's number is shown only if they agreed, and only to someone with an open request that matches their blood.
- A family's contact number is shown only to logged-in donors whose blood matches. CNICs are never shown to other users.
- One person can have at most 3 open requests, so numbers cannot be collected with many fake ones.
- `lib/present.js` decides which details the server sends, so the browser never receives a private number it should not show.
- All input is validated on the server and escaped on the page. Queries use parameters.
- Protection against cross-site requests, session fixation and password guessing.

## Putting it online

Set these where the site is hosted. Never upload `.env`.

| Name | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `SESSION_SECRET` | A long random text |
| `ADMIN_PHONE`, `ADMIN_PASSWORD` | Your own admin login, used when the database is first created |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | From the hosted MySQL |
| `DB_SSL` | `true` if the database is reached over the internet |
| `DEMO_DATA` | `true` for a demo, `false` for real use |
| `TZ` | `Asia/Karachi` |
