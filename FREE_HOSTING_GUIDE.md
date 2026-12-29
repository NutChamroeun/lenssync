# LensSync on a personal $0 budget

LensSync pairs one phone with one browser. The phone sends its camera and optional microphone to the browser over encrypted WebRTC. The studio can preview, record, take snapshots and download the results. It does not register an operating system camera or microphone. Use window or tab sharing with meeting software.

## Pick one deployment

| Choice | Where to start | What sleeps |
| --- | --- | --- |
| React on Vercel Hobby, Spring Boot on Render Free | [Vercel](VERCEL_DEPLOYMENT.md), then [Render](RENDER_DEPLOYMENT.md) with `render.yaml` | Only signaling. The studio can show retry progress during wake-up. |
| One Java 21 container on Render Free | [Render single service](RENDER_DEPLOYMENT.md#single-service) with `render.single.yaml` | All pages, including the studio. Render may show its own loading screen first. |
| Temporary access from your phone | [Cloudflare Quick Tunnel](CLOUDFLARE_TUNNEL_GUIDE.md) | Nothing hosted permanently. Your computer must stay on. |

The split layout is the default. **Deploy only one Render service.** The two blueprints are alternatives. Both build from GitHub `main` and request one Free web service. Neither creates a database, volume, queue, scheduled task, worker or paid resource. Use provider-assigned domains and certificates. DNS purchases, paid APIs and accounts with a TURN vendor are unnecessary.

## Keep the cost at zero

1. Use a personal GitHub repository and a Vercel Hobby team for personal, non-commercial use. Keep Render on its free workspace and **Free** instance. Review the creation summary and decline trials or paid add-ons.
2. Use a Render workspace **without a payment method** for a hard stop on billable overages. A free instance alone cannot cap bills on an account with paid usage enabled. Render can require verification. If it requires billing that cannot be hard-capped, stop and use the local option. Avoid unrelated workloads sharing the workspace.
3. Leave TURN unset. The built-in public STUN default is best effort. If both networks block direct connections, try the same Wi-Fi. An optional relay can charge for bandwidth. Do not enable it for a strict zero-cost setup unless you have independently verified a hard free limit.
4. Monitor bandwidth, build minutes and compute quotas. At a limit, wait for a reset or switch to the local option. No script sends synthetic traffic to keep a service awake. Normal internet, cellular data, local storage and electricity are outside hosting fees.

## Limits that affect real calls

- [Render Free](https://render.com/docs/free) currently grants 750 running instance hours per workspace per calendar month. Two always-running services can exhaust this. One service fits within even a 31-day month if no other service uses the allowance. Exhaustion suspends free services until the next month. Outbound transfer and build minutes have separate limits. With no payment method, exhausted quotas can suspend services or disable builds. With billing enabled, supplementary usage can cost money.
- Render can sleep after 15 minutes without incoming HTTP traffic or WebSocket messages. Direct video is invisible to Render. Wake-up often takes about a minute, sometimes longer. A healthy stream can continue after signaling disconnects. A service restart, deploy or lost session can require a new QR code if negotiation is needed. The filesystem is ephemeral. The service has limited CPU and memory, no high-availability guarantee and no cross-instance session replication.
- [Vercel Hobby](https://vercel.com/docs/plans/hobby) has personal-use and fair-use restrictions, finite build and deployment quotas, and limits on requests and traffic. Exceeding a quota can pause features, often for up to 30 days. Use Vercel only for static assets. Vercel functions do not carry the WebSocket or video.
- GitHub auto-deploys consume build resources. Both providers can change plan terms, eligibility and quotas. Verify the dashboard before provisioning. Avoid using both blueprints for the same project.
- The public URL is reachable by others. The service bounds memory and sessions, but has no accounts or abuse prevention for a large public launch. Origin checks protect browser access. A custom client can supply a forged Origin. Use only as a personal tool.

## Connection and privacy

Open the deployed studio on a computer, scan the displayed code using your own phone, check the origin, and select **Start camera**. The microphone is opt-in. Keep the phone awake and the tab visible. Use the speaker control to monitor audio. Muting playback and mirroring the preview do not change the original recording. Snapshots respect the mirror setting.

The studio requests a short-lived 256-bit random ticket. The ticket is in the link fragment, removed from the phone's address bar on load and sent in the first join message after consent. The server consumes it atomically. Anyone with the unused link can become the sender. Never publish the QR, share a copied link publicly or accept a camera request from an unknown studio. A fresh code replaces the previous one. Reconnecting uses separate per-role tokens held only in page memory.

Render exchanges session and connection metadata including SDP and ICE candidates. Media never passes through Spring Boot. Peers and STUN providers can learn network addresses. TURN, when selected by ICE, carries encrypted media via the configured relay. Browser IndexedDB stores captures under the specific origin and browser profile. Site-data clearing, private browsing, origin changes, automatic eviction or a full disk can remove them. Recordings accumulate in memory until stopped. Keep recordings short and download important captures before closing the page.

## Configuration reference

| Variable | Where | Value |
| --- | --- | --- |
| `VITE_API_URL` | Vite build | Backend origin such as `https://your-service.onrender.com`. Blank uses the page origin. The client requests `/api/health`. |
| `VITE_WS_URL` | Vite build | Optional full socket URL such as `wss://your-service.onrender.com/ws`. Blank derives `/ws` from the API origin. |
| `PORT` | Java runtime | Supplied by Render. Standalone JAR defaults to 9000. Containers default to 10000. |
| `SPRING_PROFILES_ACTIVE` | Java runtime | `prod` on hosted services, unset for local Vite development. |
| `LENSSYNC_FRONTEND_URL` | Java runtime | One exact HTTPS origin. For single-service Render, omit to use `RENDER_EXTERNAL_URL`. The local default is `http://localhost:5173`. |
| `LENSSYNC_SESSION_EXPIRATION` | Java runtime | Unused QR lifetime as a Spring duration from `1s` through `1h`. Default `5m`. |
| `LENSSYNC_STUN_URL` | Java runtime | One STUN URL. Default `stun:stun.l.google.com:19302`. Set to an empty string for host candidates only. |

Production rejects missing or unsuitable origins at startup. Only loopback HTTP is allowed for development. Non-local addresses use HTTPS and WSS. Client connection attempts back off for 1, 2, 4, 8, 12, 12 and 12 seconds, in addition to request timeouts. There is no continuous polling. A disconnected seat has at most 150 seconds to resume while the server survives. The registry allows up to 64 rooms, with unbound sockets and expired sessions swept every second.

### Optional TURN

In **Settings** on the studio and the phone, enter the relay URI, username and password before starting. Use the credentials issued for that device, preferably short-lived. For example, a provider may give you `turns:relay.example.org:5349?transport=tcp`. This is an illustrative address. The settings are in memory, disappear on reload and apply to the next connection. TURN is an ICE fallback. Never put static credentials in a Vite variable, GitHub or the QR. See [troubleshooting](TROUBLESHOOTING.md) for blocked networks.
