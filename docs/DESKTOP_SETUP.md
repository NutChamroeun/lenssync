# LensSync Desktop

1. [Install on Windows 11 x64](WINDOWS_INSTALLATION.md). Use a trusted deployment of this revision for the phone and signaling. See the [free hosting guide](../FREE_HOSTING_GUIDE.md) or [temporary tunnel](../CLOUDFLARE_TUNNEL_GUIDE.md).
2. On first launch enter the HTTPS website origin used by the phone. For split hosting enter the Render HTTPS origin in the second field. For one service, leave that field blank. Do not include paths, fragments or credentials. Spring must allow that exact website via `LENSSYNC_FRONTEND_URL`. Desktop uses the server's `/api/health` and `/ws`.
3. Choose a non-sensitive display name. It travels to the paired phone over WebRTC. Choose whether to start at Windows sign-in. Select **Open Camera Studio**. These preferences are saved locally. Subsequent launches request a QR automatically.
4. Follow [mobile setup](MOBILE_SETUP.md). Check the picture and audio meter. Select **Start virtual camera**. To send sound, follow [microphone setup](VIRTUAL_MICROPHONE_GUIDE.md). Choose the resulting devices inside the meeting app.
5. Stop an individual output with its button. **Disconnect** stops the whole session. Minimizing hides the window in the notification area. Double-click the tray icon to restore it. Use **Disconnect and quit** to exit. Closing the main window quits too.

## Studio controls

**Connected Devices** shows the active peer and a disconnect control. Camera controls from the computer require phone opt-in for each session. The mirror and rotation controls affect the preview, snapshots and virtual camera. Local clips use the received tracks as sent. Hiding the preview avoids painting it. Media processing continues for enabled outputs. The speaker button monitors the phone locally and is independent from virtual audio. Use headphones to avoid feedback.

**Recordings** opens the local capture library. Download important clips before clearing application data or changing website origins. Storage is in the per-origin WebView2 profile. No recording is sent to Spring. **Settings** opens in-memory TURN configuration and desktop server/startup preferences. A server change ends the connection. Re-pair after a tunnel URL change.

The studio reports measured video size and FPS, available battery data, and WebRTC network round-trip time (RTT). RTT excludes capture, encoding, decoding and display. If media is interrupted, the peers attempt ICE restart and resume using separate credentials. After a server restart or expired reconnect window, request a new code.
