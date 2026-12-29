using LensSync;
using var host=new DirectSession(System.Net.IPAddress.Loopback,Console.WriteLine,0);
Console.WriteLine($"{host.Port} {host.Code}");
while(Console.ReadLine() is string packet)host.Send(packet);
