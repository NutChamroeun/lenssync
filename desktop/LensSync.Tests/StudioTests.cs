using LensSync.Core;
using Xunit;

public class StudioTests
{
    [Theory]
    [InlineData("http://example.org")]
    [InlineData("https://user@example.org")]
    [InlineData("https://example.org/path")]
    [InlineData("https://example.org?token=secret")]
    [InlineData("file:///danger")]
    public void RejectsUntrustedAddresses(string input) =>
        Assert.Throws<ArgumentException>(() => Studio.Origin(input));

    [Fact]
    public void OnlyBundledRoutesCanSendMessages()
    {
        var studio = Studio.Create("https://site.test/", "", "Desktop");
        Assert.Equal(studio.Site, studio.Server);
        Assert.True(studio.IsPage("https://site.test/studio"));
        Assert.False(studio.IsPage("https://site.test.evil/studio"));
        Assert.False(studio.IsPage("https://site.test/camera"));
    }

    [Fact]
    public void FramesHaveFixedSizeAndExpire()
    {
        var frames = new LatestFrame();
        byte[] pixels = new byte[LatestFrame.Bytes];
        Array.Fill<byte>(pixels, 42);
        Assert.Throws<ArgumentException>(() => frames.Publish(new byte[1], 0));
        frames.Publish(pixels, 10);
        Array.Clear(pixels);
        frames.CopyTo(pixels, 100);
        Assert.Equal(42, pixels[^1]);
        frames.CopyTo(pixels, 511);
        Assert.False(pixels.AsSpan().ContainsAnyExcept((byte)0));
    }
}

public class QuickSessionTests
{
    [Theory]
    [InlineData("INF | https://blue-lens-5.trycloudflare.com    |", "https://blue-lens-5.trycloudflare.com")]
    [InlineData("https://blue-lens-5.trycloudflare.com.attacker.test", null)]
    [InlineData("https://evil.test/?url=https://blue-lens-5.trycloudflare.com", null)]
    [InlineData("http://blue-lens-5.trycloudflare.com", null)]
    [InlineData("https://blue-lens-5.trycloudflare.com/start", null)]
    public void AcceptsOnlyAnExactQuickTunnelUrl(string line, string? expected) =>
        Assert.Equal(expected, QuickSession.ParseAddress(line));

    [Fact]
    public void EachLaunchGetsItsOwnPrivateKey()
    {
        using var a = new QuickSession();
        using var b = new QuickSession();
        Assert.Matches("^[0-9A-F]{64}$", a.Key);
        Assert.NotEqual(a.Key, b.Key);
    }
}
