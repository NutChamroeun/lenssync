# Render Free deployment

Choose **one** of the two sections. Both build Java 21 with Maven, run tests, and launch a non-root Java 21 runtime. The application uses `PORT` from Render, which overrides the container default of 10000. Leave the provider port setting alone. Render terminates public TLS, forwarding HTTP and WebSocket upgrades on the same port. The Java server needs no certificate files.

## Split service

1. Obtain the production Vercel origin using [the frontend guide](VERCEL_DEPLOYMENT.md). For example, it may look like `https://your-studio.vercel.app`.
2. In Render, start a new Blueprint connected to the GitHub repository, select `main`, and use [render.yaml](render.yaml). Review one Free Docker web service with `backend` as its root. The build context is `.` and the Dockerfile is `./Dockerfile`, both relative to `backend`. Use only the Free instance.
3. Supply the prompted `LENSSYNC_FRONTEND_URL` exactly, including HTTPS. This value is unsynced so that each personal deployment can choose its own origin. After creation, change this value in the service environment, then redeploy. The production profile fails closed when the origin is invalid.
4. Wait for the deploy to finish. Visit `https://YOUR-ASSIGNED-HOST/api/health` and expect `{"status":"ok"}`. The root URL may return 404 because the split image contains only signaling. Copy the assigned origin into Vercel as [described here](VERCEL_DEPLOYMENT.md#3-configure-the-production-build).
5. Test the studio from the exact allowed origin. WebSocket upgrades must use `wss://YOUR-ASSIGNED-HOST/ws`. There is no API key or database connection to provision.

To configure this service manually, choose Web Service, Docker runtime, Free plan, root directory `backend`, Dockerfile `./Dockerfile`, build context `.`, health path `/api/health`, automatic deploy on commit, and the environment settings in the blueprint. Do not add a second service if a Blueprint already manages this one.

## Single service

Choose [render.single.yaml](render.single.yaml) as the Blueprint path instead of the default file. If your dashboard cannot select a custom Blueprint path, use a single Docker Web Service with no root directory override, context `.`, root [Dockerfile](Dockerfile), branch `main`, Free plan, `SPRING_PROFILES_ACTIVE=prod`, and health path `/api/health`.

The Node build compiles the frontend without public URL overrides. Maven packages the compiled files into Spring Boot's static resources. The final container serves the studio at `/`, the phone at `/camera`, and the library at `/library`, along with `/api/health` and `/ws`. No Vercel project or separate static host is needed.

Render sets [RENDER_EXTERNAL_URL](https://render.com/docs/environment-variables) to the service URL. The production profile uses it automatically for the single origin. If using another hostname, set `LENSSYNC_FRONTEND_URL` explicitly and always open the studio through that hostname. Remove any inherited split-service frontend origin. Use the assigned HTTPS URL and verify the two deep links after a hard reload.

## Runtime and costs

- The [settings table](FREE_HOSTING_GUIDE.md#configuration-reference) lists every application variable. Pairing links default to five minutes. Deployed origins require HTTPS. Any browser origin outside the allowlist, even one claiming to be the backend's own origin, is denied WebSocket access.
- One in-memory process coordinates both devices. Keep one instance. Deploys, restarts and sleep lose pending sessions. A rolling deployment may temporarily place peers on different instances. Wait for it to finish and create a new code.
- Each image caps heap at 224 MiB, direct buffers at 48 MiB and code cache at 48 MiB. It uses Serial GC, 512 KiB thread stacks, at most 24 Tomcat request threads and two JVM-visible processors. These are tuning choices, not a total-memory guarantee. Watch actual memory and logs.
- Render can spin down on inactivity. Health checks are for deployment readiness. Do not schedule browser pings, cron jobs or an external uptime monitor to avoid sleep. Consult [the current free-instance rules](https://render.com/docs/free) and [cost guidance](FREE_HOSTING_GUIDE.md#keep-the-cost-at-zero).
- Both Blueprints enable deploys on GitHub commits. A split build watches its backend root. The combined build covers both application folders. Revert a bad release with a normal Git revert and let the integration build it.

## Local container verification

Run each example separately with a BuildKit-capable Docker installation. The builds need access to Maven Central, npm and base images. Install PyYAML and jsonschema for the optional deployment smoke test.

```sh
docker build -t lenssync-backend backend
docker run --rm -p 127.0.0.1:9000:10000 -e LENSSYNC_FRONTEND_URL=http://localhost:5173 lenssync-backend
# In a second terminal
python3 scripts/check-deployments.py --port 9000 --origin http://localhost:5173
```

```sh
docker build -t lenssync-studio .
docker run --rm -p 127.0.0.1:9100:10000 -e LENSSYNC_FRONTEND_URL=http://localhost:9100 lenssync-studio
# In a second terminal
python3 scripts/check-deployments.py --port 9100 --origin http://localhost:9100 --single
```

Use the hostname `localhost` in the browser for these examples. An HTTP loopback address works on the same computer. To use a separate phone, see [the tunnel guide](CLOUDFLARE_TUNNEL_GUIDE.md).
