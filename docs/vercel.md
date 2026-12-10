# Deploy RoadPatch on Vercel

Use the repository root as the project root. Vercel builds the three service roots declared in [vercel.json](../vercel.json).

| Service | Runtime | Public paths |
| --- | --- | --- |
| `frontend` | Vite | `/`, browser asset routes and the remaining site paths |
| `gateway` | Express | `/api/*`, `/docs`, and `/openapi.json` |
| `backend` | FastAPI | Internal. Receives requests through the gateway binding. |

Vercel injects `ROADPATCH_BACKEND_URL` into the gateway at runtime. The site sends same-origin browser requests, and the gateway forwards them to the matching private deployment. Let Vercel supply the binding value. The separate `ROADPATCH_DEV_API_URL` variable only overrides the direct Vite development proxy when Vite runs outside Vercel.

## Verify locally

```bash
npx vercel@latest dev --local --listen 127.0.0.1:3010
```

Open [the workspace](http://127.0.0.1:3010/) and [API documentation](http://127.0.0.1:3010/docs). The service runner starts Vite, Express and Python together and injects the private URL. In another terminal, query the bound API.

```bash
curl --fail http://127.0.0.1:3010/api/capabilities
curl --fail http://127.0.0.1:3010/api/roads
```

## Hosted profiles

- **Built-in demo.** Deploy without a database for the four synthetic corridors, full 3D replay, optimisation and up to 100 paired seeds per experiment. CSV, JSON and report exports use the current browser session. Custom roads and cross-session run IDs require shared storage.
- **Saved workspace.** Add `ROADPATCH_DATABASE_URL` as a Vercel project environment variable using a PostgreSQL connection URL. FastAPI creates the RoadPatch table on startup. Use deployment protection for a workspace that stores shared or private road imports. Preview and production can point to separate databases.
- **Standalone.** The default Python/Docker mode uses SQLite and supports up to 1,000 paired seeds. The direct ASGI replay WebSocket is part of this mode. The Vercel site replays the same trace via HTTP through its gateway.

The hosted engine computes and completes each run within its request. The client supports both this response and the queued jobs from the standalone application.

## Publish

Import the Git repository in Vercel and leave the project root at the repository root. Or link and deploy from that directory after signing in to the intended Vercel team.

```bash
npx vercel@latest login
npx vercel@latest link
npx vercel@latest deploy
```

Use `npx vercel@latest deploy --prod` for the linked project's production deployment. Verify Mission Control, the API capability route, and a seeded replay against the resulting URL. [Vercel Services documentation](https://vercel.com/docs/services)
