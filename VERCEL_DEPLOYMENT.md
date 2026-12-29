# Deploy the React studio on Vercel Hobby

Use this guide for the split deployment. For a single URL hosted entirely by Render, skip Vercel and use the [root Dockerfile](RENDER_DEPLOYMENT.md#single-service).

## 1. Reserve the frontend origin

1. In a personal Vercel Hobby workspace, import [NutChamroeun/lenssync](https://github.com/NutChamroeun/lenssync) from GitHub. Use a personal non-commercial project. Review the [Hobby terms](https://vercel.com/docs/plans/hobby) and [fair-use rules](https://vercel.com/docs/limits/fair-use-guidelines).
2. Choose `frontend` as **Root Directory**, Vite as framework, and a supported Node.js version (22.12+ or 24). Use `main` for production. Vercel reads [frontend/vercel.json](frontend/vercel.json) from that folder. It runs `npm ci` then `npm run build` and serves `dist`.
3. Leave both URL variables blank for the first deployment if the API does not exist yet. Copy the stable production HTTPS origin from the project domains list. Do not use a per-commit preview address, a trailing path or a wildcard. Until step 3 below the studio will open but pairing cannot connect.
4. If the service already exists, skip directly to the URL configuration and ensure its origin matches this Vercel project.

## 2. Create the backend

Follow [the Render split instructions](RENDER_DEPLOYMENT.md#split-service). Set `LENSSYNC_FRONTEND_URL` to the production Vercel origin. Wait for the API health endpoint to return JSON. Copy the actual HTTPS service URL from Render.

## 3. Configure the production build

In the Vercel project environment settings, set these values for **Production**, replacing the example hostname with your own.

```dotenv
VITE_API_URL=https://your-service.onrender.com
VITE_WS_URL=wss://your-service.onrender.com/ws
```

The second variable is optional when the backend uses the standard `/ws` path. The first takes the backend origin without `/api`. Vite inlines both values into the public bundle. Keep passwords, tokens and TURN secrets out of all `VITE_*` variables. Redeploy after changing them.

## 4. Verify

- Open the production URL. The QR code should appear once Render has started. On a phone, use the full copied link including the fragment, or scan the code. A new tab on `/camera` without a ticket correctly asks for a new code.
- Refresh `/library`. The SPA rewrite must return the studio bundle. Check that `/icons/favicon.svg` is an image and `/manifest.webmanifest` returns JSON. Existing static files take precedence over the fallback.
- In the browser Network panel, the health request goes to Render and the socket upgrades to WSS at Render. Keep video and WebSockets off Vercel functions. If an origin error appears, see [troubleshooting](TROUBLESHOOTING.md).

The Git integration automatically redeploys production on eligible pushes to `main`. Preview deployments get distinct origins and cannot join production by default. A Hobby deployment can be blocked when the commit author is outside the permitted account or repository ownership rules. Verify the deployment status rather than assuming a successful Git push deployed the site.
