using Microsoft.Extensions.Hosting;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.DependencyInjection;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.WebSockets;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Channels;

namespace LensSync;

// One transient phone page and one authenticated signaling socket. The
// WebView2 studio, local recordings and native output never use this server.
public sealed class BrowserSession : IDisposable
{
    readonly Action<string> deliver;
    readonly string root;
    readonly string ticket = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))
        .TrimEnd('=').Replace('+','-').Replace('/','_');
    readonly CancellationTokenSource lifetime = new();
    readonly Channel<string> outbound = Channel.CreateBounded<string>(128);
    readonly SemaphoreSlim slots = new(6);
    readonly TaskCompletionSource<string> address = new(TaskCreationOptions.RunContinuationsAsynchronously);
    readonly object gate = new();
    WebApplication? app;
    Process? tunnel;
    volatile string? origin;
    long expires;
    int claimed, disposed;
    public BrowserSession(string root, Action<string> callback){
        this.root=root;
        deliver=callback;
    }

    public async Task<string> StartAsync(bool loopbackTest=false){
        var stop=lifetime.Token;
        var builder=WebApplication.CreateSlimBuilder(new WebApplicationOptions{ContentRootPath=root,Args=[]});
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(server=>{
            server.AddServerHeader=false;
            server.Limits.MaxRequestBodySize=0;
            server.Limits.MaxConcurrentConnections=48;
            server.Limits.MaxConcurrentUpgradedConnections=8;
            server.Listen(IPAddress.Loopback,0);
        });
        var host=app=builder.Build();
        host.UseWebSockets();
        host.Run(Serve);
        await host.StartAsync(stop).ConfigureAwait(false);
        var local=host.Urls.Single();
        if(loopbackTest)origin=local;
        else{
            var info=new ProcessStartInfo(Path.Combine(AppContext.BaseDirectory,"cloudflared.exe")){
                UseShellExecute=false,CreateNoWindow=true,RedirectStandardError=true,RedirectStandardOutput=true,
                WorkingDirectory=AppContext.BaseDirectory
            };
            foreach(var arg in new[]{"tunnel","--no-autoupdate","--protocol","http2","--url",local})info.ArgumentList.Add(arg);
            var child=new Process{StartInfo=info,EnableRaisingEvents=true};
            void Inspect(object sender,DataReceivedEventArgs e){
                if(e.Data==null)return;
                var match=Regex.Match(e.Data,@"https://[a-z0-9-]+\.trycloudflare\.com(?=\s|\||$)");
                if(match.Success)address.TrySetResult(match.Value);
            }
            child.ErrorDataReceived+=Inspect;
            child.OutputDataReceived+=Inspect;
            child.Exited+=(_,_)=>{
                if(!stop.IsCancellationRequested && !address.TrySetException(new IOException("Tunnel stopped")))
                    deliver("{\"type\":\"error\",\"reason\":\"tunnel\"}");
            };
            lock(gate){
                stop.ThrowIfCancellationRequested();
                child.Start();
                tunnel=child;
                child.BeginOutputReadLine();
                child.BeginErrorReadLine();
            }
            origin=await address.Task.WaitAsync(TimeSpan.FromSeconds(35),stop).ConfigureAwait(false);
        }
        if(!loopbackTest){
            // The helper announces its name before DNS and routing are ready.
            using var check=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}){Timeout=TimeSpan.FromSeconds(4)};
            var reachable=false;
            for(int attempt=0;attempt<8 && !reachable;attempt++){
                await Task.Delay(1000,stop).ConfigureAwait(false);
                try{
                    var health=await check.GetStringAsync(origin+"/api/health",stop).ConfigureAwait(false);
                    reachable=health=="{\"status\":\"ok\"}";
                }catch(HttpRequestException){}
                catch(TaskCanceledException) when(!stop.IsCancellationRequested){}
            }
            if(!reachable)throw new IOException("Phone endpoint unavailable");
        }
        expires=Environment.TickCount64+300000;
        _=Expire(stop);
        return origin+"/camera#"+ticket;
    }
    async Task Expire(CancellationToken stop){
        try{await Task.Delay(TimeSpan.FromMinutes(5),stop);}
        catch(OperationCanceledException){return;}
        if(Interlocked.CompareExchange(ref claimed,-1,0)==0){
            deliver("{\"type\":\"expired\"}");
            Dispose();
        }
    }

    async Task Serve(HttpContext ctx){
        var req=ctx.Request;
        var res=ctx.Response;
        res.Headers.CacheControl="no-store";
        res.Headers["Referrer-Policy"]="no-referrer";
        res.Headers["X-Content-Type-Options"]="nosniff";
        res.Headers["Content-Security-Policy"]="default-src 'self'; frame-ancestors 'none'; object-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' wss:";
        var path=req.Path.Value??"";
        if(req.Method!="GET" || req.QueryString.HasValue || origin==null){res.StatusCode=404;return;}
        if(path=="/api/health"){await res.WriteAsJsonAsync(new{status="ok"});return;}
        if(path=="/ws"){
            if(req.Headers.Origin.ToString()!=origin || !ctx.WebSockets.IsWebSocketRequest){res.StatusCode=403;return;}
            if(!slots.Wait(0)){res.StatusCode=429;return;}
            try{await Join(ctx);}finally{slots.Release();}
            return;
        }
        if(path=="/camera")path="/index.html";
        else if(!Regex.IsMatch(path,@"^/(assets|icons)/[a-zA-Z0-9_-]+\.(js|css|woff2|png|svg|ico)$") &&
                path!="/manifest.webmanifest" && path!="/pair.svg"){res.StatusCode=404;return;}
        var file=Path.Combine(root,path[1..]);
        if(!File.Exists(file)){res.StatusCode=404;return;}
        res.ContentType=Path.GetExtension(file) switch{
            ".html"=>"text/html; charset=utf-8",".js"=>"application/javascript",".css"=>"text/css",
            ".woff2"=>"font/woff2",".svg"=>"image/svg+xml",".png"=>"image/png",
            ".ico"=>"image/x-icon",_=>"application/manifest+json"
        };
        await res.SendFileAsync(file,ctx.RequestAborted);
    }

    static async Task<JsonElement> Read(WebSocket socket,byte[] memory,CancellationToken stop){
        int count=0;
        while(count<memory.Length){
            var frame=await socket.ReceiveAsync(memory.AsMemory(count),stop);
            if(frame.MessageType!=WebSocketMessageType.Text)throw new InvalidDataException();
            count+=frame.Count;
            if(frame.EndOfMessage)return JsonSerializer.Deserialize<JsonElement>(memory.AsSpan(0,count));
        }
        throw new InvalidDataException();
    }
    static ValueTask Write(WebSocket socket,string json,CancellationToken stop)=>
        socket.SendAsync(Encoding.UTF8.GetBytes(json).AsMemory(),WebSocketMessageType.Text,true,stop);
    async Task SendLoop(WebSocket socket,CancellationToken stop){
        await foreach(var message in outbound.Reader.ReadAllAsync(stop))
            await Write(socket,message,stop);
    }
    async Task Join(HttpContext ctx){
        using var socket=await ctx.WebSockets.AcceptWebSocketAsync();
        using var deadline=CancellationTokenSource.CreateLinkedTokenSource(lifetime.Token,ctx.RequestAborted);
        deadline.CancelAfter(10000);
        var stop=deadline.Token;
        var memory=new byte[65536];
        bool owner=false;
        try{
            var hello=await Read(socket,memory,stop);
            if(hello.GetProperty("type").GetString()!="join" || hello.GetProperty("ticket").GetString()!=ticket ||
               Environment.TickCount64>=expires || Interlocked.CompareExchange(ref claimed,1,0)!=0){
                await Write(socket,"{\"type\":\"expired\"}",stop);
                await socket.CloseOutputAsync(WebSocketCloseStatus.NormalClosure,"Expired",stop);
                return;
            }
            owner=true;
            deadline.CancelAfter(Timeout.Infinite);
            await Write(socket,"{\"type\":\"bound\",\"stun\":\"\"}",stop);
            deliver("{\"type\":\"ready\"}");
            await Write(socket,"{\"type\":\"ready\"}",stop);
            var writer=SendLoop(socket,stop);
            while(!stop.IsCancellationRequested){
                var read=Read(socket,memory,stop);
                if(await Task.WhenAny(writer,read)==writer){await writer;return;}
                var packet=await read;
                if(packet.GetProperty("type").GetString() is not ("offer" or "candidate" or "ice-failed"))return;
                deliver(packet.GetRawText());
            }
        }catch(Exception e) when(e is WebSocketException or IOException or KeyNotFoundException or
            InvalidOperationException or OperationCanceledException or JsonException or InvalidDataException){}
        finally{
            deadline.Cancel();
            if(owner&&!lifetime.IsCancellationRequested)deliver("{\"type\":\"ended\"}");
        }
    }
    public void Send(string packet){
        if(!outbound.Writer.TryWrite(packet))Dispose();
    }
    public void Dispose(){
        if(Interlocked.Exchange(ref disposed,1)!=0)return;
        lifetime.Cancel();
        outbound.Writer.TryComplete();
        lock(gate){
            if(tunnel!=null){
                try{if(!tunnel.HasExited)tunnel.Kill(true);}catch(InvalidOperationException){}
                tunnel.Dispose();
            }
        }
        if(app!=null)_=Shutdown(app);
    }
    static async Task Shutdown(WebApplication host){
        try{await host.StopAsync(TimeSpan.FromSeconds(2));}catch(OperationCanceledException){}
        await host.DisposeAsync();
    }
}
