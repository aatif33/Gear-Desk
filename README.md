# GearDesk | NIGAL Media Club

Reserve shared media equipment without conflicting time slots. The coordinator records actual pickup and return independently of the planned times.

![Member dashboard with return reminder](docs/member.png)
![Admin inventory and loan history](docs/desk.png)

Screenshots use fictional data and an in-memory test double.

## Run locally

Use Node 22.12+ and npm. Copy .env.example to .env. Set MONGODB_URI to your Atlas connection URI including the database name or use a running local MongoDB. Allow your IP in Atlas. Set ADMIN_PASSWORD to a private password of 8–128 characters. Keep .env out of Git.

~~~sh
npm ci
npm run build
npm start
~~~

Open http://127.0.0.1:3000/admin and add an item. For a seeded demo use npm run demo instead of npm start. Demo downloads MongoDB and ignores the Atlas URI. Rebuild after changing React.

## Walkthrough

1. Open http://127.0.0.1:3000 in a separate private window. Register a fictional member. The two windows need separate cookie sessions.
2. Pick Book time. Use the current minute for pickup and a return 20 minutes later. Try an overlapping reservation and verify rejection.
3. Refresh the admin page and confirm pickup. Check the loan log for borrower and actual checkout time.
4. Refresh the member page. Confirm a reminder appears. Confirm return in admin and verify availability and return timestamp. Remove an idle item and check that history remains.

## Design and testing

React and Vite serve the member and admin screens from src/main.jsx. Express in server/app.js checks permissions on every change. server/index.js connects to MongoDB. POST /api/auth creates an HTTP-only cookie session. POST /api/logout ends it. GET /api/gear returns role-specific fields. POST /api/gear adds an asset. PATCH /api/gear/:tag handles book, cancel, checkout, return and remove.

Members have unique normalized emails and salted scrypt password hashes. Each asset stores bookings, the active loan, version and last 100 completed loans. A conditional update matches the version read before validation so concurrent changes cannot silently overwrite each other. Back-to-back bookings are allowed. Uncollected reservations expire at the scheduled end. Overdue loans block new reservations. Removed IDs remain reserved to preserve history.

Run npm test for HTTP checks with a database double. Run npm run test:mongo for the same suite against a temporary MongoDB binary, which requires a working download. Tests cover roles, conflicting bookings, pickup, privacy, returns and removal.

## Limits

Local demo with one shared admin password. Sessions expire after 12 hours or server restart. No email verification or password recovery. The dashboard refreshes every 15 seconds. Reminders for checked-out member bookings appear within 30 minutes of return and when overdue while the member page is open. Browser notifications depend on permission and browser support. No SMS, email or background worker. Walk-in loans are name-only and do not send alerts.

## AI development experience

ChatGPT assisted with initial implementation, tests and documentation.

### Code0 in VS Code

Pending hands-on verification. Replace these prompts with actual activities before submission.

| Activity | Code0 assistance | Independent check | Observed outcome |
| --- | --- | --- | --- |
| Review checkout concurrency in server/app.js | Pending | Try two tabs | Pending |
| Review date handling in src/main.jsx | Pending | Try a past and a future time | Pending |
| Extend test/gear.test.js with a booking cancellation case | Pending | Run both test commands | Pending |
