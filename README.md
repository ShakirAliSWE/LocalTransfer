# LocalTransfer

Same Wi‑Fi pe devices ke beech P2P file share. No PIN — receive pe chime, transfer auto start.

## Stack

- `apps/web` — Next.js UI + `/api/signaling`
- `packages/core` — WebRTC + HTTP signaling client

## Local

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). Optional: copy `apps/web/.env.example` → `.env.local` and add Upstash keys (recommended so local matches production).

## Deploy on Vercel

1. Free Redis: [upstash.com](https://upstash.com) → create DB → copy **REST URL** + **REST TOKEN**
2. Vercel → Import this repo → **Root Directory:** `apps/web`
3. Env vars:

```env
UPSTASH_REDIS_REST_URL=https://xxxx.upstash.io
UPSTASH_REDIS_REST_TOKEN=...
```

4. Deploy. Same Wi‑Fi pe do devices se Vercel URL kholo aur files bhejo.

> File bytes Redis/Vercel se nahi guzarti — sirf peer list + WebRTC SDP.
