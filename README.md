# LocalTransfer

Same Wi‑Fi pe devices ke beech P2P file share. No PIN — receive pe chime, transfer auto start.

## Local

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000).

Copy `.env.example` → `.env.local` and add Upstash keys (recommended).

## Deploy on Vercel

1. Free Redis: [upstash.com](https://upstash.com) → REST URL + TOKEN
2. Import this repo — **Root Directory** leave as `.` (not `apps/web`)
3. Env vars:

```env
UPSTASH_REDIS_REST_URL=https://xxxx.upstash.io
UPSTASH_REDIS_REST_TOKEN=...
```

4. Deploy. Same Wi‑Fi pe do devices se site kholo aur files bhejo.

> File bytes Redis/Vercel se nahi guzarti — sirf peer list + WebRTC SDP.
