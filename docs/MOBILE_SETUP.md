# LensSync on your phone

**Your phone. Your webcam. Anywhere.**

**Using Show phone QR code on Windows?** Scan with the built-in Camera app, open the temporary HTTPS link and go to step 4. A scanner installed from a different website will reject this link. To use the in-app scanner, open the address shown under the code on the PC first.

## Pair on a hosted site

1. Open Camera Studio on the computer. Keep its QR private.
2. Open the same HTTPS website in current Android Chrome or iPhone Safari. The home screen should offer **Scan QR Code**. On a tablet or desktop browser, **Phone mode** or `/camera` opens it directly. **Studio mode** uses `/studio` and creates a receiver session.
3. Tap **Scan QR Code**, allow camera access and frame your computer's code. The scanner stops before the confirmation page. You can also [enter a code or paste a link](QR_SCANNER_GUIDE.md).
4. Select front or rear camera, resolution and frame rate. Microphone sharing is off by default. Named inputs appear when the browser already has permission to list them. Otherwise choose the system default. Only enable studio controls if you trust the computer to switch lenses and change the light and camera settings.
5. Tap **Start camera** and allow the requested permissions. Verify the computer name, green LIVE indicator and preview on both screens. The receiving computer can record. **Stop camera** ends the session and releases media. A new session needs a fresh code.

## While live

Use the lens, microphone and pause buttons. Pausing video sends black frames and leaves audio alone. Mute audio separately. The sliders button opens resolution, FPS, rotation, low power and supported picture-in-picture or autofocus controls. Zoom and torch appear when the camera advertises them. Choose 720p at 60 FPS for smoother movement. Switch to 30 FPS if the stream stalls or the phone heats up. Higher settings up to 4K and 120 FPS are requests; Windows virtual camera output is capped at 60 FPS. The actual negotiated stream may be smaller or slower. Low power requests 480p at 15 FPS and caps the video bitrate at 600 kbps.

Leave LensSync in the foreground with the phone unlocked. A wake lock is requested when supported. The OS can revoke it. Screen lock, calls, browser suspension or switching apps can pause or end video, including in standalone mode and picture-in-picture. Return to the page and check the preview before relying on it. Battery level is only shown when exposed by the browser.

## Add to Home Screen

- In Android Chrome use **Add to Home Screen** when offered in LensSync, or open the Chrome menu and choose **Install app** or **Add to Home screen**.
- In Safari on iPhone open **Share → Add to Home Screen**, enable **Open as Web App** if offered, and tap **Add**. Install from the home page without a private link.

Use a stable website for installation. The temporary Windows phone page does not register a service worker. The hosted production shell can reopen offline after a successful online load. Pairing still requires signaling. Close all LensSync tabs and reopen online to activate a waiting update. The service worker precaches a build-time list of static resources. Pairing tickets, credentials, recordings and API responses are excluded.
