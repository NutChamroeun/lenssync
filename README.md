# LensSync

See [the portable web release](PROGRESS.md) for Windows browser launchers, multi-camera recording, diagnostics and the combined JAR build.

**Your phone. Your webcam. Anywhere.**

![LensSync visual identity](branding/preview.png)

**Windows 11 x64** — Download the unsigned preview from a [successful Windows build](https://github.com/NutChamroeun/lenssync/actions/workflows/windows.yml). Extract the artifact, follow [Windows installation](docs/WINDOWS_INSTALLATION.md), then choose **Show phone QR code** in LensSync Desktop. Scan with your phone’s built-in Camera app, open the link and tap **Start camera**. This temporary mode needs internet but no hosting account.

**Hosted website** — Open the same HTTPS site on both devices. On your phone tap **Scan QR Code**, frame your computer’s code and tap **Start camera**. Take snapshots, record clips and download them locally. For a system camera in meeting apps, use LensSync Desktop.

## Desktop and mobile

- [Phone and PWA setup](docs/MOBILE_SETUP.md) · [Scanner and approved manual pairing](docs/QR_SCANNER_GUIDE.md)
- [Windows installation](docs/WINDOWS_INSTALLATION.md) · [Desktop setup](docs/DESKTOP_SETUP.md)
- [Virtual camera](docs/VIRTUAL_CAMERA_GUIDE.md) · [Virtual microphone](docs/VIRTUAL_MICROPHONE_GUIDE.md)
- [Google Meet](docs/GOOGLE_MEET_SETUP.md) · [Zoom](docs/ZOOM_SETUP.md)
- [Build from source](docs/BUILD_FROM_SOURCE.md) · [Signing and costs](docs/DRIVER_SIGNING.md) · [Test scope](docs/TESTING.md) · [Device troubleshooting](docs/TROUBLESHOOTING.md)

Windows 11 x64 builds are **unsigned development builds**. The virtual camera uses Media Foundation at 720p with 30 and 60 FPS modes. Microphone output requires an independently installed signed virtual cable. Use its recording endpoint or rename it in Windows. Meeting apps and physical handsets still require device testing. Browser-only mode requires neither native installation nor OBS.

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

To test a running combined container, use `LENSSYNC_PRODUCTION=1 LENSSYNC_TEST_URL=http://localhost:9100 npm run test:e2e` from `frontend`. The suite decodes the displayed QR, tests two browser contexts with simulated camera and microphone input, checks replay rejection, media downloads, reconnection, ICE restart, relay guidance and cold-start recovery.

From the repository root, run the deployment checks in a Python 3.10+ virtual environment with network access to the official schemas.

```sh
python3 -m pip install PyYAML jsonschema
python3 scripts/check-deployments.py
```

For container builds and HTTP and WebSocket probes, follow [local container verification](RENDER_DEPLOYMENT.md#local-container-verification). [Troubleshooting](TROUBLESHOOTING.md) covers common connection and hosting failures. [Branding](BRANDING.md) contains the naming conventions, SVG assets and optional source migration utility.

### Windows Desktop 1.6

The desktop studio brings the Windows outputs, connected-phone camera settings, and status into a dedicated control panel beside the live preview. The phone requests 60 FPS by default; choose 720p/60 FPS for a good balance of smooth movement and bandwidth, or 30 FPS when the connection is limited.

The virtual camera advertises 1280 × 720 at both 30 and 60 FPS (RGB32 and NV12). The desktop bridge accepts up to 60 unique incoming frames per second and drops excess frames instead of queuing them. Its **Frames sent to PC** counter measures acknowledged frames, not the frame rate negotiated by Google Meet. Actual capture and delivery rates depend on the phone, browser, connection, CPU and meeting app. A client may request 30 FPS even when LensSync supports 60 FPS. No third-party camera software is required; microphone routing through a virtual audio cable is optional.

For normal pairing, choose **Show phone QR code** in the desktop launcher. Advanced website settings require a compatible LensSync signaling backend, not just a static hosted webpage.
