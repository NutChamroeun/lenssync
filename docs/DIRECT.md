# Offline companion mode

In Windows 1.4 choose **Use offline phone app** to follow these instructions. For the default built-in Camera experience see [Scan and go](SCAN_AND_GO.md).

Use the Windows 11 x64 installer and the LensSync phone companion together. Earlier desktop builds ask for a web address. Version 1.3 opens the bundled studio automatically. The optional web project is separate and its QR codes cannot be used in the direct app.

## Connect

1. Join the same trusted Wi-Fi network. A PC connected to the same router by Ethernet also works. Avoid guest Wi-Fi and isolated clients. No internet connection is needed after installation.
2. Install the Windows preview with administrator approval and open LensSync Desktop. Keep WebView2 Evergreen installed. Allow LensSync on trusted private networks only if Windows asks. Select the computer’s Wi-Fi IPv4 address in the toolbar. Click **Refresh Wi-Fi** after changing networks.
3. Open the installed LensSync phone app and tap **Scan QR Code**. Grant camera permission and, on iPhone, Local Network access. Only scan your own computer. Select the lens, microphone and preferred quality. Tap **Start Camera**.
4. Keep the app visible. Use the phone controls to pause, mute, switch lenses or toggle a supported flashlight. Tap **Stop sharing** to disconnect. A fresh scan is required after disconnection. Camera settings are requests and actual frame rates and resolutions vary.
5. On the computer choose **Start virtual camera** and select **LensSync Virtual Camera** in a compatible 64-bit DirectShow application. The Windows output is 720p at up to 30 fps. Recording and snapshots stay on the computer. The optional **Route microphone** button needs a separate signed virtual cable. Select its playback endpoint here and its recording endpoint in the meeting app.

## Scan from the PC instead

In the LensSync 1.3 phone app choose **Show my QR code**. On the computer choose **Scan phone QR** and allow access to a physical webcam. Hold the phone screen facing the PC webcam. Check the computer address on your phone and tap **Start Camera**. If you have no PC webcam, scan the large PC code with the phone instead.

The phone's code contains a temporary secret and local address. The PC sends an authenticated response containing its local address and certificate fingerprint over UDP 47330. The phone checks the response and waits for consent before connecting. The code expires after two minutes. If a response fails to arrive, use the opposite scan direction.

## Windows controls

- **Settings** saves zoom, framing, brightness, contrast, rotation, virtual output frame limit and the PC scanning camera. Click **Find PC cameras for scanning** to list webcams. Choose a physical camera rather than LensSync Virtual Camera for scanning.
- **Fit** preserves the whole image. **Fill** crops the edges to remove bars. The output limit is 15 or 30 fps. Effects apply to the preview and virtual-camera feed. Recordings use the original stream.
- **Start virtual camera** enables the Windows feed. In Zoom Workplace use Settings → Video. In Google Meet use Settings → Video → Camera. In OBS Studio add a Video Capture Device. Choose **LensSync Virtual Camera**. Restart the consuming app after installing if necessary. App and organization policies can restrict camera enumeration.
- **Hide preview** and minimizing to the system tray keep sharing active. Use **Disconnect** or **Stop sharing** to end the session. Local recordings are available under **Library**. Export any recordings from an older web installation separately before retiring it.
- Audio is optional. Use the PC microphone for the simplest setup. To send the phone microphone to another application, enable **Share microphone** on the phone before starting, then follow [audio routing](VIRTUAL_MICROPHONE_GUIDE.md).

## Installation limits

The Windows installer is unsigned. Keep Windows security features enabled. The Android test APK uses the generated debug signing identity. It is for testing outside Google Play. A later preview with a different certificate may require uninstalling the previous preview first. The iOS device build requires Apple signing before installation. An unsigned app archive cannot be installed by tapping it on an iPhone.

## Network and privacy

Only private IPv4 addresses in 10/8, 172.16/12 or 192.168/16 are accepted. The PC listens on its selected address at TCP 47329. The QR contains the address, a SHA-256 TLS certificate fingerprint and a single-use 256-bit ticket valid for five minutes. Never share a picture of it. The phone verifies the pinned certificate before sending the ticket. Encrypted WebRTC media uses local ICE candidates and dynamic ports. There is no external signaling, STUN or TURN service in this mode. The app cannot connect across isolated networks.

If a scan fails, check local network access, refresh the QR and check both addresses belong to the same network. Some VPNs and corporate firewall rules prevent direct connections. Leave security controls enabled. If the app still asks for a URL, close the older app in the tray and check the installed version.

## Building

Use Flutter 3.38.9, Python 3 and the relevant mobile platform SDKs. From the repository root run `python3 mobile/prepare.py`. It generates the native projects in out/phone from a stock Flutter template. Use a clean output directory. Run `flutter build apk --release` in out/phone for Android. Supply your own release signing configuration for distribution.

For a personal iPhone build, run the generator on a Mac with Flutter, Xcode and CocoaPods, then run `flutter build ios --no-codesign` in out/phone. Open ios/Runner.xcworkspace, select Runner → Signing & Capabilities and choose your Apple team and a unique bundle identifier. Connect the phone and use Xcode Run. TestFlight distribution requires a matching developer account, signing and App Store Connect setup.

For Windows install Node 22.12+ as well as the prerequisites in BUILD_FROM_SOURCE.md. Run the Windows build script. The production React bundle is shipped as local files under Studio. WebView2 resolves the internal hostname from this folder.

For integration tests run `dotnet build tools/DirectTest` then build the frontend. In frontend, with Playwright Chromium installed, set LENSSYNC_DIRECT_TEST=1 and run `npx playwright test direct.spec.js`. This uses the real TLS host on loopback, a simulated WebView2 bridge and browser peer, and fake camera and audio sources.
