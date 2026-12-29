# Signing, security and costs

| Component | Trust and installation | Cost boundary |
| --- | --- | --- |
| React, Spring and WebRTC | HTTPS and WSS, one trusted web origin, session state in memory | Existing Vercel Hobby and Render Free personal setup within free quotas. Optional TURN, custom domains or overages can cost money. |
| LensSync Desktop and camera | WPF, WebView2 and an x64 Media Foundation COM server installed under Program Files. Administrator approval registers the DLL. No kernel camera package. | Local development does not require buying a driver certificate. Public distribution can require an identity-verified Authenticode certificate or signing service, secure storage and testing. Check signing and installer licenses. |
| Virtual microphone | Uses a separately installed, signed virtual cable driver. The vendor owns and signs it. Never bundle another vendor's driver without redistribution rights. | Check the vendor's current donationware, business and distribution terms. An endpoint rename does not transfer ownership. |
| Future custom audio driver | Would require WDK development, INF and catalog, system and device testing, and the applicable Microsoft submission path. No such package is distributed here. | Budget for organization verification, suitable signing credentials, secure key custody, product testing, WHCP/HLK work where required, and maintenance. |

GitHub Actions minutes and artifact storage are subject to repository quotas, separate from hosting. Check spending limits. No service makes periodic keep-alive requests.

## Release procedure

CI produces an **unsigned engineering build**. Before a public release, validate on clean Windows 11 x64 systems, test meeting applications and update/uninstall, review all licenses, sign the native DLL and application executable with a trusted Authenticode identity and SHA-256 timestamp, rebuild the installer from those files and sign the installer. Verify signatures and hashes independently before distribution. Protect keys using a signing service or hardware-backed store. Never put them in source control.

User-mode Authenticode signing cannot authorize an unsigned kernel driver. Follow [Microsoft's driver signing requirements](https://learn.microsoft.com/windows-hardware/drivers/dashboard/code-signing-reqs) and [hardware registration guidance](https://learn.microsoft.com/windows-hardware/drivers/dashboard/hardware-program-register). Program eligibility and fees change. Do not disable signature enforcement, Secure Boot, Memory Integrity, SmartScreen or endpoint protections. If policy blocks a binary, obtain a trusted build or stay in browser mode.
