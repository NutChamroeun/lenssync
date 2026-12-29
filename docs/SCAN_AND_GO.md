# LensSync 1.4 · Scan and go

## On Windows 11

1. Exit older copies of LensSync from the system tray. Close any applications using the old virtual camera.
2. Download the Windows ZIP, right-click it in File Explorer and choose **Extract All**. Run **LensSync-Setup.exe**. Administrator permission registers the 64-bit camera. This preview is unsigned. Keep Windows security features enabled. If installation is blocked, use a trusted signed build.
3. Launch **LensSync Desktop** from Start. Keep the PC and phone on the same trusted Wi-Fi with internet access. Wait for the QR code.

## On the phone

1. Use the regular Camera app on your iPhone or Android phone. Point it at the **computer screen** and tap the link. Use Safari or Chrome. No LensSync phone installation is required.
2. Check that you scanned your own computer. Leave the defaults or choose a lens and optional microphone. Tap **Start camera** and grant permission.
3. Keep the phone page open and unlocked. Use **Stop camera** to end sharing.

## In a video call

The Windows virtual output starts when the video begins playing. Choose **LensSync Virtual Camera** in your meeting app’s video settings. Windows may remember this selection next time. The camera uses 64-bit DirectShow. Check application support and restart the meeting app if the camera is missing. Microphone routing is separate. Use your PC microphone for the simplest setup.

Use **Stop virtual camera** to turn off the Windows output. The phone can still be connected to the local preview. To end the entire session click **Disconnect** or stop the phone. Minimizing to the tray keeps the session running.

## Troubleshooting

- **QR opens as text** — check that the default panel says to use your phone’s Camera. If necessary click **Use phone Camera instead**. Older versions show a native-app code.
- **Expired link or page reload** — select **New pairing code** and scan again. The link is for one phone and expires in five minutes if unused. It is removed from the address bar when opened.
- **No temporary link** — internet access and the Cloudflare Quick Tunnel service are needed. Restricted networks may block the connection. Retry or use [offline pairing with the companion app](DIRECT.md).
- **Camera denied** — grant camera access in the browser’s site settings. On some Android devices use the system QR reader or Google Lens to open the link in Chrome.
- **Preview but no webcam** — check that the Windows button says **Stop virtual camera**, which indicates the output is active. If it says **Start virtual camera**, click it. Restart the third-party app and select the camera again.

## Privacy and requirements

The installer bundles the local studio and Cloudflare's cloudflared helper. By default the Windows app opens a temporary trycloudflare.com HTTPS address for the phone page and WebSocket signaling. Cloudflare handles those requests, including signaling metadata. The helper forwards requests to a loopback server with a limited set of routes. The ticket is in the URL fragment and is transmitted to the pairing server in the encrypted WebSocket session. Keep the QR private. There is no hosted account, subscription or personally managed website to configure.

Media uses direct encrypted WebRTC. There is no relay fallback in this mode. A network with client isolation may prevent a connection. The phone page and signaling depend on a third-party quick tunnel intended for development with no uptime guarantee. The app closes it on disconnect, expired pairing, switching modes or normal exit.
