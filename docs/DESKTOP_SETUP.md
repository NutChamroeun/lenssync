# LensSync Desktop

Start with the [Windows 11 x64 installation guide](WINDOWS_INSTALLATION.md). Keep the pairing code and link private. Use a computer name you are comfortable sharing with the paired phone.

## Pair without setting up a server

1. Select **Show phone QR code**. This starts a local server and opens a temporary public HTTPS address through Cloudflare. The first connection can take a minute.
2. Open the phone’s built-in Camera app. Scan the screen and tap the link to open it in Safari or Chrome. Click the QR on the PC to enlarge it. If you cannot scan it, type the temporary address below the eight digits into your phone browser. Tap **Enter pairing code** and [confirm the matching digits](QR_SCANNER_GUIDE.md).
3. Choose the camera and optional microphone. Tap **Start camera** and grant permission. Check the live preview. For a meeting, click **Start virtual camera** and select **LensSync Virtual Camera** in [Meet](GOOGLE_MEET_SETUP.md) or [Zoom](ZOOM_SETUP.md). [Microphone output](VIRTUAL_MICROPHONE_GUIDE.md) requires a separate signed virtual audio cable.
4. Use **Close temporary link**, **Disconnect** or **Stop camera** to end the session. The desktop closes its helpers when the session ends or the unused invitation expires. Choose **Back to setup** to generate another temporary address. Minimizing to the tray keeps the current session running.

Cloudflare handles the phone page, TLS and WebSocket signaling, including pairing data and connection metadata. Treat the random address as public. Direct WebRTC sends encrypted media between your devices. An explicitly configured TURN server may relay media. This is a [personal testing option](../CLOUDFLARE_TUNNEL_GUIDE.md) with no uptime guarantee. The temporary origin changes and is unsuitable for installing a PWA. The desktop keeps recordings under a stable local WebView2 origin.

## Use an existing LensSync website

1. Expand **Use my own LensSync website**. Enter the exact HTTPS frontend origin. For split hosting enter the Render HTTPS origin in the second field. Leave it blank for one service. Omit paths, query strings, credentials and fragments. The Spring configuration must allow that site via `LENSSYNC_FRONTEND_URL`. See [free hosting](../FREE_HOSTING_GUIDE.md).
2. Choose whether to start at Windows sign-in. Click **Open Camera Studio**. Desktop saves these settings locally. Subsequent launches return to the saved website setup. A temporary link never opens automatically. To switch modes, choose **Settings → Server and startup settings**.
3. Open the same site on the phone and use **Scan QR Code**, or use your phone’s built-in camera. Follow [mobile setup](MOBILE_SETUP.md). Double-click the tray icon to restore a minimized studio. Use **Disconnect and quit** to exit.

## Studio controls

**Connected Devices** shows the active peer and a disconnect control. Camera controls from the computer require phone opt-in for each session. The mirror and rotation controls affect the preview, snapshots and virtual camera. Local clips use the received tracks as sent. Hiding the preview avoids painting it. Media processing continues for enabled outputs. The speaker button monitors the phone locally and is independent from virtual audio. Use headphones to avoid feedback.

**Recordings** opens the local capture library. Download important clips before clearing application data or changing website origins. Storage is in the per-origin WebView2 profile. No recording is sent to Spring. **Settings** opens in-memory TURN configuration and desktop server/startup preferences. A server change ends the connection. Re-pair after a tunnel URL change.

The studio reports measured video size and FPS, available battery data, and WebRTC network round-trip time (RTT). RTT excludes capture, encoding, decoding and display. If media is interrupted, the peers attempt ICE restart and resume using separate credentials. After a server restart or expired reconnect window, request a new code.
