# LocalTransfer

Same-network P2P file sharing for web (and later mobile/desktop). No PIN — the receiver hears a chime and the transfer starts automatically.

## Stack

- `apps/web` — Next.js + TypeScript + Tailwind UI
- `apps/signaling` — WebSocket peer discovery + SDP relay
- `packages/core` — shared signaling client + WebRTC transfer logic

Files move peer-to-peer over a WebRTC DataChannel. Signaling never sees file bytes. ICE uses **local candidates only**, so both devices must be on the same LAN.

## Quick start

```bash
pnpm install
pnpm dev
```

- Web: [http://localhost:3000](http://localhost:3000)
- Signaling: `ws://localhost:4001`

### Test on two devices (same Wi‑Fi)

1. On the machine running `pnpm dev`, note its LAN IP (e.g. `192.168.1.42`).
2. Point the web app at that host for signaling. Create `apps/web/.env.local`:

```env
NEXT_PUBLIC_SIGNALING_URL=ws://192.168.1.42:4001
```

3. Restart `pnpm dev`.
4. Open `http://192.168.1.42:3000` on both devices (phone + laptop).
5. Both should appear under **Nearby**. Send a file — the other device chimes and downloads automatically.

> Phone browsers need the computer’s LAN IP, not `localhost`.

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Signaling + Next.js together |
| `pnpm dev:web` | Web only |
| `pnpm dev:signaling` | Signaling only |
| `pnpm build` | Production web build |

## Deploy signaling on Render (free)

1. Push this repo to GitHub.
2. In [Render](https://dashboard.render.com) → **New** → **Web Service** → connect the repo.
3. Settings:
   - **Root Directory:** `apps/signaling`
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance type:** Free
4. Deploy. You’ll get a URL like `https://localtransfer-signaling.onrender.com`.
5. WebSocket URL for the app:

```env
NEXT_PUBLIC_SIGNALING_URL=wss://localtransfer-signaling.onrender.com
```

Put that in `apps/web/.env.local` (local) and in Vercel env (if you host the UI there).

> Free Render services **sleep after ~15 min** idle. First connect can take 30–60s to wake.

Optional: repo root has `render.yaml` — you can also use **Blueprint** deploy from the dashboard.

## Future native apps

`packages/core` is framework-free. Next steps when you want APK / desktop:

1. Enable static export in `apps/web` (`output: "export"`).
2. Wrap with **Capacitor** (Android/iOS) or **Tauri** (desktop).
3. Optionally replace WebSocket discovery with native mDNS later — keep the WebRTC transfer layer.
