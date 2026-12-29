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
