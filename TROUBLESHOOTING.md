# Troubleshooting LensSync

Start by identifying whether the failure happens before the code appears, while joining, or after pairing. Never post a live pairing link, QR image, WebSocket payload, SDP, ICE addresses or TURN credentials in an issue.

| Symptom | What to check |
| --- | --- |
| Render shows a loading page | Wait about a minute for an idle Free service to wake. The combined app cannot display its own retry UI until the HTML is available. |
| Studio stays on Starting or retries | Open the backend origin with `/api/health`. Expect JSON with `status` equal to `ok`. HTML usually means an incorrect Vercel API URL or a cold service. Check Render deployment status and quotas. Retry manually after the bounded attempts stop. |
| CORS failure or HTTP 403 on `/ws` | Compare the browser's exact scheme, hostname and port to `LENSSYNC_FRONTEND_URL`. Include no path. Check the stable production domain instead of a preview alias. Use one origin. A request without the Origin header is deliberately rejected. |
| Health succeeds but no QR | The socket must upgrade at `wss://your-service.onrender.com/ws`. Check the Network panel for 101 and remove URL queries. Ensure the server supports WebSockets and Vercel has been rebuilt since URL changes. |
| QR points at localhost | Open the HTTPS production or [tunnel address](CLOUDFLARE_TUNNEL_GUIDE.md) on the computer before scanning. The phone cannot reach the computer via localhost. |
| Expired or already used | Generate a new code in the studio. Keep the full fragment when copying. The phone removes it after loading. Reloading that page, opening a bare `/camera` URL or reusing a redeemed ticket requires a fresh code. |
| Permission denied or no camera | Use HTTPS and open the link in the phone's full browser. Grant camera permission for that origin. Close competing camera apps. Leave the microphone off if the browser cannot access it. |
| No video after pairing | Wait for automatic ICE restart attempts. Try both devices on the same private Wi-Fi with client isolation off. VPNs, carrier NAT and managed networks can block direct paths. Check the configured STUN URL. |
| TURN guidance | STUN discovers addresses and cannot relay video. If you have an authenticated TURN service with a verified free allowance, add its URL and credentials in both devices' settings before the next session. Check expiration and permitted transports. No relay is bundled. Without a reachable direct or relay path there is no video. |
| Video continued but signaling was lost | An established stream can survive server sleep. A network change may then require fresh signaling. After a restart or expired resume window, stop both sides and pair again. Keep the phone active. |
| No sound | Enable microphone sharing before starting the phone. Studio playback starts muted to avoid feedback. Unmute monitoring with headphones. The record button captures the incoming stream even when local monitoring is muted. |
| Recording is missing | Stop the recording before closing. Check the same browser profile and origin under Library, then check Downloads. Storage can be blocked or evicted. Use shorter clips, download them, and free local space. WebM or MP4 support varies with the browser. |
| No camera in a meeting app's device picker | Use [LensSync Desktop](docs/DESKTOP_SETUP.md) and start its Windows output. In browser-only mode, share the preview tab or window. See [device checks](docs/TROUBLESHOOTING.md). |
| 404 after refreshing a route | Set the Vercel root to `frontend` and check the rewrite. On Render, use the repository-root Dockerfile for a website. The backend-only service exposes `/api/health` and `/ws`. |
| Service will not start | Read the first Render startup error. Ensure Java 21, the correct Docker context, one trusted HTTPS origin and a duration such as `5m`. Keep Render's assigned PORT. Check for exhausted free hours, bandwidth, build minutes or memory. |

## Reproduce safely

Run `npm test` inside `frontend` and `mvn -f backend/pom.xml test` from the repository root. For the two-browser test and deployment checks see [the README](README.md#verification). Browser tests use fake camera input. Successful local tests cannot certify a particular cellular network, relay, device or third-party account.

For a Render outage, inspect the dashboard before restarting. Restarting clears all sessions. Wait for billing limits to reset or use a local build. Never add periodic requests to force a free service to stay awake.
