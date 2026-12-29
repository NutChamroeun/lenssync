# LensSync

**[Windows 1.4 · Scan and go](docs/SCAN_AND_GO.md)** — Open LensSync Desktop, scan the PC code with your phone’s built-in Camera, then tap Start camera. No phone installation or website setup is needed. The temporary HTTPS link requires internet. [Offline mode](docs/DIRECT.md) works with the companion app.

**Your phone. Your webcam. Anywhere.**

![LensSync visual identity](branding/preview.png)

LensSync streams a phone camera and optional microphone to a browser. Open the studio on your computer, scan its single-use QR code with your own phone and tap **Start camera**. Record clips and take snapshots with the studio controls. The Library stores them on that browser and offers local downloads.

The [Windows preview](docs/DESKTOP_SETUP.md) adds a WebView2 host and an experimental x64 DirectShow output. Audio routing needs a separate virtual cable. See [mobile setup](docs/MOBILE_SETUP.md), [pairing](docs/QR_SCANNER_GUIDE.md), [build instructions](docs/BUILD_FROM_SOURCE.md) and [signing requirements](docs/DRIVER_SIGNING.md).

## Choose a setup

- **Two devices right now** — [Quick Tunnel](CLOUDFLARE_TUNNEL_GUIDE.md) provides a temporary HTTPS address for your local app.
- **Personal hosting** — start with the [$0 hosting guide](FREE_HOSTING_GUIDE.md). It covers billing safeguards, limits, connection security and the environment variables.
- **Split deployment** — [Vercel Hobby](VERCEL_DEPLOYMENT.md) serves the React app and [Render Free](RENDER_DEPLOYMENT.md) handles Spring Boot signaling.
- **Single service** — [Render Free with one Dockerfile](RENDER_DEPLOYMENT.md#single-service) serves the frontend and backend together.

Both deployments use provider HTTPS certificates. WebSocket signaling establishes a WebRTC connection. Direct media flows between devices. Optional authenticated TURN can relay encrypted media if a network blocks the direct path. No subscription, database server or cloud recording store is required.

## Local development

Use Node.js 22.12+ or 24, npm, a Java 21 JDK and Maven 3.9. From the repo root, run the following in two terminals.

```sh
mvn -f backend/pom.xml spring-boot:run
```

```sh
cd frontend
npm ci
npm run dev
```

Open [http://localhost:5173](http://localhost:5173) on the computer. The Vite proxy sends `/api` and `/ws` to Spring on port 9000. Leave both Vite URL overrides unset. To test on one computer, paste the copied pairing link into another browser window and allow camera access. For an actual phone use HTTPS with the Quick Tunnel or hosted setup.

## Verification

Run the following from the repository root. Playwright needs its Chromium browser installed. Leave both local development processes running for the browser tests.

```sh
mvn -f backend/pom.xml clean verify
cd frontend
npm test
npm run build
npx playwright install chromium --only-shell
npm run test:e2e
```

To test a running combined container, use `LENSSYNC_TEST_URL=http://localhost:9100 npm run test:e2e` from `frontend`. The suite decodes the displayed QR, tests two browser contexts with simulated camera and microphone input, checks replay rejection, media downloads, reconnection, ICE restart, relay guidance and cold-start recovery.

From the repository root, run the deployment checks in a Python 3.10+ virtual environment with network access to the official schemas.

```sh
python3 -m pip install PyYAML jsonschema
python3 scripts/check-deployments.py
```

For container builds and HTTP and WebSocket probes, follow [local container verification](RENDER_DEPLOYMENT.md#local-container-verification). [Troubleshooting](TROUBLESHOOTING.md) covers common connection and hosting failures. [Branding](BRANDING.md) contains the naming conventions, SVG assets and optional source migration utility.

## Windows and mobile preview guides

- [Installation and removal](docs/WINDOWS_INSTALLATION.md)
- [Virtual camera](docs/VIRTUAL_CAMERA_GUIDE.md) and [microphone routing](docs/VIRTUAL_MICROPHONE_GUIDE.md)
- [Google Meet](docs/GOOGLE_MEET_SETUP.md) and [Zoom](docs/ZOOM_SETUP.md)
- [Device troubleshooting](docs/TROUBLESHOOTING.md) and [verification results](docs/VERIFICATION.md)
