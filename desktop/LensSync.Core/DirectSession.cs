using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Security;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.Json;
using System.Threading.Channels;

namespace LensSync;

public sealed class DirectSession : IDisposable
{
    readonly CancellationTokenSource lifetime = new();
    readonly TcpListener listener;
    readonly X509Certificate2 identity;
    readonly Action<string> deliver;
    readonly Channel<string> outgoing = Channel.CreateBounded<string>(128);
    readonly string secret = Convert.ToHexStringLower(RandomNumberGenerator.GetBytes(32));
    readonly long expires = Environment.TickCount64 + 300000;
    int claimed, stopped;
    public string Code { get; }
    static bool Private(IPAddress ip) => ip.AddressFamily == AddressFamily.InterNetwork &&
        ip.GetAddressBytes() is [10, ..] or [192,168,..] or [172,>=16 and <=31,..];

    public static IPAddress[] Addresses() => NetworkInterface.GetAllNetworkInterfaces()
        .Where(n=>n.OperationalStatus==OperationalStatus.Up)
        .OrderBy(n=>n.NetworkInterfaceType==NetworkInterfaceType.Wireless80211?0:1)
        .SelectMany(n=>n.GetIPProperties().UnicastAddresses)
        .Select(a=>a.Address).Where(Private).Distinct().ToArray();

    public static (IPAddress Address,string Key) ParseInvite(string invite){
        var parts=invite.Split('|');
        if(parts.Length!=3 || parts[0]!="LSP1" || !IPAddress.TryParse(parts[1],out var ip)
            || !Private(ip) || ip.ToString()!=parts[1] || parts[2].Length!=64
            || !parts[2].All(char.IsAsciiHexDigit)) throw new FormatException("Invalid phone code");
        return (ip,parts[2]);
    }

    public string Response(){
        var fields=Code.Split('|');
        var body=$"LSR1|{fields[1]}|{fields[2]}";
        var tag=HMACSHA256.HashData(Convert.FromHexString(secret),Encoding.ASCII.GetBytes(body));
        return body+"|"+Convert.ToHexStringLower(tag);
    }
    public async Task Invite(IPAddress phone){
        var message=Encoding.ASCII.GetBytes(Response());
        using var sender=new UdpClient(new IPEndPoint(IPAddress.Parse(Code.Split('|')[1]),0));
        for(int i=0;i<3;i++){
            await sender.SendAsync(message,new IPEndPoint(phone,47330),lifetime.Token);
            await Task.Delay(300,lifetime.Token);
        }
    }
    public DirectSession(IPAddress ip, Action<string> callback, int port=47329, string? inviteKey=null)
    {
        deliver=callback;
        if(inviteKey!=null)secret=inviteKey;
        using var key=RSA.Create(2048);
        var req=new CertificateRequest("CN=LensSync",key,HashAlgorithmName.SHA256,RSASignaturePadding.Pkcs1);
        using var cert=req.CreateSelfSigned(DateTimeOffset.UtcNow.AddMinutes(-5),DateTimeOffset.UtcNow.AddDays(1));
        identity=X509CertificateLoader.LoadPkcs12(cert.Export(X509ContentType.Pfx),null);
        Code=$"LS1|{ip}|{Convert.ToHexStringLower(SHA256.HashData(identity.RawData))}|{secret}";
        listener=new TcpListener(ip,port);
        try {listener.Start(8);} catch {identity.Dispose();throw;}
        _=Accept(lifetime.Token);
    }
    public int Port=>((IPEndPoint)listener.LocalEndpoint).Port;
    public void Send(string message)
    {
        if(message.Length>65536 || !outgoing.Writer.TryWrite(message)) Dispose();
    }
    async Task Accept(CancellationToken stop)
    {
        var slots=new SemaphoreSlim(6);
        try{
            while(!stop.IsCancellationRequested && Volatile.Read(ref claimed)==0){
                await slots.WaitAsync(stop).ConfigureAwait(false);
                var client=await listener.AcceptTcpClientAsync(stop).ConfigureAwait(false);
                _=Handle(client,slots,stop);
            }
        }catch(Exception) when(stop.IsCancellationRequested || Volatile.Read(ref claimed)!=0){}
        catch(Exception){deliver("{\"type\":\"ended\"}");}
    }
    static async Task<string> Read(StreamReader reader,CancellationToken stop)
    {
        var line=new StringBuilder();
        var one=new char[1];
        while(line.Length<65536){
            if(await reader.ReadAsync(one.AsMemory(),stop)==0)throw new EndOfStreamException();
            if(one[0]=='\n')return line.ToString();
            line.Append(one[0]);
        }
        throw new InvalidDataException();
    }
    async Task Write(SslStream tls,CancellationToken stop)
    {
        await foreach(var message in outgoing.Reader.ReadAllAsync(stop))
            await tls.WriteAsync(Encoding.UTF8.GetBytes(message+"\n"),stop);
    }
    async Task Handle(TcpClient client,SemaphoreSlim slots,CancellationToken stop)
    {
        bool owner=false;
        using(client)
        using(var tls=new SslStream(client.GetStream()))
        using(var timeout=CancellationTokenSource.CreateLinkedTokenSource(stop))
        try{
            client.NoDelay=true;
            timeout.CancelAfter(10000);
            await tls.AuthenticateAsServerAsync(new SslServerAuthenticationOptions{ServerCertificate=identity},timeout.Token);
            using var reader=new StreamReader(tls,new UTF8Encoding(false,true),false,4096,true);
            using var hello=JsonDocument.Parse(await Read(reader,timeout.Token));
            var body=hello.RootElement;
            if(body.GetProperty("type").GetString()!="join" || body.GetProperty("ticket").GetString()!=secret ||
               Environment.TickCount64>=expires || Interlocked.CompareExchange(ref claimed,1,0)!=0) return;
            owner=true;
            listener.Stop();
            timeout.CancelAfter(Timeout.Infinite);
            deliver("{\"type\":\"ready\"}");
            Send("{\"type\":\"ready\"}");
            var writer=Write(tls,stop);
            while(!stop.IsCancellationRequested){
                var read=Read(reader,stop);
                if(await Task.WhenAny(read,writer)==writer){await writer;return;}
                using var packet=JsonDocument.Parse(await read);
                var type=packet.RootElement.GetProperty("type").GetString();
                if(type is not ("offer" or "candidate"))return;
                deliver(packet.RootElement.GetRawText());
            }
        }catch(Exception e) when(e is IOException or System.Security.Authentication.AuthenticationException or
            OperationCanceledException or JsonException or KeyNotFoundException or InvalidOperationException or SocketException or InvalidDataException){}
        finally{
            slots.Release();
            if(owner&&!stop.IsCancellationRequested){deliver("{\"type\":\"ended\"}");Dispose();}
        }
    }
    public void Dispose(){
        if(Interlocked.Exchange(ref stopped,1)!=0)return;
        lifetime.Cancel();listener.Stop();outgoing.Writer.TryComplete();identity.Dispose();
    }
}
