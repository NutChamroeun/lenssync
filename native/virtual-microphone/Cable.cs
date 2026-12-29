using System.IO;
using NAudio.CoreAudioApi;
using NAudio.Wave;

namespace LensSync.WebRTC;

// Only render to an explicitly chosen, active virtual driver. Never fall back
// to speakers or the default Windows audio device if a cable is unplugged.
internal sealed class Cable : IDisposable
{
    private readonly MMDevice device;
    private readonly WasapiOut playback;
    private readonly BufferedWaveProvider samples = new(new WaveFormat(48000, 16, 1))
    {
        BufferDuration = TimeSpan.FromMilliseconds(120),
        DiscardOnBufferOverflow = true,
        ReadFully = true
    };

    private static bool Supported(MMDevice d) =>
        d.DataFlow == DataFlow.Render && d.State == DeviceState.Active &&
        (d.FriendlyName.Contains("VB-Audio Virtual Cable", StringComparison.OrdinalIgnoreCase)
         || d.FriendlyName.Contains("VB-Audio Cable", StringComparison.OrdinalIgnoreCase)
         || d.FriendlyName.Contains("LensSync Virtual Cable", StringComparison.OrdinalIgnoreCase));

    public static object[] Devices()
    {
        using var api = new MMDeviceEnumerator();
        List<object> result = [];
        foreach (var item in api.EnumerateAudioEndPoints(DataFlow.Render, DeviceState.Active))
        {
            using (item)
                if (Supported(item)) result.Add(new { id = item.ID, name = item.FriendlyName });
        }
        return result.ToArray();
    }

    public Cable(string id)
    {
        using var api = new MMDeviceEnumerator();
        device = api.GetDevice(id);
        try
        {
            if (!Supported(device)) throw new InvalidOperationException("Select an active virtual cable.");
            playback = new WasapiOut(device, AudioClientShareMode.Shared, true, 30);
            playback.Init(samples);
            playback.Play();
        }
        catch { Dispose(); throw; }
    }

    public void Write(string encoded)
    {
        if (playback.PlaybackState != PlaybackState.Playing)
            throw new IOException("Virtual audio output stopped. Check the cable.");
        if (encoded.Length != 1280) throw new InvalidDataException();
        var bytes = Convert.FromBase64String(encoded);
        if (bytes.Length != 960) throw new InvalidDataException();
        if (samples.BufferedDuration.TotalMilliseconds > 85) samples.ClearBuffer();
        samples.AddSamples(bytes, 0, bytes.Length);
    }

    public void Dispose()
    {
        playback?.Dispose();
        device.Dispose();
    }
}
