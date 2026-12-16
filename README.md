# LocalTransfer

Same-network P2P file sharing for web (and later mobile/desktop). No PIN — the receiver hears a chime and the transfer starts automatically.

## Stack

- `apps/web` — Next.js UI + **same-origin HTTP signaling** (Vercel-ready)
- `apps/signaling` — optional separate WebSocket server (later / advanced)
- `packages/core` — WebRTC transfer + signaling clients

Files move peer-to-peer over a WebRTC DataChannel. Signaling only exchanges peer lists and SDP. ICE uses **local candidates only**, so both devices must be on the same Wi‑Fi.

## Quick start (local)

```bash
pnpm install
pnpm dev:web
```

Open [http://localhost:3000](http://localhost:3000) in two browser profiles/tabs — they should see each other (in-memory signaling, no Redis needed locally).

```bash
pnpm dev
```

Also starts the optional WebSocket signaling server on port `4001` (only if you set `NEXT_PUBLIC_SIGNALING_URL=ws://...`).

### Phone on same Wi‑Fi

1. Run `pnpm dev:web` on your PC.
2. Open `http://<your-lan-ip>:3000` on the phone (same Wi‑Fi).
3. Send a file — chime + auto download.

## Deploy on Vercel (one project)

Signaling runs **inside** the Next.js app (`/api/signaling`). You only deploy `apps/web`.

### 1. Free Redis (Upstash) — required on Vercel

Serverless instances don’t share memory, so production needs Redis:

1. Sign up at [upstash.com](https://upstash.com) (free tier).
2. Create a Redis database → **REST API**.
3. Copy `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN`.

### 2. Import on Vercel

1. [vercel.com/new](https://vercel.com/new) → import `ShakirAliSWE/LocalTransfer`.
2. **Root Directory:** `apps/web`
3. Framework: Next.js (auto).
4. Install / build: use `apps/web/vercel.json` defaults, or:
   - Install: `cd ../.. && pnpm install`
   - Build: `pnpm build`
5. Environment variables:

```env
UPSTASH_REDIS_REST_URL=...
UPSTASH_REDIS_REST_TOKEN=...
```

Do **not** set `NEXT_PUBLIC_SIGNALING_URL` (leave empty so the app uses `/api/signaling`).

6. Deploy. Open the Vercel URL on two devices on the **same Wi‑Fi** and transfer.

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev:web` | Next.js only (recommended) |
| `pnpm dev` | Web + optional WS signaling |
| `pnpm build` | Production web build |

## Optional: separate WebSocket signaling later

Set:

```env
NEXT_PUBLIC_SIGNALING_URL=wss://your-signaling.example.com
```

and run `apps/signaling` on a VPS/Tunnel. Until then, same-origin HTTP signaling is enough.

## Future native apps

`packages/core` is framework-free. Later: Capacitor (APK) / Tauri (desktop) around the web UI.
