using System.Diagnostics;
using LensSync.Core;
using Xunit;

public class InstalledCameraTests
{
    private const string TestPlayer = "LENSSYNC_TEST_FFMPEG";

    private sealed class InstalledFactAttribute : FactAttribute
    {
        public InstalledFactAttribute()
        {
            if (string.IsNullOrEmpty(Environment.GetEnvironmentVariable(TestPlayer)))
                Skip = "Run scripts/test-installer.ps1 on an isolated Windows runner.";
        }
    }

    [InstalledFact]
    public async Task OpenMeetCameraBeforeStartAndKeepItOpenAcrossStop()
    {
        Assert.True(OperatingSystem.IsWindows());
        using var deadline = new CancellationTokenSource(TimeSpan.FromSeconds(35));
        var cancel = deadline.Token;
        var start = new ProcessStartInfo(Environment.GetEnvironmentVariable(TestPlayer)!)
        {
            RedirectStandardOutput = true,
            UseShellExecute = false,
            ArgumentList =
            {
                "-nostdin", "-hide_banner", "-loglevel", "error", "-f", "dshow",
                "-video_size", "1280x720", "-i", "video=LensSync Virtual Camera (Meet)",
                "-vf", "scale=32:18", "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"
            }
        };
        using var player = Process.Start(start)!;
        try
        {
            byte[] frame = new byte[32 * 18 * 3];
            byte[] pattern = new byte[LatestFrame.Bytes];
            for (int i = 0; i < pattern.Length; i += 4)
            {
                pattern[i + (i < pattern.Length / 2 ? 0 : 2)] = 255;
                pattern[i + 3] = 255;
            }

            bool Black() => frame.All(x => x < 8);
            bool Upright() => frame[0] > 235 && frame[2] < 15 && frame[^3] < 15 && frame[^1] > 235;

            async Task Check(string phase, Func<bool> matches, CameraFeed? writer = null)
            {
                int consecutive = 0;
                for (int i = 0; i < 100; ++i)
                {
                    writer?.Publish(pattern);
                    await player.StandardOutput.BaseStream.ReadExactlyAsync(frame, cancel);
                    consecutive = matches() ? consecutive + 1 : 0;
                    if (consecutive == 3) return;
                }
                Assert.Fail($"{phase}: top {frame[0]},{frame[1]},{frame[2]} bottom {frame[^3]},{frame[^2]},{frame[^1]}");
            }

            await Check("idle", Black);
            using (var feed = new CameraFeed(meet: true))
            {
                Assert.False(feed.IsBeingRead);
                await Check("live", Upright, feed);
                Assert.True(feed.IsBeingRead);
                await Check("stale", Black);
                await Check("resumed", Upright, feed);
            }
            await Check("stopped", Black);
            using var restarted = new CameraFeed(meet: true);
            await Check("restarted", Upright, restarted);
        }
        finally
        {
            if (!player.HasExited) player.Kill();
            await player.WaitForExitAsync();
        }
    }
}
