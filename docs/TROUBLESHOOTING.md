# Troubleshooting

- **No scanner** — use HTTPS and grant camera permission. Close other capture apps. If camera switching fails, stop and pair again with the desired lens.
- **Pairing fails** — confirm both devices use the same site. Refresh the QR after expiration or server restart. For manual throttling wait a minute and use a new code.
- **Reconnecting** — keep the phone unlocked and use the same Wi-Fi. Managed networks may block UDP. Configure authenticated TURN in Settings on both devices if needed. Network RTT excludes capture and rendering.
- **Camera missing** — check architecture, registration and app policy. Restart the consuming app. Media Foundation-only clients may not enumerate DirectShow filters.
- **Silent input** — enable the phone microphone before pairing. Select opposite ends of the same cable. Check privacy settings and phone mute.
- **Offline shell** — reconnect to update and pair. Export recordings before clearing site storage.

See [hosting troubleshooting](../TROUBLESHOOTING.md) for deployment issues.
