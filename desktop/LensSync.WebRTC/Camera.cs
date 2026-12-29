using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Security.AccessControl;
using System.Security.Principal;
using LensSync.Core;
using Microsoft.Web.WebView2.Core;

namespace LensSync.WebRTC;

internal sealed class Camera : IDisposable
{
    [DllImport("LensSync.Camera.dll", ExactSpelling = true)]
    private static extern int StartCamera();
    [DllImport("LensSync.Camera.dll", ExactSpelling = true)]
    private static extern int StopCamera();

    private readonly LatestFrame latest = new();
    private readonly byte[] input = new byte[LatestFrame.Bytes];
    private readonly CancellationTokenSource shutdown = new();
    private readonly NamedPipeServerStream pipe;
    private readonly CoreWebView2SharedBuffer buffer;
    private bool active;

    public Camera(CoreWebView2 view)
    {
        var acl = new PipeSecurity();
        acl.SetAccessRuleProtection(true, false);
        acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.NetworkSid, null),
            PipeAccessRights.FullControl, AccessControlType.Deny));
        foreach (var role in new[] { WellKnownSidType.LocalServiceSid, WellKnownSidType.LocalSystemSid })
            acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(role, null),
                PipeAccessRights.ReadWrite, AccessControlType.Allow));
        acl.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User!,
            PipeAccessRights.FullControl, AccessControlType.Allow));

        pipe = NamedPipeServerStreamAcl.Create("LensSync.Camera.v1", PipeDirection.InOut, 1,
            PipeTransmissionMode.Byte, PipeOptions.Asynchronous, 128, 65536, acl);
        try
        {
            buffer = view.Environment.CreateSharedBuffer(LatestFrame.Bytes);
            _ = Serve(shutdown.Token);
            Marshal.ThrowExceptionForHR(StartCamera());
            active = true;
            view.PostSharedBufferToScript(buffer, CoreWebView2SharedBufferAccess.ReadWrite, "{}");
        }
        catch
        {
            Dispose();
            throw;
        }
    }

    public void Publish()
    {
        Marshal.Copy(buffer.Buffer, input, 0, input.Length);
        latest.Publish(input, Environment.TickCount64);
    }

    private async Task Serve(CancellationToken cancel)
    {
        byte[] request = new byte[1], output = new byte[LatestFrame.Bytes];
        while (!cancel.IsCancellationRequested)
        {
            try
            {
                await pipe.WaitForConnectionAsync(cancel).ConfigureAwait(false);
                while (await pipe.ReadAsync(request, cancel).ConfigureAwait(false) == 1 && request[0] == 1)
                {
                    latest.CopyTo(output, Environment.TickCount64);
                    await pipe.WriteAsync(output, cancel).ConfigureAwait(false);
                }
            }
            catch (IOException) { /* Frame Server closed the source. */ }
            catch (OperationCanceledException) { return; }
            catch (ObjectDisposedException) { return; }
            if (cancel.IsCancellationRequested) return;
            try { pipe.Disconnect(); }
            catch (IOException) { return; }
            catch (InvalidOperationException) { return; }
        }
    }

    public void Dispose()
    {
        shutdown.Cancel();
        pipe.Dispose();
        buffer?.Dispose();
        shutdown.Dispose();
        if (active) Marshal.ThrowExceptionForHR(StopCamera());
        active = false;
    }
}
