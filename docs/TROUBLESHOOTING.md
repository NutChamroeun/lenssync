# Troubleshooting LensSync

| Symptom | Checks |
| --- | --- |
| Temporary link fails | Check internet access and allow time for DNS. Cloudflare Quick Tunnels may fail if a cloudflared config file already exists or your network blocks the service. Use a hosted endpoint if that persists. |
| Temporary link rejected by the installed PWA | Open the PC QR with the phone’s built-in Camera app. The installed site will only accept pairing links from its own origin. |
| Phone opens a receiver | Choose **Phone mode** or open `/camera`. Use `/studio` to force the receiver. |
| Scanner blocked | Confirm HTTPS, browser site permissions and OS camera access. Close other camera apps. Tap **Retry** or use the temporary code. On iPhone try Safari directly instead of an in-app browser. |
| QR rejected | Compare origins including port and hostname. Avoid preview aliases. Use a fresh QR and fit the entire symbol in the frame. |
| Manual pairing denied | Check all eight digits, compare both six-digit challenges and approve within 30 seconds. After three prompts refresh the desktop code. For rate limits wait a full minute. |
| Phone connected but no audio | Share microphone before starting, check mute and the studio meter. Enable output to **CABLE Input**. In the meeting select **CABLE Output**. Reopen the device menu after a cable change. |
| Black or missing Windows camera | Check Windows 11 x64, Media Feature Pack, camera privacy, current WebView2 and the protected DLL installation. Stop competing LensSync instances. Restart the output, then the client. Check the remote participant's view. |
| Windows reports 80070005 | Access was denied. Check **Privacy & security → Camera** for desktop app access, the installed DLL under Program Files and any administrator policy. For audio check microphone access too. Use a supported Windows 11 client. Keep security protections in place. |
| Frozen or delayed frames | Keep the phone foregrounded and unlocked. Choose 720p at 30 FPS or low power. Use a Wi-Fi network that permits peers. Check whether authenticated TURN is needed. Recovering after Render restarts may require a new QR. |
| No other lens, zoom, focus or torch | Browser and camera capability reporting varies. Check phone consent for remote controls. Choose the other lens before starting when in-session switching fails. |
| Old PWA or offline view | Reconnect and close all tabs and installed instances before reopening. Back up local captures before clearing site data. |
| Setup or launch blocked | Use a trusted signed package allowed by local policy. Keep Windows security enabled. Update WebView2 from Microsoft and verify the site and server origins. |

See [hosting and browser diagnostics](../TROUBLESHOOTING.md) for more checks. When reporting a problem include build version, OS, browser and error number. Redact QR codes, tickets, session messages, credentials and private media.
