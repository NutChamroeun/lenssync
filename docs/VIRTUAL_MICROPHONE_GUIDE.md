# Microphone routing

This preview requires a separately installed, trusted, signed virtual audio cable with playback and recording endpoints. It does not provide a custom LensSync microphone driver.

Enable Share microphone before starting the phone. Keep studio monitoring muted. Choose Route microphone and select the cable’s playback endpoint. Where WebView2 cannot show an output picker the fallback requests temporary local microphone permission to enumerate audio devices. Those local tracks stop after selection. Only the remote stream feeds the cable.

In the meeting app choose the paired recording endpoint. Confirm with its input meter. Click Route microphone again to stop. Avoid selecting speakers as the cable output. Use headphones to prevent feedback. If device selection is unavailable, check WebView2 and the driver.
