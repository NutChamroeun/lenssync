# Pairing without leaving LensSync

Only connect to a computer you control. The person at that computer can save the stream.

The Windows **Show phone QR code** option opens a new domain each time. Scan it with the phone’s Camera app or open the displayed temporary address in your browser first. Click the code on the PC to enlarge it. If you deny scanner access, choose **Enter pairing code** on the error screen. Starting a video stream still needs camera permission.

**Scan QR Code** uses the rear camera without microphone access. Keep all four corners inside the frame. Increase monitor brightness, use the torch if available, switch cameras, or cancel. Supported devices use BarcodeDetector. Otherwise jsQR decodes camera frames locally. Scans never open another site. Only the page's exact origin followed by `/camera#` and a 43-character URL-safe ticket is accepted. Development on loopback is the only HTTP exception. A custom domain and its provider alias are different origins.

**Paste pairing link** accepts the full private URL copied from the studio. Keep the fragment intact. Clear your clipboard afterward. Opening the link directly also works. The phone removes the fragment from the address bar. The server checks expiry and consumes the ticket atomically when you tap **Start camera** and grant permission. Local format validation cannot determine whether a ticket was already spent.

**Enter pairing code** accepts eight digits, including leading zeros. Compare the separate six-digit challenge on both screens before approving on the computer. Decline unexpected prompts. Approval invalidates the displayed QR and returns a new single-use ticket to the requesting socket. You must still tap **Start camera**. If you cancel after approval, choose **Cancel pairing** on the computer to regenerate.

Codes expire with their room (five minutes by default). A challenge lasts at most 30 seconds. A studio accepts at most three prompts per code, one at a time. The signaling process limits lookups to five per network peer and 40 total per rolling minute across connections. Clients behind a reverse proxy can share a quota. Wait a minute or scan a fresh QR. Signaling state disappears on restart.
