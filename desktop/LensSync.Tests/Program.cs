using LensSync;
var origin = Origin.Parse("https://lenssync.example");
if (!Origin.Allows(origin,"https://lenssync.example/library")) throw new Exception();
foreach (var input in new[]{"http://lenssync.example","https://lenssync.example.evil","https://lenssync.example:9443","https://lenssync.example@evil.example"})
    if (Origin.Allows(origin,input)) throw new Exception(input);
Console.WriteLine("Origin checks passed");

var events = System.Threading.Channels.Channel.CreateUnbounded<string>();
using var session = new DirectSession(System.Net.IPAddress.Loopback,s=>events.Writer.TryWrite(s),0);
var code = session.Code.Split('|');
async Task<System.Net.Security.SslStream> Connect(string ticket){
    var client = new System.Net.Sockets.TcpClient();
    await client.ConnectAsync(System.Net.IPAddress.Loopback,session.Port);
    var tls = new System.Net.Security.SslStream(client.GetStream(),false,(_,cert,_,_) =>
        Convert.ToHexStringLower(System.Security.Cryptography.SHA256.HashData(cert!.GetRawCertData()))==code[2]);
    await tls.AuthenticateAsClientAsync("LensSync");
    await tls.WriteAsync(System.Text.Encoding.UTF8.GetBytes("{\"type\":\"join\",\"ticket\":\""+ticket+"\"}\n"));
    return tls;
}
using var deadline = new CancellationTokenSource(10000);
using(var wrong=await Connect("bad")){
    if(await wrong.ReadAsync(new byte[1],deadline.Token)!=0)throw new Exception("Invalid ticket");
}
using var good=await Connect(code[3]);
using var reader=new StreamReader(good);
if(await reader.ReadLineAsync(deadline.Token)!="{\"type\":\"ready\"}")throw new Exception("Handshake");
if(await events.Reader.ReadAsync(deadline.Token)!="{\"type\":\"ready\"}")throw new Exception("Missing ready");
await good.WriteAsync("{\"type\":\"offer\"}\n"u8.ToArray());
if(await events.Reader.ReadAsync(deadline.Token)!="{\"type\":\"offer\"}")throw new Exception("Offer");
session.Send("{\"type\":\"answer\"}");
if(await reader.ReadLineAsync(deadline.Token)!="{\"type\":\"answer\"}")throw new Exception("Answer");
Console.WriteLine("Pinned TLS, invalid ticket rejection and duplex signaling passed");
var key = new string('a',64);
var target=DirectSession.ParseInvite("LSP1|192.168.1.2|"+key);
using var reverse=new DirectSession(System.Net.IPAddress.Loopback, _=>{},0,target.Key);
var response=reverse.Response().Split('|');
var tag=new System.Security.Cryptography.HMACSHA256(Convert.FromHexString(key));
if(response[0]!="LSR1" || response[3]!=Convert.ToHexStringLower(tag.ComputeHash(
    System.Text.Encoding.ASCII.GetBytes(string.Join("|",response.Take(3))))))throw new Exception("Invalid response");
foreach(var candidate in new[]{"8.8.8.8","127.0.0.1","example.com","::1","192.168.0.1:80"}){
    try{DirectSession.ParseInvite("LSP1|"+candidate+"|"+key);throw new Exception("Bad address accepted");}
    catch(FormatException){}
}
Console.WriteLine("Phone QR address checks and authenticated response passed");
