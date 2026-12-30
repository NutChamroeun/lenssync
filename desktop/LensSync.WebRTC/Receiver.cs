using System.IO;
using System.Text.Json;
using LensSync.Core;
using Microsoft.Web.WebView2.Core;

namespace LensSync.WebRTC;

// All receiver code is bundled under Program Files. Only health and WebSocket
// traffic go to the user's server. Never grant the host bridge to a remote page.
public sealed class Receiver(CoreWebView2 view, Studio studio, Action configure, Action<bool> live,
                             string? quickKey, Action stopQuick) : IDisposable
{
    private Camera? camera;
    private Cable? mic;
    private readonly Dictionary<string, string> files = new(StringComparer.Ordinal);
    private static readonly Dictionary<string, string> types = new()
    {
        [".js"]="text/javascript", [".css"]="text/css", [".html"]="text/html",
        [".woff2"]="font/woff2", [".svg"]="image/svg+xml", [".png"]="image/png",
        [".ico"]="image/x-icon", [".webmanifest"]="application/manifest+json"
    };

    public async Task Open()
    {
        var root = Path.Combine(AppContext.BaseDirectory, "ui");
        foreach (var path in Directory.EnumerateFiles(root, "*", SearchOption.AllDirectories))
        {
            var relative = Path.GetRelativePath(root, path).Replace('\\','/');
            if (relative != "sw.js" && types.ContainsKey(Path.GetExtension(path)))
                files[studio.Site + "/" + relative] = path;
        }
        files[studio.Site + "/studio"] = files[studio.Site + "/library"] = files[studio.Site + "/index.html"];
        view.Settings.AreHostObjectsAllowed = false;
        view.Settings.AreDefaultContextMenusEnabled = false;
        view.Settings.AreDevToolsEnabled = false;
        view.Settings.IsWebMessageEnabled = true;
        view.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
        view.WebResourceRequested += Resource;
        view.NavigationStarting += (_, e) => { e.Cancel = !studio.IsPage(e.Uri); if (!e.Cancel) Stop(); };
        view.NewWindowRequested += (_, e) => e.Handled = true;
        view.PermissionRequested += (_, e) => e.State = CoreWebView2PermissionState.Deny;
        view.ProcessFailed += (_, _) => { live(false); Stop(); stopQuick(); };
        view.WebMessageReceived += Message;
        string config = JsonSerializer.Serialize(new { name = studio.Name, server = studio.Server, quickKey });
        await view.AddScriptToExecuteOnDocumentCreatedAsync("window.lensSync=Object.freeze(" + config + ");");
        view.Navigate(studio.Site + "/studio");
    }

    private void Resource(object? sender, CoreWebView2WebResourceRequestedEventArgs e)
    {
        var url = e.Request.Uri;
        if (url == studio.Server + "/api/health" ||
            url == "wss" + studio.Server[5..] + "/ws" || url.StartsWith("blob:" + studio.Site + "/")) return;
        if (files.TryGetValue(url, out var file))
        {
            var policy = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
                "img-src 'self' blob: data:; media-src blob:; frame-src 'none'; object-src 'none'; " +
                "connect-src " + studio.Server + " wss" + studio.Server[5..];
            e.Response = view.Environment.CreateWebResourceResponse(File.OpenRead(file), 200, "OK",
                $"Content-Type: {types[Path.GetExtension(file)]}\r\nCache-Control: no-store\r\nContent-Security-Policy: {policy}");
        }
        else e.Response = view.Environment.CreateWebResourceResponse(null, 403, "Forbidden", "");
    }

    private void Send(object data) => view.PostWebMessageAsJson(JsonSerializer.Serialize(data));

    private void Message(object? sender, CoreWebView2WebMessageReceivedEventArgs e)
    {
        if (!studio.IsPage(e.Source) || e.WebMessageAsJson.Length > 4096) return;
        try
        {
            using var doc = JsonDocument.Parse(e.WebMessageAsJson);
            var root = doc.RootElement;
            switch (root.GetProperty("type").GetString())
            {
                case "live": live(root.GetProperty("data").GetBoolean()); break;
                case "endQuick": stopQuick(); break;
                case "configure": configure(); break;
                case "devices": Send(new { type = "devices", devices = Cable.Devices() }); break;
                case "cameraOn":
                    var mode = root.GetProperty("data").GetString();
                    if (mode is "meet" or "windows") camera ??= new Camera(view, mode == "meet");
                    break;
                case "cameraOff": StopCamera(); Send(new { type = "cameraOff" }); break;
                case "frame" when camera != null: Send(new { type = "ack", reading = camera.Publish() }); break;
                case "micOn": mic ??= new Cable(root.GetProperty("data").GetString()!); break;
                case "micOff": StopMic(); Send(new { type = "micOff" }); break;
                case "pcm": mic?.Write(root.GetProperty("data").GetString()!); break;
                case "stop": Stop(); break;
            }
        }
        catch (Exception error)
        {
            Stop();
            Send(new { type = "micOff" });
            Send(new { type = "cameraOff" });
            var message = error.HResult == unchecked((int)0x80070005)
                ? "Windows denied access (80070005). Check device privacy for desktop apps and the LensSync installation."
                : $"Output stopped ({error.HResult:X8}). Check installation and device access.";
            Send(new { type = "error", message });
        }
    }

    private void StopMic() { var old = mic; mic = null; old?.Dispose(); }
    private void StopCamera() { var old = camera; camera = null; old?.Dispose(); }
    public void Stop()
    {
        try { StopMic(); }
        finally { StopCamera(); }
    }
    public void Dispose()
    {
        view.WebMessageReceived -= Message;
        view.WebResourceRequested -= Resource;
        Stop();
    }
}
