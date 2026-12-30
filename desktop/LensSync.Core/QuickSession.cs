using System.Diagnostics;
using System.Security.Cryptography;
using System.Text.RegularExpressions;

namespace LensSync.Core;

// The installed web bundle has a stable, private origin across temporary URLs.
// Only the phone and signaling use the tunnel. The key never enters the QR.
public sealed class QuickSession : IDisposable
{
    public const string Site = "https://desktop.lenssync.invalid";
    public string Key { get; } = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
    private readonly CancellationTokenSource stop = new();
    private readonly TaskCompletionSource<int> port = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource<string> address = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private readonly TaskCompletionSource ready = new(TaskCreationOptions.RunContinuationsAsynchronously);
    private Process? server, tunnel;
    private SessionJob? job;
    private volatile bool disposed;
    public event Action? Lost;

    public static string? ParseAddress(string line)
    {
        var result = Regex.Match(line, @"(?:^|\s)(https://[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.trycloudflare\.com)(?=\s|\||$)");
        return result.Success ? result.Groups[1].Value : null;
    }

    private Process Start(string path, Action<string> read, params string[] args)
    {
        var info = new ProcessStartInfo(Path.Combine(AppContext.BaseDirectory, path)) {
            WorkingDirectory = AppContext.BaseDirectory, CreateNoWindow = true, UseShellExecute = false,
            StandardInputEncoding = System.Text.Encoding.ASCII,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true
        };
        foreach (var arg in args) info.ArgumentList.Add(arg);
        var process = new Process { StartInfo = info, EnableRaisingEvents = true };
        process.OutputDataReceived += (_, e) => { if (e.Data != null) read(e.Data); };
        process.ErrorDataReceived += (_, e) => { if (e.Data != null) read(e.Data); };
        process.Exited += (_, _) => {
            if (disposed) return;
            var error = new IOException("The local server or Cloudflare tunnel stopped. Try another network or use a hosted site.");
            port.TrySetException(error);
            address.TrySetException(error);
            ready.TrySetException(error);
            Lost?.Invoke();
        };
        try {
            process.Start();
            (job ??= new SessionJob()).Attach(process);
            process.BeginOutputReadLine();
            process.BeginErrorReadLine();
            return process;
        } catch {
            Close(process);
            throw;
        }
    }

    public async Task<Studio> OpenAsync(string name)
    {
        var token = stop.Token;
        server = Start("runtime/bin/java.exe", line => {
            const string prefix = "LENSSYNC_PORT=";
            if (line.StartsWith(prefix, StringComparison.Ordinal) &&
                int.TryParse(line[prefix.Length..], out int n) && n is > 0 and <= 65535) port.TrySetResult(n);
            if (line == "LENSSYNC_READY") ready.TrySetResult();
        }, "-Xms24m", "-Xmx160m", "-XX:+UseSerialGC", "-jar", "lenssync-backend.jar",
            "--spring.profiles.active=quick", "--server.address=127.0.0.1", "--server.port=0",
            "--spring.web.resources.static-locations=file:./ui/");
        var local = await port.Task.WaitAsync(TimeSpan.FromSeconds(30), token);
        token.ThrowIfCancellationRequested();
        tunnel = Start("cloudflared.exe", line => {
            if (ParseAddress(line) is string url) address.TrySetResult(url);
        }, "tunnel", "--no-autoupdate", "--protocol", "http2", "--url", $"http://127.0.0.1:{local}");
        var origin = await address.Task.WaitAsync(TimeSpan.FromSeconds(40), token);
        token.ThrowIfCancellationRequested();
        server.StandardInput.WriteLine(origin);
        server.StandardInput.WriteLine(Key);
        await ready.Task.WaitAsync(TimeSpan.FromSeconds(5), token);
        return Studio.Create(Site, origin, name);
    }

    private static void Close(Process? child)
    {
        if (child == null) return;
        try { if (!child.HasExited) child.Kill(entireProcessTree: true); }
        catch (InvalidOperationException) { }
        catch (System.ComponentModel.Win32Exception) { /* Closing the job also stops its members. */ }
        finally { child.Dispose(); }
    }

    public void Dispose()
    {
        if (disposed) return;
        disposed = true;
        stop.Cancel();
        try { Close(tunnel); }
        finally { Close(server); job?.Dispose(); stop.Dispose(); }
    }
}
