# Game Queue

A mobile-first realtime ticket system for three games. Each player costs 5 coupons. Staff can call the next ticket and display QR codes for each game. Tickets are stored in data.json.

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
