using LensSync;
var origin = Origin.Parse("https://lenssync.example");
if (!Origin.Allows(origin,"https://lenssync.example/library")) throw new Exception();
foreach (var input in new[]{"http://lenssync.example","https://lenssync.example.evil","https://lenssync.example:9443","https://lenssync.example@evil.example"})
    if (Origin.Allows(origin,input)) throw new Exception(input);
Console.WriteLine("Origin checks passed");
