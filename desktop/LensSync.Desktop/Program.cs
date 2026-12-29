using ControlBase = System.Windows.Controls.Control;
using System.IO;
using System.IO.MemoryMappedFiles;
using System.Reflection;
using System.Text.Json;
using System.Net;
using System.Windows;
using System.Windows.Controls;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Microsoft.Win32;
using Forms = System.Windows.Forms;
using Button = System.Windows.Controls.Button;
using TextBox = System.Windows.Controls.TextBox;

namespace LensSync;

class Studio : Window
{
    const int Bytes = 1280 * 720 * 4;
    readonly WebView2 view = new();
    readonly Button toggle = new() { Content = "Start virtual camera", IsEnabled = false };
    readonly Forms.NotifyIcon tray = new() {
        Icon = System.Drawing.Icon.ExtractAssociatedIcon(Environment.ProcessPath!),
        Text = "LensSync Desktop", Visible = true, ContextMenuStrip = new()
    };
    readonly string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"LensSync");
    readonly byte[] frame = new byte[Bytes];
    CoreWebView2SharedBuffer? buffer;
    MemoryMappedFile? output;
    MemoryMappedViewAccessor? writer;
    readonly Uri origin = new("https://studio.lenssync.invalid/");
    DirectSession? direct;
    BrowserSession? browser;
    bool started;
    string? sessionId;
    void Disconnect(){
        started=false;
        browser?.Dispose();
        browser=null;
        direct?.Dispose();
        direct=null;
        sessionId=null;
        Stop();
    }
    async void Signal(string json, IPAddress? address){
        using var doc=JsonDocument.Parse(json);
        if(doc.RootElement.ValueKind!=JsonValueKind.Object || !doc.RootElement.TryGetProperty("direct",out var key))return;
        var id=key.GetString();
        if(!Guid.TryParse(id,out _))return;
        var packet=doc.RootElement.GetProperty("packet");
        var type=packet.GetProperty("type").GetString();
        if(type=="create"){
            Disconnect();
            sessionId=id;
            void Reply(object response){
                if(id==sessionId)view.CoreWebView2.PostWebMessageAsJson(JsonSerializer.Serialize(new{direct=id,packet=response}));
            }
            bool web=packet.TryGetProperty("browser",out var mode) && mode.ValueKind==JsonValueKind.True;
            try{
                if(web){
                    browser=new BrowserSession(Path.Combine(AppContext.BaseDirectory,"Studio"),
                        raw=>Dispatcher.InvokeAsync(()=>Reply(JsonSerializer.Deserialize<JsonElement>(raw))));
                    var url=await browser.StartAsync();
                    Reply(new{type="session",ticket=url,ttl=300000,stun=""});
                    return;
                }
                if(address==null)throw new IOException();
                var invite=packet.TryGetProperty("invite",out var input)?input.GetString():null;
                var target=invite==null?default:DirectSession.ParseInvite(invite);
                direct=new DirectSession(address,raw=>Dispatcher.InvokeAsync(()=>Reply(JsonSerializer.Deserialize<JsonElement>(raw))),inviteKey:target.Key);
                if(invite!=null){
                    Reply(new{type="invited"});
                    await direct.Invite(target.Address);
                    return;
                }
                Reply(new{type="session",ticket=direct.Code,ttl=300000,stun=""});
            }catch(Exception){Reply(new{type="error",reason=web?"tunnel":"lan"});}
        }else if(id==sessionId){
            if(type is "leave" or "ice-failed") Disconnect();
            else if(type=="playing" && !started && toggle.IsEnabled){
                started=true;
                if(output==null)toggle.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
            }
            else if(type is "answer" or "candidate" or "restart"){
                browser?.Send(packet.GetRawText());
                direct?.Send(packet.GetRawText());
            }
        }
    }

    [STAThread]
    static void Main() => new System.Windows.Application().Run(new Studio());

    Studio()
    {
        Title = "LensSync Desktop";
        Width = 1180; Height = 900; MinWidth = 800; MinHeight = 560;
        Directory.CreateDirectory(folder);

        var root = new DockPanel();
        var bar = new System.Windows.Controls.WrapPanel { Margin = new Thickness(8) };
        var address = new System.Windows.Controls.ComboBox { Width=155, ItemsSource=DirectSession.Addresses(),SelectedIndex=0 };
        var connect = new Button { Content = "Refresh Wi-Fi" };
        var cable = new Button { Content = "Route microphone", IsEnabled = false };
        var startup = new System.Windows.Controls.CheckBox { Content = "Launch on startup", VerticalAlignment = VerticalAlignment.Center };
        using var run = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run");
        startup.IsChecked = run.GetValue("LensSync") != null;
        startup.Click += (_,_) => {
            using var key = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run");
            if (startup.IsChecked == true) key.SetValue("LensSync", $"\"{Environment.ProcessPath}\"");
            else key.DeleteValue("LensSync", false);
        };
        foreach (ControlBase item in new ControlBase[]{ address,connect,toggle,cable,startup }) {
            item.Margin = new Thickness(4);
            item.Padding = new Thickness(8);
            bar.Children.Add(item);
        }
        bar.Background=System.Windows.Media.Brushes.MidnightBlue;
        root.Background=bar.Background;
        startup.Foreground=System.Windows.Media.Brushes.White;
        foreach(var button in new[]{toggle,cable,connect}){
            button.Background=new System.Windows.Media.SolidColorBrush(System.Windows.Media.Color.FromRgb(48,81,214));
            button.Foreground=System.Windows.Media.Brushes.White;
            button.BorderThickness=new Thickness(0);
            button.FontWeight=FontWeights.SemiBold;
            button.Cursor=System.Windows.Input.Cursors.Hand;
        }
        DockPanel.SetDock(bar,Dock.Top);
        root.Children.Add(bar); root.Children.Add(view); Content = root;
        tray.DoubleClick += (_,_) => { Show(); WindowState = WindowState.Normal; Activate(); };
        tray.ContextMenuStrip.Items.Add("Show LensSync", null, (_,_)=>{ Show(); WindowState=WindowState.Normal; });
        tray.ContextMenuStrip.Items.Add("Exit",null,(_,_)=>Close());
        StateChanged += (_,_)=>{ if(WindowState==WindowState.Minimized) Hide(); };
        Closed += (_,_)=>{ Disconnect(); tray.Dispose(); view.Dispose(); };
        toggle.Click += (_,_)=>{
            if(output!=null){ Stop(); return; }
            try {
                output=MemoryMappedFile.CreateNew(@"Local\LensSync.RGBA.v1",Bytes+8);
                writer=output.CreateViewAccessor();
                buffer=view.CoreWebView2.Environment.CreateSharedBuffer(Bytes);
                view.CoreWebView2.PostSharedBufferToScript(buffer,CoreWebView2SharedBufferAccess.ReadWrite,"{}");
                toggle.Content="Stop virtual camera";
                tray.Text="LensSync • Camera output enabled";
            } catch(Exception ex){ Stop(); System.Windows.MessageBox.Show(ex.Message); }
        };
        cable.Click += async (_,_) => await view.ExecuteScriptAsync("window.routeLensSyncAudio()");
        connect.Click += (_,_)=>{
            address.ItemsSource=DirectSession.Addresses();
            address.SelectedIndex=0;
            view.CoreWebView2?.Navigate(origin+"index.html?studio");
        };
        address.SelectionChanged += (_,_)=>{
            if(address.SelectedIndex>=0)view.CoreWebView2?.Navigate(origin+"index.html?studio");
        };
        Loaded += async (_,_)=>{
            try {
                await view.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null,Path.Combine(folder,"profile")));
                var core=view.CoreWebView2;
                core.SetVirtualHostNameToFolderMapping(origin.Host,Path.Combine(AppContext.BaseDirectory,"Studio"),CoreWebView2HostResourceAccessKind.Deny);
                core.NewWindowRequested += (_,e)=>e.Handled=true;
                core.NavigationStarting += (_,e)=>{
                    if(origin==null || !Origin.Allows(origin,e.Uri)){e.Cancel=true;return;}
                    Disconnect(); toggle.IsEnabled=cable.IsEnabled=false;
                };
                core.NavigationCompleted += async (_,e)=>{
                    if(!e.IsSuccess || origin==null || !Origin.Allows(origin,core.Source)) return;
                    foreach(var file in new[]{"output.js","route.js"}){
                        using var reader=new StreamReader(Assembly.GetExecutingAssembly().GetManifestResourceStream(file)!);
                        await core.ExecuteScriptAsync(reader.ReadToEnd());
                    }
                    toggle.IsEnabled=cable.IsEnabled=true;
                };
                core.WebMessageReceived += (_,e)=>{
                    if(!Origin.Allows(origin,e.Source))return;
                    if(e.WebMessageAsJson!="\"frame\""){
                        Signal(e.WebMessageAsJson,address.SelectedItem as IPAddress);
                        return;
                    }
                    if(writer==null || buffer==null)return;
                    using var input=buffer.OpenStream();
                    input.ReadExactly(frame);
                    writer.Write(0,0L);
                    writer.WriteArray(8,frame,0,Bytes);
                    writer.Write(0,Environment.TickCount64);
                    core.PostWebMessageAsString("next");
                };
                core.Navigate(origin+"index.html?studio");
            } catch(Exception ex){System.Windows.MessageBox.Show("Check WebView2 Runtime. "+ex.Message);}
        };
    }

    void Stop(){
        if(buffer!=null) view.CoreWebView2.PostWebMessageAsString("stop");
        buffer?.Dispose(); buffer=null;
        writer?.Write(0,0L);
        writer?.Dispose(); writer=null;
        output?.Dispose(); output=null;
        toggle.Content="Start virtual camera"; tray.Text="LensSync Desktop";
    }
}
