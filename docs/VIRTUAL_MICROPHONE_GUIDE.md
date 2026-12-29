# LensSync Virtual Microphone

LensSync delivers audio through an installed virtual cable. The cable driver creates the two Windows endpoints. LensSync does not bundle a signed audio driver or create a new kernel endpoint.

1. If you need virtual audio, obtain a supported signed [VB-CABLE](https://vb-audio.com/Cable/) package directly from its publisher. Review its terms and verify the signature. Installation requires administrator rights and may require a restart. Check that Windows has not changed your default speakers or microphone.
2. Under **Settings → System → Sound → Input**, find the cable's recording endpoint, normally **CABLE Output (VB-Audio Virtual Cable)**. Open properties and use **Rename** to label it **LensSync Virtual Microphone**. This is optional and applies to the real driver endpoint. Without renaming, choose **CABLE Output** in meetings. Some clients still show the driver name.
3. On your phone enable **Share microphone** before starting. On the desktop choose **CABLE Input (VB-Audio Virtual Cable)** in the virtual audio menu and click **Enable microphone**. The word Input here means audio going into the cable. Keep the local monitor muted.
4. Check the recording level in Windows Sound and select the recording endpoint in the meeting. Use headphones. Do not route the meeting's speaker output back into the same cable.
5. Mute on the phone or disable the desktop microphone output to stop sharing audio. Disconnecting stops both outputs. An installed cable remains visible after LensSync closes.

The receiver uses an AudioWorklet for 48 kHz mono PCM in 10 ms blocks and NAudio WASAPI shared mode for output. The buffer is bounded. Disconnecting the device does not trigger fallback to physical speakers. Use a dedicated cable as other programs can also send sound into it. Independent audio and video clients may add different delays. Check synchronization with a clap test.

From the source checkout, use PowerShell 7 and run `./scripts/test-audio.ps1 -RequireCable` to check both endpoint registrations. The check is read-only and does not verify that sound reaches a remote listener.

For driver removal use the vendor's signed setup tool. Do not delete system driver files or turn off security features. See [driver signing](DRIVER_SIGNING.md).
