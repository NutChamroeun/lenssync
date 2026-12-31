using System;
using System.IO;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows;
using LensSync.Core;
using LensSync.WebRTC;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Microsoft.Win32;
using Forms = System.Windows.Forms;

namespace LensSync.Desktop;

public partial class MainWindow : Window
{
    private const string Startup = @"Software\Microsoft\Windows\CurrentVersion\Run";
    private static readonly string Folder = Path.Combine(Environment.GetFolderPath(
        Environment.SpecialFolder.LocalApplicationData), "LensSync");
    private static readonly string Config = Path.Combine(Folder, "studio.json");
    private readonly Forms.NotifyIcon tray = new();
    private Receiver? receiver;
    private WebView2? web;
    private Studio? current;
    private QuickSession? quick;
    private WindowState previousState;
    private bool fullScreen;

    private void Live(bool active)
    {
        tray.Text = active ? "LensSync Desktop • LIVE" : "LensSync Desktop";
        Title = !active && receiver != null ? "Camera Studio - LensSync Desktop" : tray.Text;
    }

    private void FullScreen(bool enter)
    {
        if (enter == fullScreen) return;
        fullScreen = enter;
        if (enter)
        {
            previousState = WindowState;
            WindowState = WindowState.Normal;
            WindowStyle = WindowStyle.None;
            ResizeMode = ResizeMode.NoResize;
            WindowState = WindowState.Maximized;
        }
        else
        {
            WindowStyle = WindowStyle.SingleBorderWindow;
            ResizeMode = ResizeMode.CanResize;
            WindowState = previousState;
        }
    }

    public MainWindow()
    {
        InitializeComponent();
        tray.Icon = System.Drawing.Icon.ExtractAssociatedIcon(Environment.ProcessPath!);
        tray.Text = "LensSync Desktop";
        tray.ContextMenuStrip = new Forms.ContextMenuStrip();
        tray.ContextMenuStrip.Items.Add("Open studio", null, (_, _) => Restore());
        tray.ContextMenuStrip.Items.Add("Disconnect and quit", null, (_, _) => Close());
        tray.DoubleClick += (_, _) => Restore();
        tray.Visible = true;
        StateChanged += (_, _) => { if (WindowState == WindowState.Minimized) Hide(); };
        Closed += (_, _) => { CloseStudio(); tray.Dispose(); };
        Loaded += async (_, _) =>
        {
            try
            {
                using var key = Registry.CurrentUser.OpenSubKey(Startup);
                AutoStart.IsChecked = key?.GetValue("LensSync") != null;
                if (!File.Exists(Config)) return;
                var saved = JsonSerializer.Deserialize<Studio>(File.ReadAllText(Config))!;
                Advanced.IsExpanded = true;
                Site.Text = saved.Site;
                Server.Text = saved.Server;
                DisplayName.Text = saved.Name;
                await Connect(Studio.Create(saved.Site, saved.Server, saved.Name));
            }
            catch (Exception e) { Status.Text = e.Message; }
        };
    }

    private void Restore()
    {
        Show();
        WindowState = fullScreen ? WindowState.Maximized : WindowState.Normal;
        Activate();
    }

    private void Configure()
    {
        Browser.Visibility = Visibility.Collapsed;
        Setup.Visibility = Cancel.Visibility = Visibility.Visible;
        Status.Text = "Opening a new session will disconnect the current phone.";
    }

    private void Return(object sender, RoutedEventArgs e)
    {
        Setup.Visibility = Visibility.Collapsed;
        Browser.Visibility = Visibility.Visible;
    }

    private async void Save(object sender, RoutedEventArgs e)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(Site.Text))
            {
                Status.Text = "Enter a compatible HTTPS LensSync website, or select Show phone QR code above.";
                Site.Focus();
                return;
            }
            var studio = Studio.Create(Site.Text, Server.Text, DisplayName.Text);
            Directory.CreateDirectory(Folder);
            File.WriteAllText(Config, JsonSerializer.Serialize(studio));
            using var key = Registry.CurrentUser.CreateSubKey(Startup);
            if (AutoStart.IsChecked == true) key.SetValue("LensSync", $"\"{Environment.ProcessPath}\"");
            else key.DeleteValue("LensSync", false);
            if (studio == current) Return(sender, e);
            else await Connect(studio);
        }
        catch (Exception error) { Status.Text = error.Message; }
    }

    private void EndQuick()
    {
        var session = quick;
        quick = null;
        session?.Dispose();
    }

    private async void StartQuick(object sender, RoutedEventArgs e)
    {
        try
        {
            var name = Studio.Create(QuickSession.Site, "", DisplayName.Text).Name;
            CloseStudio();
            Cancel.Visibility = Visibility.Collapsed;
            Quick.IsEnabled = Open.IsEnabled = false;
            Status.Text = "Starting a temporary link… This can take a minute.";
            var session = quick = new QuickSession();
            session.Lost += () => Dispatcher.InvokeAsync(() => {
                if (quick != session) return;
                CloseStudio();
                Setup.Visibility = Visibility.Visible;
                Status.Text = "Temporary link closed. Try again or use your own website.";
            });
            var studio = await session.OpenAsync(name);
            if (quick == session) await Connect(studio, true);
        }
        catch (Exception error)
        {
            EndQuick();
            Status.Text = error is TimeoutException
                ? "Cloudflare could not create a link. Check your internet connection or use your website."
                : error.Message;
        }
        finally { Quick.IsEnabled = Open.IsEnabled = true; }
    }

    private async Task Connect(Studio studio, bool temporary = false)
    {
        Quick.IsEnabled = Open.IsEnabled = false;
        try
        {
            if (!temporary) CloseStudio();
            Cancel.Visibility = Visibility.Collapsed;
            Status.Text = "Opening Camera Studio…";
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Folder, "WebView"));
            if (temporary && quick == null) return;
            web = new WebView2();
            Browser.Content = web;
            await web.EnsureCoreWebView2Async(env);
            var core = web.CoreWebView2;
            core.ContainsFullScreenElementChanged += (_, _) => FullScreen(core.ContainsFullScreenElement);
            receiver = new Receiver(core, studio, Configure, Live, quick?.Key, EndQuick);
            await receiver.Open();
            current = studio;
            Browser.Visibility = Visibility.Visible;
            Setup.Visibility = Visibility.Collapsed;
        }
        catch (WebView2RuntimeNotFoundException)
        {
            CloseStudio();
            Status.Text = "Install Microsoft Edge WebView2 Evergreen Runtime, then reopen LensSync.";
        }
        catch { CloseStudio(); throw; }
        finally { Quick.IsEnabled = Open.IsEnabled = true; }
    }

    private void CloseStudio()
    {
        EndQuick();
        FullScreen(false);
        current = null;
        receiver?.Dispose();
        receiver = null;
        Live(false);
        web?.Dispose();
        web = null;
        Browser.Content = null;
    }
}
