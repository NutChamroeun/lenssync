using ControlBase = System.Windows.Controls.Control;
using System.IO;
using System.IO.MemoryMappedFiles;
using System.Reflection;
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
    Uri? origin;

    [STAThread]
    static void Main() => new System.Windows.Application().Run(new Studio());

    Studio()
    {
        Title = "LensSync Desktop";
        Width = 1180; Height = 830; MinWidth = 800; MinHeight = 560;
        Directory.CreateDirectory(folder);
        string config = Path.Combine(folder,"origin.txt");
        var root = new DockPanel();
        var bar = new StackPanel { Orientation = System.Windows.Controls.Orientation.Horizontal, Margin = new Thickness(8) };
        var address = new TextBox { Width = 260, Text = File.Exists(config) ? File.ReadAllText(config) : "https://", Padding = new Thickness(6) };
        var connect = new Button { Content = "Open studio" };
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
        DockPanel.SetDock(bar,Dock.Top);
        root.Children.Add(bar); root.Children.Add(view); Content = root;
        tray.DoubleClick += (_,_) => { Show(); WindowState = WindowState.Normal; Activate(); };
        tray.ContextMenuStrip.Items.Add("Show LensSync", null, (_,_)=>{ Show(); WindowState=WindowState.Normal; });
        tray.ContextMenuStrip.Items.Add("Exit",null,(_,_)=>Close());
        StateChanged += (_,_)=>{ if(WindowState==WindowState.Minimized) Hide(); };
        Closed += (_,_)=>{ Stop(); tray.Dispose(); view.Dispose(); };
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
            try {
                origin = Origin.Parse(address.Text);
                File.WriteAllText(config,origin.AbsoluteUri);
                view.CoreWebView2.Navigate(origin+"?studio");
            } catch(Exception ex){ System.Windows.MessageBox.Show(ex.Message); }
        };
        Loaded += async (_,_)=>{
            try {
                await view.EnsureCoreWebView2Async(await CoreWebView2Environment.CreateAsync(null,Path.Combine(folder,"profile")));
                var core=view.CoreWebView2;
                core.NewWindowRequested += (_,e)=>e.Handled=true;
                core.NavigationStarting += (_,e)=>{
                    if(origin==null || !Origin.Allows(origin,e.Uri)){e.Cancel=true;return;}
                    Stop(); toggle.IsEnabled=cable.IsEnabled=false;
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
                    if(writer==null || buffer==null || origin==null || !Origin.Allows(origin,e.Source) || e.WebMessageAsJson!="\"frame\"") return;
                    using var input=buffer.OpenStream();
                    input.ReadExactly(frame);
                    writer.Write(0,0L);
                    writer.WriteArray(8,frame,0,Bytes);
                    writer.Write(0,Environment.TickCount64);
                    core.PostWebMessageAsString("next");
                };
                if(File.Exists(config)) connect.RaiseEvent(new RoutedEventArgs(Button.ClickEvent));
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
