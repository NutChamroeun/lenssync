# Preview verification

## Direct Wi-Fi 1.2

The [Windows 1.2 build](https://github.com/NutChamroeun/lenssync/actions/runs/52488040136) passed the TLS handshake tests and packaged the local studio. Installation, 46 DirectShow formats, both synthetic grayscale frames and removal passed on the hosted Windows runner. The SHA-256 of this installer is `787e4cdbc2dff08c605bc1bf80efdc48f3c956e3df754c8e28be6588cfd47f51`. A separate Linux run passed 11 Playwright tests including the local TLS integration with no external web requests, plus five Node tests. That test uses a simulated phone and WebView2 host. Physical-device testing is outstanding.

## Earlier 1.1 web preview

## Web and signaling

A clean npm install from the regenerated lockfile, production Vite build, five Node tests, Maven package under JDK 21 and five Spring signaling tests passed. The original lockfile failed artifact integrity checks in the build environment. The new dependency set uses React 19.2, Vite 7 and lucide-react 0.577. Review these version changes before merging.

Playwright Chromium used separate contexts on one Linux host. The camera and microphone were synthetic. The QR test fed a screenshot of the studio symbol into a canvas stream and checked jsQR decoding, scanner track release and zero signaling sessions before consent. Other checks cover invalid input, simulated permission denial, manual confirmation, consent revocation, replay, local recordings, reconnect and blocked ICE recovery. SDP, ICE and media transport ran through real browser WebRTC. The system browser policy blocked direct UDP. The successful suite used Playwright's test browser.

A production preview reloaded /camera offline at 360 px without horizontal overflow. The shell cache contained build assets, icons, the manifest, index and pairing illustration. Both Render blueprints and the Vercel configuration passed schema validation. No production deployment was changed.

A separate Chromium test ran the embedded output and audio scripts against a simulated WebView2 bridge and audio sink. It checked top and bottom pixel orientation, frame acknowledgements, buffer release, selection of the remote audio track and stopping audio. It does not cover a physical cable driver.

## Timing

The latency test encodes the low 16 bits of the host clock as grayscale bars in a 640×360 canvas stream at up to 30 fps. The receiving video frame callback decodes them. Each run discarded ten frames and measured sixty. Observed median / p95 in ms were 37 / 64, 28.5 / 41 and 24 / 38. These measurements include browser encode and decode. They exclude camera sensors, Wi-Fi, physical display scanout and the Windows bridge. The 150 ms phone-to-meeting target remains unverified.

## Windows

The [Windows registration run](https://github.com/NutChamroeun/lenssync/actions/runs/52484262507) built the x64 app and filter, installed the unsigned preview, enumerated the DirectShow device, bound its output pin, queried media capabilities and checked registration removal after uninstall.

The [final Windows run](https://github.com/NutChamroeun/lenssync/actions/runs/52485100228) installed the package and enumerated 46 camera media types. The probe wrote two synthetic grayscale frames into the same named mapping used by the host. The DirectShow graph delivered both to Sample Grabber. Uninstall and registration cleanup passed. The downloaded archive matched the GitHub Actions digest. The unsigned installer SHA-256 is `752eed9f781d68971b9c40372def88b76375eae3987085bf3bfa4f724838cf08`.

## Still needed before distribution

Test physical Android and iPhone devices, hardware permission prompts, camera switches, thermal behavior, network transitions and screen locking. On Windows 11 check WebView2 frame transfer, cable audio and A/V sync, tray and startup behavior, fresh install and upgrade, local data retention, and real Meet, Zoom, Teams, Discord and OBS calls. Check signing and security policy on a standard user account. There is no custom microphone driver to register in this preview.
