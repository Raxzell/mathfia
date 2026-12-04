# Deploying Mathfia

This guide puts Mathfia online on **Render** (free plan) from a GitHub repository. Time needed: about 20 minutes.

## Why not Vercel

Mathfia keeps every room in the memory of one running Node process, and serves pages, API and WebSocket from one address.

- Vercel supports WebSockets only in public beta on Fluid Compute. A connection is pinned to one instance and closes when the function reaches its maximum duration. A reconnect can land on a different instance.
- Rooms, seats and the reconnect window would have to move to an external store such as Redis. That is a redesign, not a deploy.

Render runs the repository as a normal long-lived Node server, which is what the code expects. Sources: Vercel and Render documentation, checked during preparation. Plans and limits change, so recheck before relying on them.

| Host | Fit | Note |
|---|---|---|
| Render (free web service) | Good for a first public test | Sleeps after 15 minutes without traffic. First visit after sleep takes about a minute. 750 free hours per month. |
| Fly.io, Railway, Koyeb | Also possible | Any host that runs a long-lived Node process works. Not tested here. Check current pricing. |
| Vercel, Netlify, GitHub Pages | Not suitable for the server | Static hosts cannot run Socket.IO. Solo mode would work, online mode would not. |

## 1. Prepare GitHub

1. Make sure no secret is committed. `server/.env` and `server/data/` are ignored by git. The Discord webhook belongs only in `server/.env` (local) and in the Render dashboard.
2. If an old webhook ever appeared in a chat, screenshot or commit, delete it in Discord (channel settings, Integrations, Webhooks) and create a new one.
3. Push your branch and open a pull request into `main`. The CI workflow runs the engine tests, server tests and the dependency audit. Wait for the `unit` check to turn green.
4. Merge the pull request. Never push straight to `main`.
5. Recommended repository settings (Settings, Branches): protect `main`, require a pull request, require the `unit` status check.
6. Choose a license and add a `LICENSE` file. Without one, others have no right to reuse the code. MIT is a common choice. This is your decision.

## 2. Check the webhook locally

```
cd server
copy .env.example .env      (then edit .env and paste the new webhook after FEEDBACK_WEBHOOK_URL=)
npm install
npm run test-webhook
```

Expected: one sample feedback card appears in your Discord channel, and the script prints a success line. It never prints the webhook address.

## 3. Create the service on Render

Option A, Blueprint (recommended, uses `render.yaml`):

1. Sign in at render.com with GitHub.
2. New, then Blueprint, then pick the `mathfia` repository and the `main` branch.
3. Render reads `render.yaml`. When it asks for `FEEDBACK_WEBHOOK_URL`, paste the webhook. Leave `TRUST_PROXY` at `0`.
4. Apply. The first build takes a few minutes.

Option B, manual:

1. New, then Web Service, pick the repository.
2. Runtime `Node`, region `Singapore`, plan `Free`.
3. Build command: `cd server && npm ci --omit=dev`
4. Start command: `cd server && node index.js`
5. Health check path: `/healthz`
6. Environment: `FEEDBACK_WEBHOOK_URL` (the webhook), `TRUST_PROXY` = `0`.
7. Create Web Service.

The Node version comes from `.node-version` (22). `PORT` is set by Render. The server binds to `0.0.0.0` by itself when it sees the `RENDER` variable.

With the Blueprint, `autoDeployTrigger: checksPass` makes Render deploy only after GitHub checks pass on `main`.

## 4. Set TRUST_PROXY (one time)

The rate limits count players by IP. Behind Render's proxy, the server must know how many proxy hops to trust, otherwise all players share one IP and one set of limits.

1. Open the site once. Open Logs in the Render dashboard.
2. Find the warning line that contains the number of addresses (`N alamat`) seen in `X-Forwarded-For`.
3. In Environment, set `TRUST_PROXY` to `N`. Render redeploys.
4. Check the start log again: it prints how many proxies it trusts.

If you skip this, the game still works. Limits are only coarser (everyone shares one budget, so a busy site may block people early).

## 5. Verify

| Check | How | Expected |
|---|---|---|
| Health | Open `https://YOUR-APP.onrender.com/healthz` | `ok` |
| Page | Open the root address | Menu loads, no console errors |
| Dev page hidden | Open `/dev` | 404 |
| Solo | Start a game | Works |
| Online | Create a room on a phone, join with a second device | Both see each other, game starts |
| Reconnect | Refresh one player during a game | Player returns to the seat |
| Feedback | Send one from the menu | A card appears in Discord |
| Headers | Browser dev tools, Network, root request | `Content-Security-Policy` and `X-Frame-Options` present |

## 6. Updating

Merge a pull request into `main`. Render builds and deploys. Active games end when the server restarts, because rooms live in memory. Deploy when nobody is playing.

## Limits to know

- Free service sleeps when idle. The first visitor waits about a minute. A paid instance (or an external pinger, within the host's rules) avoids this.
- One instance only. Rooms live in memory, so do not scale to several instances.
- Files written at runtime (`server/data/feedback.jsonl`) are lost on restart. Keep the webhook set.
- Free plans and prices change. Recheck the host's page before launch.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Page loads, online never connects | Page opened from a different address than the server | Open the Render address, not a copy of the files |
| Feedback shows "could not reach the server" | Old server, or a proxy that rewrites `Host` | Redeploy, check Logs |
| Feedback shows "blocked" (403) | `Origin` differs from `Host` | Use the same address everywhere, no extra proxy that rewrites `Host` |
| "Too many requests" for everyone | `TRUST_PROXY` is 0 on a proxied host | Step 4 |
| Build fails on Node version | Node outside 22 to 24 | Keep `.node-version` at 22 |
