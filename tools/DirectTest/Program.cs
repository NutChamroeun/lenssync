using LensSync;
if(args.Length==2 && args[0]=="--check-tunnel"){
    using var gateway=new BrowserSession(Path.GetFullPath(args[1]),_=>{});
    var link=new Uri(await gateway.StartAsync());
    using var limit=new CancellationTokenSource(15000);
    using var http=new HttpClient();
    var html=await http.GetStringAsync(link.GetLeftPart(UriPartial.Path),limit.Token);
    if(!html.Contains("<title>LensSync"))throw new Exception("Missing camera page");
    using var ws=new System.Net.WebSockets.ClientWebSocket();
    ws.Options.SetRequestHeader("Origin",link.GetLeftPart(UriPartial.Authority));
    await ws.ConnectAsync(new Uri("wss://"+link.Host+"/ws"),limit.Token);
    var join=System.Text.Json.JsonSerializer.SerializeToUtf8Bytes(new{type="join",ticket=link.Fragment[1..]});
    await ws.SendAsync(join.AsMemory(),System.Net.WebSockets.WebSocketMessageType.Text,true,limit.Token);
    var bytes=new byte[1024];
    var result=await ws.ReceiveAsync(bytes.AsMemory(),limit.Token);
    if(!System.Text.Encoding.UTF8.GetString(bytes,0,result.Count).Contains("bound"))throw new Exception("Missing bound");
    Console.WriteLine("Temporary HTTPS phone page and WSS authentication verified");
    return;
}
if(args.Length==1){
    using var browser=new BrowserSession(Path.GetFullPath(args[0]),Console.WriteLine);
    Console.WriteLine(await browser.StartAsync(loopbackTest:true));
    while(Console.ReadLine() is string line)browser.Send(line);
    return;
}
using var host=new DirectSession(System.Net.IPAddress.Loopback,Console.WriteLine,0);
Console.WriteLine($"{host.Port} {host.Code}");
while(Console.ReadLine() is string packet)host.Send(packet);
