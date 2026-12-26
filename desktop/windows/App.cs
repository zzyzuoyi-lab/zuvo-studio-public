using System;
using System.IO;
using System.Text;
using System.Drawing;
using System.Windows.Forms;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Globalization;
using System.Security.Cryptography;

[assembly: System.Reflection.AssemblyTitle("Zuvo Studio")]
[assembly: System.Reflection.AssemblyProduct("Zuvo Studio")]
[assembly: System.Reflection.AssemblyVersion("1.3.2.0")]

class Studio : Form {
    // Portable packages put the WebView host in runtime/ and expose the
    // Node launcher beside Workspace. Installed copies retain the old layout.
    static readonly string HostFolder = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Root = File.Exists(Path.Combine(HostFolder,"portable.host"))
        ? Path.GetFullPath(Path.Combine(HostFolder,"..")) : HostFolder;
    static readonly string App = Path.Combine(Root, "app");
    static readonly string Home = Path.Combine(Root, "Workspace");
    static readonly bool Chinese = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName=="zh";
    static string Tr(string cn,string en) { return Chinese ? cn : en; }
    static Process service;
    static bool hosted;
    static CoreWebView2Environment runtime;
    static Uri origin;
    static readonly Color Graphite=Color.FromArgb(26,26,28);
    // On some Windows installations the identical Node runtime under Program
    // Files can open the user's existing Codex profile while a portable copy
    // cannot. Do not search the working directory or accept a different build.
    static string ServiceRuntime() {
        string bundled=Path.Combine(App,"node.exe");
        string folder=Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        if(String.IsNullOrEmpty(folder))return bundled;
        string installed=Path.Combine(folder,"nodejs","node.exe");
        try {
            if(!File.Exists(installed)||new FileInfo(installed).Length!=new FileInfo(bundled).Length)return bundled;
            using(var hash=SHA256.Create())
            using(var first=File.OpenRead(installed))
            using(var second=File.OpenRead(bundled)){
                if(Convert.ToBase64String(hash.ComputeHash(first))==Convert.ToBase64String(hash.ComputeHash(second)))return installed;
            }
        }catch(IOException){}catch(UnauthorizedAccessException){}
        return bundled;
    }
    readonly WebView2 view=new WebView2();
    readonly bool presentation;
    bool quitting, checking, full;
    FormWindowState previous;
    Rectangle normal;
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr hwnd, int key, ref int value, int size);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr value);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr hwnd,uint command);
    [DllImport("user32.dll",EntryPoint="GetWindowLongW")] static extern int GetWindowLong(IntPtr hwnd,int index);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr hwnd,IntPtr after,int x,int y,int width,int height,uint flags);
    [DllImport("user32.dll")] static extern bool ShowWindowAsync(IntPtr window, int command);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);

    const string InstallKey=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\Zuvo Studio";
    // The 64-bit host also owns registration. Never remove a different copy's entry.
    static int Registration(string action, string language) {
        try {
            string here=Path.GetDirectoryName(Application.ExecutablePath);
            var hive=Microsoft.Win32.Registry.CurrentUser;
            if(action=="--unregister") {
                using(var prior=hive.OpenSubKey(InstallKey)) {
                    if(prior==null||!String.Equals(prior.GetValue("InstallLocation") as string,here,StringComparison.OrdinalIgnoreCase))return 0;
                }
                hive.DeleteSubKey(InstallKey,false);
                return 0;
            }
            string uninstaller=Path.Combine(here,"Uninstall.exe");
            if(!File.Exists(uninstaller)||!File.Exists(Path.Combine(App,"desktop","windows","host.mjs")))return 24;
            using(var record=hive.CreateSubKey(InstallKey)) {
                record.SetValue("DisplayName","Zuvo Studio");
                record.SetValue("DisplayVersion","1.3.2");
                record.SetValue("InstallLocation",here);
                record.SetValue("DisplayIcon",Application.ExecutablePath);
                record.SetValue("Publisher","Zuvo Studio");
                record.SetValue("UninstallString","\""+uninstaller+"\"");
                record.SetValue("NoModify",1);
                record.SetValue("NoRepair",1);
                record.SetValue("Language",language=="2052"?2052:1033);
                record.Flush();
            }
            using(var check=hive.OpenSubKey(InstallKey))
                return check!=null&&here==check.GetValue("InstallLocation") as string?0:23;
        }catch{return 23;}
    }
    [STAThread] static void Main(string[] args) {
        if(args.Length>0&&(args[0]=="--register"||args[0]=="--unregister")){
            Environment.ExitCode=Registration(args[0],args.Length>1?args[1]:"");
            return;
        }
        // A direct EXE launch must use the same service-first entry as the
        // installed shortcut. Only the host may create the WebView window.
        if(args.Length==0) {
            try {
                var psi=new ProcessStartInfo(ServiceRuntime(), "desktop/windows/launch.mjs"){
                    WorkingDirectory=App, UseShellExecute=false, CreateNoWindow=true
                };
                foreach(var k in new[]{"NODE_OPTIONS","NODE_PATH","NODE_COMPILE_CACHE","ELECTRON_RUN_AS_NODE"})
                    psi.EnvironmentVariables.Remove(k);
                using(var child=Process.Start(psi)) { }
            } catch (Exception error) {
                MessageBox.Show(error.Message, "Zuvo Studio", MessageBoxButtons.OK, MessageBoxIcon.Error);
                Environment.ExitCode=1;
            }
            return;
        }
        if(args.Length!=1 || (args[0]!="--workspace-service" && args[0]!="--activate")) {
            Environment.ExitCode=2;
            return;
        }
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch {}
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        hosted=args.Length==1&&args[0]=="--workspace-service";
        bool first;
        using(var gate=new Mutex(true, @"Local\Zuvo.Studio.Desktop.1", out first)){
          if(!first) {
             foreach(var other in Process.GetProcessesByName(Process.GetCurrentProcess().ProcessName)){
                try {
                    if(other.Id==Process.GetCurrentProcess().Id ||
                       other.SessionId!=Process.GetCurrentProcess().SessionId)continue;
                    var h=other.MainWindowHandle;
                    if(h==IntPtr.Zero)continue;
                    if(IsIconic(h))ShowWindowAsync(h,9);
                    SetForegroundWindow(h); break;
                } catch (InvalidOperationException) { continue; }
                  catch (System.ComponentModel.Win32Exception) { continue; }
             }
             return;
          }
          if(args.Length==1 && args[0]=="--activate")return;
          try { Application.Run(new Studio(false)); }
          finally {
             if(service!=null)try {
                if(!service.HasExited){ service.StandardInput.WriteLine("stop"); service.StandardInput.Close(); }
                if(!service.WaitForExit(4500))service.Kill();
             }catch{}
             gate.ReleaseMutex();
          }
        }
    }
    public Studio(bool presenter) {
        presentation=presenter;
        Text="Zuvo Studio";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=Graphite;
        StartPosition=FormStartPosition.CenterScreen;
        AutoScaleMode=AutoScaleMode.Dpi;
        MinimumSize=new Size(840,540);
        Size=new Size(1340,880);
        WindowState=FormWindowState.Maximized;
        view.Dock=DockStyle.Fill;
        view.DefaultBackgroundColor=Graphite;
        Controls.Add(view);
        if(!presenter) {
            var waiting=new Label{ Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleCenter,
              Text="Zuvo Studio\r\n\r\n"+Tr("正在打开工作区…","Opening workspace…"),
              ForeColor=Color.FromArgb(249,199,119), Font=new Font("Segoe UI",16,FontStyle.Bold)};
            Controls.Add(waiting);waiting.BringToFront();
            Shown+=async (o,e)=>{
              try {
                Directory.CreateDirectory(Home);
                Directory.CreateDirectory(Path.Combine(Home,"Temp"));
                string version=CoreWebView2Environment.GetAvailableBrowserVersionString();
                if(String.IsNullOrEmpty(version))throw new WebView2RuntimeNotFoundException();
                if(!hosted) {
                    var psi=new ProcessStartInfo(await Task.Run(()=>ServiceRuntime()),"desktop/windows/host.mjs"){
                        WorkingDirectory=App, UseShellExecute=false, CreateNoWindow=true,
                        RedirectStandardInput=true, RedirectStandardOutput=true, RedirectStandardError=true
                    };
                    psi.EnvironmentVariables["ZPPT_HOME"]=Home;
                    psi.EnvironmentVariables["TEMP"]=psi.EnvironmentVariables["TMP"]=Path.Combine(Home,"Temp");
                    psi.EnvironmentVariables.Remove("NODE_OPTIONS");
                    psi.EnvironmentVariables.Remove("NODE_PATH");
                    psi.EnvironmentVariables.Remove("NODE_COMPILE_CACHE");
                    psi.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE");
                    psi.EnvironmentVariables["PATH"]=Path.GetDirectoryName(psi.FileName)+";"+psi.EnvironmentVariables["PATH"];
                    service=Process.Start(psi);
                    service.BeginErrorReadLine();
                }
                var read=hosted?Task.Run(()=>Console.ReadLine()):service.StandardOutput.ReadLineAsync();
                var env=CoreWebView2Environment.CreateAsync(null,Path.Combine(Home,"WebView2"),null);
                if(await Task.WhenAny(read,Task.Delay(20000))!=read || !Uri.TryCreate(await read,UriKind.Absolute,out origin) ||
                   origin.Host!="127.0.0.1" || origin.Scheme!="http" || origin.PathAndQuery!="/" || origin.UserInfo!="" ||
                   (hosted && !File.ReadAllText(Path.Combine(Home,".zppt","server.json")).Contains("\""+origin.GetLeftPart(UriPartial.Authority)+"\"")))
                    throw new Exception(Tr("无法启动本地工作区。请检查安装目录的写入权限和端口占用。","Cannot start the workspace. Check folder permissions and port availability."));
                if(!hosted)_=service.StandardOutput.ReadToEndAsync();
                runtime=await env;
                if(IsDisposed)return;
                await Open(origin);
                waiting.Dispose();
                if(hosted) {
                    await ListenForSaves();
                    if(!IsDisposed&&!quitting)MessageBox.Show(Tr("工作区服务已退出。","The workspace service stopped."),"Zuvo Studio");
                    return;
                }
                service.EnableRaisingEvents=true;
                service.Exited+=(s,a)=>{if(!IsDisposed&&!quitting)BeginInvoke((Action)delegate{
                  if(!quitting)MessageBox.Show(Tr("本地服务已停止，请重新打开客户端。","The workspace service stopped. Reopen Studio."),"Zuvo Studio");
                });};
              } catch(WebView2RuntimeNotFoundException) {
                if(MessageBox.Show(Tr("需要 Microsoft Edge WebView2 运行时。打开微软下载页面？","Microsoft Edge WebView2 Runtime is required. Open Microsoft's download page?"),"Zuvo Studio",MessageBoxButtons.YesNo)==DialogResult.Yes)
                    Process.Start("https://developer.microsoft.com/microsoft-edge/webview2/");
                quitting=true;Close();
              } catch(Exception ex) {
                MessageBox.Show(ex.Message,"Zuvo Studio",MessageBoxButtons.OK,MessageBoxIcon.Error);
                quitting=true;Close();
              }
            };
            FormClosing+=CheckSave;
        }
    }
    protected override void OnHandleCreated(EventArgs e) {
        base.OnHandleCreated(e);
        try {int one=1;DwmSetWindowAttribute(Handle,20,ref one,4);}catch{}
    }
    static bool Local(string s) {
        Uri u;
        return Uri.TryCreate(s,UriKind.Absolute,out u)&&u.Scheme==origin.Scheme&&u.Host==origin.Host&&u.Port==origin.Port&&u.UserInfo=="";
    }
    // The service already owns this private pipe. Keep paths off the web
    // channel and reply as soon as the dialog closes, including Esc and X.
    async Task ListenForSaves() {
        while(!IsDisposed && !quitting) {
            string line=await Task.Run(()=>Console.ReadLine());
            if(line==null || IsDisposed || quitting)return;
            string[] request=line.Split('\t');
            Guid id;
            if(request.Length!=3 || request[0]!="save" || !Guid.TryParseExact(request[1],"D",out id))continue;
            string result="error";
            try {
                string name=Encoding.UTF8.GetString(Convert.FromBase64String(request[2]));
                if(name.Length>0 && name==Path.GetFileName(name) && Path.HasExtension(name)){
                    string chosen=PickDestination(name);
                    result=chosen==null ? "cancel" : Convert.ToBase64String(Encoding.UTF8.GetBytes(chosen));
                }
            } catch(Exception error) when(error is ArgumentException || error is FormatException ||
                error is IOException || error is UnauthorizedAccessException ||
                error is System.ComponentModel.Win32Exception || error is ExternalException) {}
            Console.WriteLine("save\t"+id.ToString("D")+"\t"+result);
            Console.Out.Flush();
        }
    }

    bool choosing;
    string PickDestination(string leaf) {
        if(choosing||quitting||IsDisposed)return null;
        choosing=true;
        try {
            var folder=Path.Combine(Home,"Exports");
            Directory.CreateDirectory(folder);
            string ext=Path.GetExtension(leaf);
            using(var d=new SaveFileDialog{
                Title=Tr("Zuvo Studio · 另存为","Zuvo Studio · Save as"),InitialDirectory=folder,
                FileName=leaf,Filter=ext+"|*"+ext,DefaultExt=ext.TrimStart('.'),
                CheckPathExists=true,OverwritePrompt=true,RestoreDirectory=true,DereferenceLinks=false
            })
            using(var reveal=new System.Windows.Forms.Timer{Interval=45}) {
                if(WindowState==FormWindowState.Minimized)ShowWindowAsync(Handle,9);
                Activate();
                // The shell can reset the Z order as it finishes opening
                // the picker. Recheck briefly, requesting focus only once.
                int ticks=0;
                reveal.Tick+=(sender,args)=>{
                    const uint GW_OWNER=4, GW_ENABLEDPOPUP=6, SWP_NOSIZE=1, SWP_NOMOVE=2, SWP_NOACTIVATE=16;
                    const int GWL_EXSTYLE=-20, WS_EX_TOPMOST=8;
                    IntPtr popup=GetWindow(Handle,GW_ENABLEDPOPUP);
                    if(popup==IntPtr.Zero || popup==Handle || !IsWindowVisible(popup) ||
                       GetWindow(popup,GW_OWNER)!=Handle)return;
                    if((GetWindowLong(popup,GWL_EXSTYLE)&WS_EX_TOPMOST)==0)
                        SetWindowPos(popup,new IntPtr(-1),0,0,0,0,SWP_NOMOVE|SWP_NOSIZE|SWP_NOACTIVATE);
                    if(++ticks==1)SetForegroundWindow(popup);
                    if(ticks==15)reveal.Stop();
                };
                reveal.Start();
                return d.ShowDialog(this)==DialogResult.OK ? d.FileName : null;
            }
        } finally {choosing=false;}
    }
    async Task Open(Uri address) {
        await view.EnsureCoreWebView2Async(runtime);
        var web=view.CoreWebView2;
        web.Settings.IsStatusBarEnabled=false;
        web.Settings.IsZoomControlEnabled=false;
        web.Settings.AreDevToolsEnabled=false;
        web.Settings.IsBuiltInErrorPageEnabled=false;
        web.Settings.AreHostObjectsAllowed=false;
        web.Settings.IsPasswordAutosaveEnabled=false;
        web.Settings.IsGeneralAutofillEnabled=false;
        web.Settings.IsSwipeNavigationEnabled=false;
        web.NavigationStarting+=(o,e)=>{if(!Local(e.Uri))e.Cancel=true;};
        web.NewWindowRequested+=async(o,e)=>{
            e.Handled=true;
            var defer=e.GetDeferral();
            try{
                if(Local(e.Uri)&&new Uri(e.Uri).AbsolutePath=="/present"){
                    var addressText=new Uri(e.Uri).PathAndQuery;
                    var encoded=Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(addressText));
                    await web.ExecuteScriptAsync("window.zuvoPresent?.(atob('"+encoded+"'))");
                } else if(e.IsUserInitiated&&e.Uri.StartsWith("https://",StringComparison.OrdinalIgnoreCase))
                    Process.Start(new ProcessStartInfo(e.Uri){UseShellExecute=true});
            }catch(Exception ex){MessageBox.Show(ex.Message,"Zuvo Studio");}
            finally{defer.Complete();}
        };
        web.ContainsFullScreenElementChanged+=(s,e)=>Fullscreen(web.ContainsFullScreenElement);
        web.WindowCloseRequested+=(s,e)=>Close();
        web.DocumentTitleChanged+=(s,e)=>{Text=web.DocumentTitle.Length>0?web.DocumentTitle:"Zuvo Studio";};
        web.DownloadStarting+=(s,e)=>{
            var leaf=Path.GetFileName(e.ResultFilePath);
            bool stockFont=Local(e.DownloadOperation.Uri)&&new Uri(e.DownloadOperation.Uri).AbsolutePath.StartsWith("/studio/typefaces/",StringComparison.Ordinal)&&leaf.EndsWith(".ttf",StringComparison.OrdinalIgnoreCase);
            bool offlineShow=Local(web.Source)&&e.DownloadOperation.Uri.StartsWith("blob:"+new Uri(web.Source).GetLeftPart(UriPartial.Authority)+"/",StringComparison.Ordinal)&&(leaf.EndsWith(".html",StringComparison.OrdinalIgnoreCase)||leaf.EndsWith(".ppsx",StringComparison.OrdinalIgnoreCase));
            if(!Local(web.Source)||!(offlineShow||stockFont||leaf.EndsWith(".pptx",StringComparison.OrdinalIgnoreCase)||leaf.EndsWith(".ztemplate",StringComparison.OrdinalIgnoreCase)||leaf.EndsWith(".zip",StringComparison.OrdinalIgnoreCase)||leaf.EndsWith(".png",StringComparison.OrdinalIgnoreCase))){e.Cancel=true;return;}
            var defer=e.GetDeferral();
            BeginInvoke((Action)delegate{
                try {
                    string file=PickDestination(leaf);
                    if(file==null)e.Cancel=true;
                    else {e.ResultFilePath=file;e.Handled=true;}
                } catch(Exception ex) { e.Cancel=true;MessageBox.Show(this,ex.Message,"Zuvo Studio"); }
                finally {defer.Complete();}
            });
        };
        web.PermissionRequested+=(s,e)=>{
           e.State=Local(e.Uri)&&e.PermissionKind==CoreWebView2PermissionKind.ClipboardRead&&e.IsUserInitiated?
             CoreWebView2PermissionState.Allow:CoreWebView2PermissionState.Deny;
        };
        web.WebMessageReceived+=(s,e)=>{
            if(Local(e.Source)&&e.WebMessageAsJson=="\"close-presentation\""&&presentation)Close();
        };
        string preferred="";
        string ini=Path.Combine(Root,"ZuvoInstall.ini");
        if(File.Exists(ini)) foreach(string line in File.ReadLines(ini))
           if(line.StartsWith("Language="))preferred=line.Substring(9).Trim();
        string locale=preferred=="2052"?"zh-CN":preferred=="1033"?"en":Chinese?"zh-CN":"en";
        await web.AddScriptToExecuteOnDocumentCreatedAsync("if(window.top===window&&location.origin==='"+origin.GetLeftPart(UriPartial.Authority)+"'){if(!localStorage.getItem('zuvo.ui.language'))localStorage.setItem('zuvo.ui.language','"+locale+"');document.addEventListener('DOMContentLoaded',()=>document.documentElement.classList.add('native'));}");
        web.Navigate(address.AbsoluteUri);
        view.Focus();
    }
    void Fullscreen(bool on) {
        if(full==on)return;
        full=on;
        if(on){
            previous=WindowState;normal=RestoreBounds;
            var screen=Screen.FromControl(this);
            WindowState=FormWindowState.Normal;FormBorderStyle=FormBorderStyle.None;
            Bounds=screen.Bounds;
        } else {FormBorderStyle=FormBorderStyle.Sizable;Bounds=normal;WindowState=previous;}
    }
    async void CheckSave(object sender,FormClosingEventArgs e){
        if(quitting||view.CoreWebView2==null)return;
        e.Cancel=true;if(checking)return;checking=true;
        try {
          string status=await view.CoreWebView2.ExecuteScriptAsync("window.zuvoClosing?window.zuvoClosing():'ok'");
          if(status!="\"ok\""){
             for(int n=0;status=="\"saving\""&&n<40;n++){await Task.Delay(100);status=await view.CoreWebView2.ExecuteScriptAsync("window.zuvoClosing()");}
             if(status!="\"ok\""&&MessageBox.Show(Tr("尚有正在执行的任务或未保存的修改。确定退出？","Tasks are running or changes are unsaved. Quit Studio?"),Text,MessageBoxButtons.YesNo,MessageBoxIcon.Warning,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
          }
        }catch{if(MessageBox.Show(Tr("无法确认保存状态。仍要退出？","Save status is unknown. Quit anyway?"),Text,MessageBoxButtons.YesNo,MessageBoxIcon.Warning)!=DialogResult.Yes)return;}
        finally{checking=false;}
        quitting=true;Close();
    }
}
