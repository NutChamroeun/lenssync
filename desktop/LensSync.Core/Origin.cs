namespace LensSync;
public static class Origin
{
    public static Uri Parse(string input)
    {
        var uri = new Uri(input, UriKind.Absolute);
        if (uri.Scheme != "https" || uri.UserInfo != "" || uri.PathAndQuery != "/" || uri.Fragment != "")
            throw new ArgumentException("Enter your LensSync HTTPS origin only.");
        return uri;
    }
    public static bool Allows(Uri origin, string target) =>
        Uri.TryCreate(target, UriKind.Absolute, out var uri) &&
        uri.Scheme == "https" && uri.UserInfo == "" && uri.Authority == origin.Authority;
}
