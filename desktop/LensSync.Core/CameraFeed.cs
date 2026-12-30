using System.IO.Pipes;
using System.Runtime.Versioning;
using System.Security.AccessControl;
using System.Security.Principal;

namespace LensSync.Core;

// An explicit Start opens one output. DirectShow runs in the signed-in user's
// capture app. Only the Media Foundation output needs Windows service access.
[SupportedOSPlatform("windows")]
public sealed class CameraFeed : IDisposable
{
    private readonly LatestFrame latest = new();
    private readonly CancellationTokenSource shutdown = new();
    private readonly List<NamedPipeServerStream> pipes = new();
    private long lastRead = -2000;
    public bool IsBeingRead => Environment.TickCount64 - Interlocked.Read(ref lastRead) < 1000;

    public CameraFeed(bool meet)
    {
        var acl = new PipeSecurity();
        acl.SetAccessRuleProtection(true, false);
        acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.NetworkSid, null),
            PipeAccessRights.FullControl, AccessControlType.Deny));
        if (!meet)
            foreach (var role in new[] { WellKnownSidType.LocalServiceSid, WellKnownSidType.LocalSystemSid })
                acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(role, null),
                    PipeAccessRights.ReadWrite, AccessControlType.Allow));
        acl.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User!,
            PipeAccessRights.FullControl, AccessControlType.Allow));

        var name = meet ? "LensSync.Camera.Meet.v1" : "LensSync.Camera.v1";
        // Meet can briefly open a second reader when switching tabs or previews.
        int count = meet ? 3 : 1;
        try
        {
            for (int i = 0; i < count; i++)
            {
                var options = PipeOptions.Asynchronous;
                if (i == 0) options |= PipeOptions.FirstPipeInstance;
                pipes.Add(NamedPipeServerStreamAcl.Create(name, PipeDirection.InOut, count,
                    PipeTransmissionMode.Byte, options, 128, 65536, acl));
            }
            foreach (var pipe in pipes) _ = Serve(pipe, shutdown.Token);
        }
        catch
        {
            Dispose();
            throw;
        }
    }

    public void Publish(ReadOnlySpan<byte> pixels) => latest.Publish(pixels, Environment.TickCount64);

    private async Task Serve(NamedPipeServerStream pipe, CancellationToken cancel)
    {
        byte[] request = new byte[1], output = new byte[LatestFrame.Bytes];
        while (!cancel.IsCancellationRequested)
        {
            try
            {
                await pipe.WaitForConnectionAsync(cancel).ConfigureAwait(false);
                while (await pipe.ReadAsync(request, cancel).ConfigureAwait(false) == 1 && request[0] == 1)
                {
                    long now = Environment.TickCount64;
                    bool fresh = latest.CopyTo(output, now);
                    await pipe.WriteAsync(output, cancel).ConfigureAwait(false);
                    if (fresh) Interlocked.Exchange(ref lastRead, now);
                }
            }
            catch (IOException) { /* The consumer closed the source. */ }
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
        foreach (var pipe in pipes) pipe.Dispose();
        shutdown.Dispose();
    }
}
