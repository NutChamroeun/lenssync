# Secure pairing

Only scan a studio you control. The scanner requests video without audio and tries BarcodeDetector before jsQR. Hold the entire symbol in the square. Switch cameras or use the torch when available. Cancel releases the scanner. If prompted, grant camera access for this origin in site settings.

Scans and pasted links must exactly match the current origin and /camera# followed by a 43-character URL-safe ticket. LensSync extracts the ticket without navigating. The server validates expiration and consumes the ticket on joining. A structurally valid expired code can reach the consent screen but cannot pair.

Manual entry uses eight digits. Check the separate six-digit challenge on both devices before clicking Approve within 30 seconds. Refresh the studio if the challenge differs. QR and manual joins contend for one seat. The server allows three manual requests per room, five attempts per socket source address and sixty globally per minute. A shared proxy can share the address quota. QR remains available when throttled. Treat copied links as secrets.
