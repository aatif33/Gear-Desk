# GearDesk

**Equipment booking and loan tracking for NIGAL Media Club**  
Aatif F · Kumaraguru College of Technology

When two crews need the same camera, the club needs to know both who reserved it and who actually has it. GearDesk records those events separately. Members reserve time slots, and the equipment coordinator confirms pickup and return.

![Member dashboard showing a battery due soon and two available items](docs/member.webp)

## How it works

| Member | Master admin |
| --- | --- |
| Register, sign in and search by name or asset ID | Add equipment and retire idle assets |
| Choose a pickup and return time | Confirm pickup during a reservation or record a walk-in loan |
| View and cancel personal reservations before pickup | Review reservations, borrowers and overdue loans |
| See return reminders and availability | Confirm returns and review the loan history |

**Available** describes the current moment. A future booking can still limit the requested time. An active reservation marks the item **Reserved** until pickup or expiry. A loan remains **Checked out** until the deadline, then becomes **Overdue** until the admin records its return.

[Member sign-in](docs/login.webp) · [Overdue equipment](docs/overdue.webp) · [Admin dashboard with fictional demo data](docs/admin-demo.png)

## Run locally

Use Node.js 22.12+ or 24, npm and MongoDB. From the repository root, run the following in PowerShell.

```powershell
npm ci
if (!(Test-Path .env)) { Copy-Item .env.example .env }
```

Open `.env` and set both values. Keep the file out of Git.

| Variable | Value |
| --- | --- |
| `MONGODB_URI` | Local URI such as `mongodb://127.0.0.1:27017/geardesk` or an Atlas URI containing the database name |
| `ADMIN_PASSWORD` | A private password of 8–128 characters chosen by the person running the app |

For Atlas, allow the machine’s IP and use a database account with read and write access. For local MongoDB, start the database service first.

```powershell
npm run build
npm start
```

Open the [admin desk](http://127.0.0.1:3000/admin) and [member portal](http://127.0.0.1:3000/). Rebuild after changing the React source.

**Optional seeded demo** — After building, use `npm run demo` instead of `npm start`. This downloads a MongoDB binary on first use, stores data in `.data` and seeds six sample items when empty. It ignores the configured database URI. If the download fails, use the Atlas or local setup above.

## Try a complete loan

1. Sign in as admin and add a camera with ID `CAM-101`.
2. Open the member portal in a private browser window so both sessions stay separate. Register a test member.
3. Choose **Book time**, select the current minute and set the return time 20 minutes ahead.
4. Refresh the admin view and choose **Confirm pickup**. Check that the loan log shows the actual pickup time.
5. Refresh the member view. A reminder should appear because the loan is due within 30 minutes.
6. Confirm the return as admin. Check the recorded return time and the camera’s availability.

## Architecture

React and Vite build the browser interface. Node.js and Express serve both the build and the JSON API on one origin. The server uses the MongoDB Node.js driver.

| File | Responsibility |
| --- | --- |
| `src/main.jsx` | Login, equipment cards, reservation forms, filters and reminder logic |
| `server/index.js` | Database connection, optional demo data and HTTP startup |
| `server/app.js` | Sessions, permissions, request validation and equipment updates |
| `test/gear.test.js` | HTTP workflow checks |
| `test/collection.js` | In-memory substitute for MongoDB collections in fast tests |

The `members` collection uses a unique email index and salted scrypt password hashes. The `gear` collection uses a unique asset tag. Each document holds reservations, an optional current loan, completed loans and a version number. Removing an idle item hides it from members while preserving its history and tag.

| Endpoint | Purpose |
| --- | --- |
| `POST /api/auth` | Register or sign in and issue an HTTP-only session cookie |
| `POST /api/logout` | End the session |
| `GET /api/gear` | Read inventory with borrower details restricted to admins |
| `POST /api/gear` | Create an asset as admin, returning 201 |
| `PATCH /api/gear/:tag` | Book, cancel, check out, return or remove an asset, returning 200 on success |

### Preventing conflicting reservations

A proposed slot overlaps an existing booking when `start < existing.due && due > existing.start`. A 10–11 am reservation therefore permits an 11 am pickup but blocks a 10:45 am pickup.

The server checks the submitted version after reading the asset. It also includes the asset ID and expected version in the MongoDB update filter. If two requests read version 4, only the first successful write advances it to 5. The second cannot match version 4 and receives HTTP 409. Refresh before choosing another slot.

## Testing

Run `npm test` for fast HTTP checks using the collection substitute. Run `npm run test:mongo` for an isolated MongoDB instance. The second command requires a MongoDB binary download and does not use the Atlas URI.

The baseline lifecycle test passed with the substitute. Separate HTTP checks against the same backend produced the following results. These checks do not establish live MongoDB concurrency behaviour.

| Scenario | Observed HTTP response |
| --- | --- |
| Member tries to remove an asset | 403 Forbidden |
| Pickup starts two minutes in the past | 400 Bad Request |
| Another member tries to cancel a booking | 403 Forbidden |
| Second booking starts exactly when the first ends | 200 OK for both bookings |
| Another member requests an overlapping slot | 409 Conflict |
| Request uses an outdated version | 409 Conflict |

## AI development experience

ChatGPT assisted with the initial implementation, verification and documentation. The following activities used the [Code0 VS Code extension](https://marketplace.visualstudio.com/items?itemName=frigga.code0). The verification column records checks made separately from Code0’s responses.

| Activity | How Code0 helped | Independent check and outcome |
| --- | --- | --- |
| Application walkthrough | Traced React requests through Express to MongoDB. | Compared the member and admin screens with the API handlers. A reservation records intent, while confirmed pickup creates the loan. |
| Date validation | Reviewed past dates and invalid return times. | Checked the server rule and submitted a pickup two minutes in the past. It returned 400. The server allows a 60-second tolerance for minute-level input. |
| Concurrency review | Raised a possible double-booking issue and traced the version checks. | Inspected the conditional update and tested a stale version. The 409 response supported keeping the existing write guard. |
| API test design | Proposed five permission and booking boundary cases. | Replayed the scenarios against the API. The proposed 201 expectation for a booking was corrected to 200 because booking updates an existing asset. |
| React maintainability | Suggested extracting filtering and API helpers from the main component. | Reviewed the filtering and request logic in `src/main.jsx`. Extraction remains a follow-up to avoid changing the tested workflow during submission. |

## Known limitations

- The dashboard polls every 15 seconds. A change may appear after a short delay.
- Member reminders require an open page. Browser notifications require permission. Walk-in loans have no linked member account. There is no background email or SMS delivery.
- The local demo uses a shared admin password and in-memory sessions. Sessions expire after 12 hours or a server restart. Registration has no email verification or password recovery.
- Each asset retains its latest 100 completed loans. The inventory loads in full, which suits a small club.
