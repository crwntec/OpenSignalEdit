using System;
using System.Diagnostics;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace OpenSignalEdit.Desktop
{
    /// <summary>
    /// Window with one WebView2 showing the React editor. All requests to the app's origin are
    /// answered in-process by <see cref="HostApi"/>: static files from wwwroot, and /__*, which takes
    /// over what the Vite dev server middleware does during development.
    /// </summary>
    sealed class MainForm : Form
    {
        const string AppHost = "layoutmaker.example"; // reserved TLD, never resolves on the network
        readonly WebView2 web = new WebView2 { Dock = DockStyle.Fill };
        HostApi api;

        public MainForm()
        {
            Text = "OpenSignalEdit";
            Width = 1600;
            Height = 1000;
            StartPosition = FormStartPosition.CenterScreen;
            try { Icon = System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            Controls.Add(web);
            Load += async (s, e) => await InitAsync();
        }

        async Task InitAsync()
        {
            // LAYOUTMAKER_URL=http://localhost:5173 shows the Vite dev server (with HMR) but still
            // answers /__* here, to work on the frontend against the real host.
            string devUrl = Environment.GetEnvironmentVariable("LAYOUTMAKER_URL")?.TrimEnd('/');
            string baseUrl = devUrl ?? "https://" + AppHost;
            string wwwroot = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "wwwroot");

            if (devUrl == null && !File.Exists(Path.Combine(wwwroot, "index.html")))
            {
                MessageBox.Show(this, "The editor files are missing (" + wwwroot + ").", Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
                return;
            }

            CoreWebView2Environment env;
            try
            {
                env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(AppSettings.DataDir, "WebView2"));
                await web.EnsureCoreWebView2Async(env);
            }
            catch (WebView2RuntimeNotFoundException)
            {
                if (MessageBox.Show(this,
                        "OpenSignalEdit needs the Microsoft Edge WebView2 Runtime, which is not installed.\n\nOpen the download page?",
                        Text, MessageBoxButtons.YesNo, MessageBoxIcon.Error) == DialogResult.Yes)
                    Process.Start("https://developer.microsoft.com/microsoft-edge/webview2/");
                Close();
                return;
            }

            var core = web.CoreWebView2;
#if DEBUG
            core.Settings.AreDevToolsEnabled = true;
#else
            core.Settings.AreDevToolsEnabled = false;
#endif
            core.Settings.IsStatusBarEnabled = false;

            // Everything under baseUrl is answered in-process: /__* by the API, the rest from wwwroot
            // (or, with LAYOUTMAKER_URL, by the dev server). Nothing listens on a port.
            api = new HostApi(this, env, devUrl == null ? wwwroot : null);
            core.AddWebResourceRequestedFilter(baseUrl + "/*", CoreWebView2WebResourceContext.All);
            core.WebResourceRequested += api.OnRequest;

            core.Navigate(baseUrl + "/");
        }
    }
}
