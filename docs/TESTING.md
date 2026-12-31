# Acceptance and test scope

Use the commands in [Build from source](BUILD_FROM_SOURCE.md). Results describe the particular test environment. Repeat on the intended devices before relying on a meeting.

| Check | Method and scope |
| --- | --- |
| React and Spring | Production Vite build, Node configuration tests and Java 21 Maven verification. Spring tests cover simultaneous joins, expiry, resume, replay, allowed origins, approval and limits. |
| Mobile browser | Playwright Chromium headless, phone viewport, simulated camera frames, microphone and denial. The test captures the actual studio QR and sends it through jsQR in the scanner. Untrusted BarcodeDetector input is simulated. A separate Playwright WebKit check with an iPhone viewport also scanned the QR, released the simulated camera before consent and handled a permission denial. No physical handset, iOS Safari or Android browser was available. |
| WebRTC | Two local browser contexts exchange real SDP, ICE, video and audio. Inputs are synthetic. Tests verify local downloads, stop, dropped signaling, an injected ICE failure and restart, cold start and no viable path. |
| Offline | Combined Spring production bundle with a service worker. The test verifies cache keys, offline startup and the offline notice. |
| Native bridge | Browser test uses a simulated WebView2 host, checks RGBA frame delivery and non-silent 48 kHz PCM messages. .NET tests check origin rules and stale-frame suppression. C++ tests check pixel conversion and bounds. |
| Windows packaging | Windows runner builds the C++ camera, .NET receiver and unsigned installer. Installer test checks files and the x64 COM registry entry, then uninstalls. Additional checks cover the first-run WPF window, normal exit and synthetic RGB32 and NV12 samples through the installed source. A separate session camera probe attempts registration, MF enumeration and removal. A Windows Server 2025 run created the camera object, then IMFVirtualCamera::Start returned access denied (0x80070005). The user webcam consent setting was Deny. The scripts leave Windows protection and privacy settings untouched. Check workflow logs for skips on Server hosts. A skip leaves device enumeration unverified. |
| Windows audio | Run `./scripts/test-audio.ps1 -RequireCable` on the target PC to check the presence of both Windows Plug and Play endpoints. CI checks for them without requiring the optional driver. This does not test WASAPI capture or playback. |
| Hosting | Render and Vercel schema validation plus live local HTTP, CORS, WSS-origin policy over local WebSocket, SPA routes and manifest checks. A live provider deployment was not performed. |

## Windows preview 1.5

[Windows runner results](https://github.com/NutChamroeun/lenssync/actions/runs/52677571063) include 13 .NET tests, native pixel conversion, six Java tests, two packaged-server checks, WPF and WebView2 startup, RGB32 and NV12 sample delivery, and install and uninstall checks. Windows Server denied virtual camera startup with `0x80070005` and no supported cable was installed.

Eleven production browser tests passed using simulated inputs. A separate local TLS test emulated the Cloudflare endpoint and desktop WebView2 origin. A simulated phone joined over WSS, delivered WebRTC video and stopped. This checks the local HTTPS and WebSocket behavior. A public Quick Tunnel and physical devices still require testing.

## Example measurement

In one run of `tests/production.spec.js` on a Linux cloud computer with the production bundle, the median delay was **54 ms**, p95 **78 ms**, maximum **107 ms**. A second 90-frame run while a separate browser exercised layouts on the same machine measured **127 ms median, 196 ms p95 and 217 ms maximum**. A third run measured **91 ms median, 174 ms p95 and 246 ms maximum**. A further run after the studio navigation fix measured **83 ms median, 128 ms p95 and 182 ms maximum**. Two runs exceeded 150 ms at p95. A canvas stamped 24 low-order milliseconds of the system clock into 640 × 360 frames at a requested 30 FPS. A receiving browser used requestVideoFrameCallback and decoded the timestamp. The test discarded 10 warm-up frames and measured 90. Both contexts shared a clock, and signaling used local Spring with STUN disabled. This measures synthetic frame creation to browser presentation callback on one machine. It excludes sensor capture, Wi-Fi, the Windows virtual outputs and meeting software. The physical LAN target below 150 ms remains unverified.

## Desktop 1.6 source update

The Linux cloud check passed nine Node tests (including frame cadence for 24, 30, 60, 90 and 120 FPS sources), six Spring tests, nine combined production/studio browser tests and the native portable RGB32/NV12 conversion test. The Windows integration probe was extended to test all four format/rate combinations and negotiated sample durations. The revised Media Foundation DLL and WPF installer still require a Windows build and device test. The browser tests simulate WebView2 and do not verify physical camera throughput or Google Meet.

## Physical acceptance still required

- Pair current Android Chrome and iPhone Safari over HTTPS in portrait and landscape. Check real QR autofocus, denial, switching lenses, flashlight, wake lock, low power, rotation and return from screen lock. Verify no microphone indicator before consent.
- On clean Windows 11 x64, check tray restore, startup opt-in, reconnect, camera enumeration and removal, sustained moving frames, correct color, rotation and loss of publisher. Try a signed cable with Windows Sound Recorder, mute and unplug. Check for inadvertent speaker output.
- Use private two-party Meet, Zoom, Teams and Discord calls and an OBS capture. Check lip sync, remote motion and a blackout on disconnect. Measure end-to-end LAN delay by filming both the source clock and the receiving display in the same high-frame-rate recording.
- Recheck installation and removal under an ordinary account with administrator elevation. Confirm unrelated devices, user recordings and Windows security settings remain intact.
