using System.Runtime.InteropServices;
using LensSync.Core;
using Microsoft.Web.WebView2.Core;

namespace LensSync.WebRTC;

internal sealed class Camera : IDisposable
{
    [DllImport("LensSync.Camera.dll", ExactSpelling = true)]
    private static extern int StartCamera();
    [DllImport("LensSync.Camera.dll", ExactSpelling = true)]
    private static extern int StopCamera();

    private readonly CameraFeed feed;
    private readonly byte[] input = new byte[LatestFrame.Bytes];
    private readonly CoreWebView2SharedBuffer buffer;
    private bool foundationStarted;

    public Camera(CoreWebView2 view, bool meet)
    {
        feed = new CameraFeed(meet);
        try
        {
            buffer = view.Environment.CreateSharedBuffer(LatestFrame.Bytes);
            if (!meet)
            {
                Marshal.ThrowExceptionForHR(StartCamera());
                foundationStarted = true;
            }
            view.PostSharedBufferToScript(buffer, CoreWebView2SharedBufferAccess.ReadWrite, "{}");
        }
        catch
        {
            Dispose();
            throw;
        }
    }

    public bool Publish()
    {
        Marshal.Copy(buffer.Buffer, input, 0, input.Length);
        feed.Publish(input);
        return feed.IsBeingRead;
    }

    public void Dispose()
    {
        feed.Dispose();
        buffer?.Dispose();
        if (foundationStarted) Marshal.ThrowExceptionForHR(StopCamera());
        foundationStarted = false;
    }
}
