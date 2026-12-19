# Game Queue

A mobile-first realtime ticket system for four games. Each player costs 5 coupons. Staff can call the next ticket and display QR codes for each game. Tickets are stored in data.json.

## Run locally

Requires Node.js 22 or later.

```sh
npm start
```

Customer page: http://localhost:3000  
Staff dashboard: http://localhost:3000/staff

## Mobile QR codes

In the staff dashboard, enter a server URL accessible from phones. On a local network, use the computer's LAN address, such as http://192.168.1.10:3000. QR URLs must be at most 78 bytes.

## Deployment

Deploy as a Node web service with build command `npm install` and start command `npm start`. GitHub Pages cannot run the Node server. The default filesystem on many hosting platforms is temporary, so use persistent storage for event data. The staff dashboard is currently directly accessible and intended for controlled trials.

## Queue behavior

Each game has its own ticket sequence. Calling next completes the current ticket and calls the next waiting ticket. Coupon totals are displayed without payment processing.

Run tests with `npm test`.

## Supabase branch

The server stores all queue state in Supabase Postgres when `DATABASE_URL` is set. It creates the `switchtojoy_app.queue_state` table on first startup. Local development without a connection string uses `data.json`. Render requires the database connection string and will stop at startup if it is missing.

In Supabase, open **Connect**, choose the **Session pooler** connection string, and fill in your database password. In Render, open the SwitchToJoy service, set the branch to `supabase` and add `DATABASE_URL` under **Environment**. Redeploy. Use the connection string shown by Supabase, including its SSL settings. Keep the value in Render's environment and out of GitHub.

The Supabase publishable API key is not required for this server connection. Existing local `data.json` records are not imported automatically. Export or migrate any records you need before switching the running service to this branch.

Use one Render instance for the queue service. The database revision check rejects conflicting writes from another instance. The server broadcasts changes to connected browsers after a successful save.
