namespace LensSync.Core;

public sealed record Studio(string Site, string Server, string Name)
{
    public static string Origin(string input)
    {
        if (!Uri.TryCreate(input.Trim(), UriKind.Absolute, out var uri)
            || uri.Scheme != Uri.UriSchemeHttps || uri.UserInfo.Length > 0
            || uri.PathAndQuery != "/" || uri.Fragment.Length > 0 || uri.Port == 0
            || uri.HostNameType is not (UriHostNameType.Dns or UriHostNameType.IPv4 or UriHostNameType.IPv6)
            || !input.Trim().TrimEnd('/').Equals(uri.GetLeftPart(UriPartial.Authority), StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Use an HTTPS origin without a path, credentials or query.");
        return uri.GetLeftPart(UriPartial.Authority);
    }

    public static Studio Create(string site, string server, string name)
    {
        string origin = Origin(site);
        if (name.Trim().Length is 0 or > 48 || name.Any(char.IsControl))
            throw new ArgumentException("Enter a display name up to 48 characters.");
        return new(origin, string.IsNullOrWhiteSpace(server) ? origin : Origin(server), name.Trim());
    }

    public bool IsPage(string source) =>
        source == Site + "/studio" || source == Site + "/library";
}

// Bound both buffering and staleness. No file or fallback to a previous session.
public sealed class LatestFrame
{
    public const int Bytes = 1280 * 720 * 4;
    private readonly byte[] rgba = new byte[Bytes];
    private readonly object gate = new();
    private long? timestamp;

    public void Publish(ReadOnlySpan<byte> frame, long now)
    {
        if (frame.Length != Bytes) throw new ArgumentException("Invalid RGBA frame");
        lock (gate)
        {
            frame.CopyTo(rgba);
            timestamp = now;
        }
    }

    public bool CopyTo(Span<byte> output, long now)
    {
        lock (gate)
        {
            bool fresh = timestamp is long at && now - at is >= 0 and <= 500;
            if (fresh) rgba.CopyTo(output);
            else output.Clear();
            return fresh;
        }
    }
}
