# Test LensSync on your phone with a Quick Tunnel

A phone's `localhost` points at the phone. To test a development build across two devices, run a local service and give it a temporary HTTPS address. Cloudflare handles TLS and forwards the static app, health request and WebSocket signaling to localhost. The tunnel is not a TURN relay. Media still uses WebRTC.

## Windows Desktop shortcut

After [installing LensSync Desktop](docs/WINDOWS_INSTALLATION.md), click **Show phone QR code**. No separate Java or cloudflared installation is needed. This opt-in option binds Spring to a random loopback port, starts a Quick Tunnel and allows only the bundled studio to create a room. The per-launch key travels to the local server over standard input and is used in the studio’s encrypted signaling handshake. The phone receives a separate single-use ticket. The phone server exposes only the pairing page, its static assets, health and signaling. It denies service worker registration and administrative routes.

Scan with the phone's built-in Camera app and tap **Start camera**. Select **Close temporary link** when finished. Quitting the desktop app also closes both helpers. This temporary link needs internet even on the same Wi-Fi. Use the instructions below if you are developing the browser app and need a full studio on a temporary origin.

## Start from the repository root

Install [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/), Bash, Node.js 22.12+ or 24, npm, a Java 21 JDK and Maven 3.9. On Windows use WSL or run the manual commands in separate terminals. Use a trusted computer, a trusted network and an unused port.

```sh
./scripts/quick-tunnel.sh
```

The launcher builds the React bundle and Java service, obtains one random HTTPS origin, and starts Spring on `127.0.0.1:9100` with that exact origin. It overrides the Vite URL settings for this build and exposes only the compiled frontend and backend. Set `PORT=9200` before the command to choose another unused port. Restart the script after edits.

1. Wait for the server startup message. Open the printed HTTPS address on the computer. If you see a temporary 502, allow startup to finish and refresh once.
2. Scan the studio QR with the phone. Confirm the phone opened the same random hostname. Open it in Safari or Chrome and tap **Start camera**. The microphone is optional.
3. Stop recording and download any captures you want to keep. Press Ctrl+C in the launcher terminal to stop the server and tunnel. Each new hostname has separate browser storage.

## Manual option

For local hot reload on a single computer, use the [Vite setup](README.md#local-development). For a phone, the following commands let you run each process separately. In terminal one, from the repository root, build and start the tunnel.

```sh
(cd frontend && npm ci && VITE_API_URL='' VITE_WS_URL='' npm run build)
mvn -f backend/pom.xml package
cloudflared tunnel --url http://127.0.0.1:9100
```

In terminal two, replace the example origin with the exact HTTPS origin printed by cloudflared. Run from the repository root.

```sh
export SPRING_PROFILES_ACTIVE=prod PORT=9100
export LENSSYNC_FRONTEND_URL=https://your-random-host.trycloudflare.com
java -Xmx224m -jar backend/target/lenssync-backend.jar \
  --server.address=127.0.0.1 --spring.web.resources.static-locations=file:./frontend/dist/
```

Keep both terminals open while testing. Stop both when finished. Never expose a development shell, database or the Vite source server.

## Privacy and limits

The URL is public, temporary and unauthenticated. Anyone who has it can open a new studio. A pairing link separately grants one chance to send video to its studio. Avoid posting it, QR screenshots or tunnel logs. Keep the phone unlocked, avoid switching apps, and end the session before closing the tab.

[Quick Tunnels](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/) need no domain or Cloudflare account. They offer no uptime guarantee, support at most 200 concurrent in-flight requests and do not support server-sent events. LensSync uses WebSockets. A pre-existing cloudflared configuration can prevent Quick Tunnel mode. Use a clean development profile. A blocked tunnel, strict NAT or corporate firewall can still prevent pairing or video.
