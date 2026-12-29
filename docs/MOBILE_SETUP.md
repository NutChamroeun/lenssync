# Phone setup

Open the same HTTPS LensSync deployment as your computer in Android Chrome or iPhone Safari. Phones open pairing automatically. Use **Phone mode** in the computer header or **Use this device as a studio** on the phone to switch roles.

1. Tap **Scan QR Code** and frame your own computer’s code. Alternatively paste its private link or enter its eight-digit code.
2. Choose the lens, preferred resolution and frame rate. Enable **Share microphone** only if wanted. Tap **Start camera** and allow the requested permissions. Manual pairing also requires approval on the computer.
3. Keep the page visible and screen unlocked. Backgrounding or locking can suspend capture even with wake lock. Stop camera ends both tracks. Pause video keeps audio active. Low power requests 480p at 15 fps and releases the wake lock. Rotation changes phone and studio previews and the virtual output. Browser recordings retain the incoming stream orientation. Browser and device determine actual settings.

In Chrome choose Install app or Add to Home screen. In Safari use Share → Add to Home Screen and choose Open as Web App if offered. Open online once. The offline shell provides the connection interface, but pairing needs signaling. Close all tabs to activate a waiting update. Only build assets and icons are precached.

The studio can provide a display name. Treat the name as a label, not identity verification. After connection, the phone can grant lens switching, rotation, zoom, autofocus and flashlight controls over the encrypted peer channel. Use Revoke studio controls to withdraw access. Availability depends on track capabilities. The studio cannot start the phone, unpause it or turn on its microphone. Battery percentage is shared with the paired studio when the browser exposes it.
