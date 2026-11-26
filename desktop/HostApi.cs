using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace OpenSignalEdit.Desktop
{
    /// <summary>
    /// Everything the WebView asks the app's origin for: the built editor, /__pack, /__timetable-base and
    /// /__host/* (see docs/architecture.md), and /icons/tiles-sprite.svg, built from the game's
    /// system_*.dat. Runs on the UI thread; slow work goes to a worker thread.
    /// </summary>
    sealed class HostApi
    {
        static readonly JsonSerializerOptions Json = new JsonSerializerOptions
        {
            PropertyNamingPolicy = JsonNamingPolicy.CamelCase,
            PropertyNameCaseInsensitive = true,
            DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        };
        static readonly Regex SafeName = new Regex("^[A-Za-z0-9_.-]+$");

        readonly IWin32Window owner;
        readonly CoreWebView2Environment env;
        readonly string wwwroot; // null: static files come from the dev server
        readonly AppSettings settings = AppSettings.Load();
        bool packing;

        public HostApi(IWin32Window owner, CoreWebView2Environment env, string wwwroot)
        {
            this.owner = owner;
            this.env = env;
            this.wwwroot = wwwroot == null ? null : Path.GetFullPath(wwwroot).TrimEnd('\\') + "\\";
        }

        static readonly Dictionary<string, string> Mime = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
        {
            [".html"] = "text/html; charset=utf-8", [".js"] = "text/javascript; charset=utf-8",
            [".css"] = "text/css; charset=utf-8", [".json"] = "application/json", [".svg"] = "image/svg+xml",
            [".png"] = "image/png", [".jpg"] = "image/jpeg", [".ico"] = "image/x-icon",
            [".woff2"] = "font/woff2", [".woff"] = "font/woff", [".txt"] = "text/plain; charset=utf-8",
        };

        /// <summary>A file from wwwroot; unknown paths without an extension get index.html (SPA fallback).</summary>
        CoreWebView2WebResourceResponse StaticFile(string path)
        {
            string rel = Uri.UnescapeDataString(path).TrimStart('/').Replace('/', '\\');
            if (rel == "") rel = "index.html";
            string file = Path.GetFullPath(Path.Combine(wwwroot, rel));
            if (!file.StartsWith(wwwroot, StringComparison.OrdinalIgnoreCase)) file = null; // path traversal
            if (file != null && !File.Exists(file) && Path.GetExtension(file) == "") file = Path.Combine(wwwroot, "index.html");
            if (file == null || !File.Exists(file))
                return env.CreateWebResourceResponse(new MemoryStream(), 404, "Not Found", "");
            string type = Mime.TryGetValue(Path.GetExtension(file), out string t) ? t : "application/octet-stream";
            // hashed assets never change; the rest (index.html) is revalidated
            string cache = path.StartsWith("/assets/") ? "max-age=31536000, immutable" : "no-cache";
            return env.CreateWebResourceResponse(new MemoryStream(File.ReadAllBytes(file)), 200, "OK",
                "Content-Type: " + type + "\r\nCache-Control: " + cache);
        }

        sealed class HttpError : Exception
        {
            public readonly int Status;
            public HttpError(int status, string message) : base(message) { Status = status; }
        }

        public const string SpritePath = "/icons/tiles-sprite.svg";

        public async void OnRequest(object sender, CoreWebView2WebResourceRequestedEventArgs e)
        {
            string requestPath = new Uri(e.Request.Uri).AbsolutePath;
            if (requestPath == SpritePath)
            {
                await Sprites(e);
                return;
            }
            if (!requestPath.StartsWith("/__"))
            {
                if (wwwroot != null) e.Response = StaticFile(requestPath);
                return; // dev server: let the request through
            }

            var deferral = e.GetDeferral();
            int status = 200;
            object body;
            try
            {
                string input = ReadBody(e.Request.Content);
                body = await Handle(e.Request.Method, requestPath, input);
            }
            catch (HttpError ex)
            {
                status = ex.Status;
                body = new { ok = false, error = ex.Message, log = ex.Message };
            }
            catch (Exception ex)
            {
                status = 500;
                body = new { ok = false, error = ex.Message, log = ex.ToString() };
            }

            try
            {
                var bytes = Encoding.UTF8.GetBytes(JsonSerializer.Serialize(body, Json));
                e.Response = env.CreateWebResourceResponse(new MemoryStream(bytes), status, status == 200 ? "OK" : "Error",
                    "Content-Type: application/json; charset=utf-8\r\nCache-Control: no-store");
            }
            finally
            {
                deferral.Complete();
            }
        }

        async Task Sprites(CoreWebView2WebResourceRequestedEventArgs e)
        {
            var deferral = e.GetDeferral();
            try
            {
                if (GameData.SystemDataFile(settings.GameDir) == null)
                {
                    e.Response = env.CreateWebResourceResponse(new MemoryStream(), 404, "No game folder", "");
                    return;
                }
                string dir = settings.GameDir;
                byte[] data = await Task.Run(() => GameData.SpriteSheet(dir));
                e.Response = env.CreateWebResourceResponse(new MemoryStream(data), 200, "OK",
                    "Content-Type: image/svg+xml\r\nCache-Control: no-cache");
            }
            catch (Exception ex)
            {
                e.Response = env.CreateWebResourceResponse(new MemoryStream(Encoding.UTF8.GetBytes(ex.Message)), 500, "Error",
                    "Content-Type: text/plain; charset=utf-8");
            }
            finally
            {
                deferral.Complete();
            }
        }

        /// <summary>The custom base timetable, or the game's own one extracted from its DLL.</summary>
        string TimetableDir()
        {
            if (settings.TimetableDirOk) return settings.TimetableDir;
            if (!settings.GameDirOk) throw new HttpError(400, "No game folder selected.");
            var inst = Inspect();
            if (!inst.HasTimetable)
                throw new HttpError(404, settings.InstanceName + ": " + (inst.TimetableNote ?? "no built-in timetable."));
            return GameData.DefaultTimetableDir(settings.GameDll);
        }

        /// <summary>The selected game as inspected (cached per folder; inspecting reads its DLLs).</summary>
        GameData.Instance Inspect()
        {
            if (inspectedDir != settings.GameDir || inspected == null)
            {
                inspected = GameData.Inspect(settings.GameDir);
                inspectedDir = settings.GameDir;
                if (inspected.DataDll != settings.DataDll)
                {
                    settings.DataDll = inspected.DataDll;
                    settings.Save();
                }
            }
            return inspected;
        }
        GameData.Instance inspected;
        string inspectedDir;

        static string ReadBody(Stream content)
        {
            if (content == null) return "";
            using (var ms = new MemoryStream())
            {
                content.CopyTo(ms);
                return Encoding.UTF8.GetString(ms.ToArray());
            }
        }

        static T Parse<T>(string input) where T : new()
        {
            if (string.IsNullOrWhiteSpace(input)) return new T();
            try { return JsonSerializer.Deserialize<T>(input, Json) ?? new T(); }
            catch (JsonException ex) { throw new HttpError(400, "Bad JSON: " + ex.Message); }
        }

        async Task<object> Handle(string method, string path, string input)
        {
            switch (method + " " + path)
            {
                case "GET /__timetable-base":
                {
                    string dir = TimetableDir();
                    return await Task.Run(() => TimetableBase.Read(dir));
                }

                case "POST /__pack":
                    return await Pack(Parse<PackRequest>(input));

                case "GET /__host/settings":
                    return SettingsInfo();

                case "POST /__host/pick":
                    return Pick(Parse<KindRequest>(input).Kind);

                case "POST /__host/launch":
                {
                    string exe = settings.LastExportExe;
                    if (string.IsNullOrEmpty(exe) || !File.Exists(exe)) throw new HttpError(404, "Nothing exported yet.");
                    System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(exe)
                    {
                        WorkingDirectory = Path.GetDirectoryName(exe),
                        UseShellExecute = true,
                    });
                    return new { ok = true };
                }

                case "POST /__host/reset-timetable":
                    settings.TimetableDir = null;
                    settings.Save();
                    return SettingsInfo();

                case "GET /__host/project/last":
                    return LastProject();

                case "POST /__host/project/open":
                    return OpenProject();

                case "POST /__host/project/save":
                    return SaveProject(Parse<SaveRequest>(input));

                case "POST /__host/project/new":
                    settings.LastProject = null;
                    settings.Save();
                    return new { ok = true };

                case "POST /__host/open-folder":
                {
                    string kind = Parse<KindRequest>(input).Kind;
                    string dir = kind == "game" ? settings.GameDir
                        : kind == "export" ? (Directory.Exists(settings.LastExportDir ?? "") ? settings.LastExportDir : settings.ExportRootOrDefault)
                        : null;
                    if (kind == "export") Directory.CreateDirectory(dir);
                    if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir)) throw new HttpError(404, "Folder not found.");
                    System.Diagnostics.Process.Start("explorer.exe", "\"" + dir + "\"");
                    return new { ok = true };
                }

                default:
                    throw new HttpError(404, "Unknown endpoint " + method + " " + path);
            }
        }

        /* ------------------------------ settings ------------------------------ */

        sealed class KindRequest
        {
            public string Kind { get; set; }
        }

        object SettingsInfo()
        {
            var inst = string.IsNullOrEmpty(settings.GameDir) ? null : Inspect();
            return new
            {
                hosted = true,
                version = typeof(HostApi).Assembly.GetName().Version.ToString(3),
                gameDir = settings.GameDir,
                instanceName = settings.InstanceName,
                gameDirOk = inst != null && inst.Problem == null,
                gameProblem = inst?.Problem,
                dataDll = inst?.DataDll,
                systemDataOk = GameData.SystemDataFile(settings.GameDir) != null,
                builtInTimetable = inst?.HasTimetable ?? false,
                timetableNote = inst?.TimetableNote,
                timetableDir = settings.TimetableDir,
                timetableDirOk = settings.TimetableDirOk,
                exportRoot = settings.ExportRootOrDefault,
                lastExportDir = Directory.Exists(settings.LastExportDir ?? "") ? settings.LastExportDir : null,
                lastExportExe = File.Exists(settings.LastExportExe ?? "") ? settings.LastExportExe : null,
            };
        }

        /// <summary>
        /// Native dialogs: the game is picked by its exe (any Signalsoft instance), a timetable by its
        /// manifest.xml, the export location as a folder.
        /// </summary>
        object Pick(string kind)
        {
            if (kind == "export")
            {
                using (var dlg = new FolderBrowserDialog
                {
                    Description = "Folder for exported games. Each export goes into a subfolder named after the game.",
                    SelectedPath = settings.ExportRootOrDefault,
                    ShowNewFolderButton = true,
                })
                {
                    if (dlg.ShowDialog(owner) != DialogResult.OK) return SettingsInfo();
                    if (IsInside(dlg.SelectedPath, settings.GameDir))
                        throw new HttpError(400, "The export folder must not be inside the game folder.");
                    settings.ExportRoot = dlg.SelectedPath;
                    settings.Save();
                }
                return SettingsInfo();
            }

            bool game = kind == "game";
            if (!game && kind != "timetable") throw new HttpError(400, "kind must be 'game', 'timetable' or 'export'.");
            string current = game ? settings.GameDir : settings.TimetableDir;
            using (var dlg = new OpenFileDialog
            {
                Title = game ? "Select the game (its .exe in the installation folder)" : "Select the base timetable's manifest.xml",
                Filter = game ? "Signalsoft game (*.exe)|*.exe" : "manifest.xml|manifest.xml",
                InitialDirectory = !string.IsNullOrEmpty(current) && Directory.Exists(current) ? current
                    : game ? DefaultGamesDir() : "",
                CheckFileExists = true,
            })
            {
                if (dlg.ShowDialog(owner) != DialogResult.OK) return SettingsInfo();
                string dir = Path.GetDirectoryName(dlg.FileName);
                if (game)
                {
                    settings.GameDir = dir;
                    settings.DataDll = null;
                    inspected = null;
                    Inspect(); // detects and stores the data DLL
                }
                else settings.TimetableDir = dir;
                settings.Save();
            }
            return SettingsInfo();
        }

        static string DefaultGamesDir()
        {
            string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string ss = Path.Combine(pf, "Signalsoft");
            return Directory.Exists(ss) ? ss : pf;
        }

        static bool IsInside(string path, string dir)
        {
            if (string.IsNullOrEmpty(path) || string.IsNullOrEmpty(dir)) return false;
            string p = Path.GetFullPath(path).TrimEnd('\\') + "\\", d = Path.GetFullPath(dir).TrimEnd('\\') + "\\";
            return p.StartsWith(d, StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>Creates the folder and checks it can be written, with a message instead of "access denied".</summary>
        static void EnsureWritable(string dir)
        {
            string probe = Path.Combine(dir, ".opensignaledit-write-test");
            try
            {
                Directory.CreateDirectory(dir);
                File.WriteAllText(probe, "");
                File.Delete(probe);
            }
            catch (UnauthorizedAccessException)
            {
                throw new HttpError(403, "No write access to " + dir + ". Choose another export folder in Settings → Game.");
            }
        }

        /* ------------------------------- projects ------------------------------- */

        const string ProjectFilter = "OpenSignalEdit project (*.json)|*.json|All files (*.*)|*.*";

        sealed class SaveRequest
        {
            public string Path { get; set; }
            public string Text { get; set; }
            public bool SaveAs { get; set; }
            public string SuggestedName { get; set; }
        }

        static object ProjectInfo(string path, string text = null) =>
            new { path, name = Path.GetFileName(path), text };

        object LastProject()
        {
            string p = settings.LastProject;
            if (string.IsNullOrEmpty(p) || !File.Exists(p)) return new { };
            return ProjectInfo(p, File.ReadAllText(p, Encoding.UTF8));
        }

        object OpenProject()
        {
            using (var dlg = new OpenFileDialog
            {
                Title = "Open project",
                Filter = ProjectFilter,
                InitialDirectory = DirOf(settings.LastProject),
                CheckFileExists = true,
            })
            {
                if (dlg.ShowDialog(owner) != DialogResult.OK) return new { cancelled = true };
                string text = File.ReadAllText(dlg.FileName, Encoding.UTF8);
                settings.LastProject = dlg.FileName;
                settings.Save();
                return ProjectInfo(dlg.FileName, text);
            }
        }

        object SaveProject(SaveRequest req)
        {
            if (req.Text == null) throw new HttpError(400, "Nothing to save.");
            string path = req.Path;
            if (req.SaveAs || string.IsNullOrEmpty(path))
            {
                using (var dlg = new SaveFileDialog
                {
                    Title = "Save project",
                    Filter = ProjectFilter,
                    DefaultExt = "json",
                    AddExtension = true,
                    OverwritePrompt = true,
                    FileName = string.IsNullOrEmpty(path) ? (req.SuggestedName ?? "layout.json") : Path.GetFileName(path),
                    InitialDirectory = DirOf(path ?? settings.LastProject),
                })
                {
                    if (dlg.ShowDialog(owner) != DialogResult.OK) return new { cancelled = true };
                    path = dlg.FileName;
                }
            }
            // Write next to the target first so a failed write never leaves a half-written project.
            string tmp = path + ".tmp";
            File.WriteAllText(tmp, req.Text, new UTF8Encoding(false));
            if (File.Exists(path)) File.Replace(tmp, path, null);
            else File.Move(tmp, path);
            settings.LastProject = path;
            settings.Save();
            return ProjectInfo(path);
        }

        static string DirOf(string file)
        {
            string d = string.IsNullOrEmpty(file) ? null : Path.GetDirectoryName(file);
            return d != null && Directory.Exists(d) ? d : Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
        }

        /* -------------------------------- pack -------------------------------- */

        sealed class PackRequest
        {
            public Dictionary<string, string> Files { get; set; } = new Dictionary<string, string>();
            public bool Pack { get; set; }
            public string Timetable { get; set; }
            public BrandingPayload Branding { get; set; }
        }

        sealed class BrandingPayload
        {
            public string Name { get; set; }
            public string Folder { get; set; }
            public string ExeName { get; set; }
            public Dictionary<string, string> Images { get; set; } = new Dictionary<string, string>();
        }

        /// <summary>Everything an export needs, captured on the UI thread.</summary>
        sealed class ExportJob
        {
            public string GameDir, DataDll, InstanceName, TargetDir, TimetableDir, TimetableNote;
            public bool HasBuiltInTimetable, TimetableIsDatabase;
        }

        async Task<object> Pack(PackRequest req)
        {
            if (packing) throw new HttpError(409, "A pack is already running.");
            if (req.Files.Keys.Any(n => !SafeName.IsMatch(n))) throw new HttpError(400, "Bad file name.");

            ExportJob job = null;
            if (req.Pack)
            {
                var inst = string.IsNullOrEmpty(settings.GameDir) ? null : Inspect();
                if (inst == null) throw new HttpError(400, "No game selected. Choose one in Settings → Game.");
                if (inst.Problem != null) throw new HttpError(400, inst.Problem);
                // The game itself is only read. The export is a copy of it in a folder the user can write to,
                // named like the game, or like the branded game when branding is on.
                string name = req.Branding != null && !string.IsNullOrWhiteSpace(req.Branding.Folder)
                    ? req.Branding.Folder.Trim() : settings.InstanceName;
                string target = Path.Combine(settings.ExportRootOrDefault, name);
                if (IsInside(target, settings.GameDir) || IsInside(settings.GameDir, target))
                    throw new HttpError(400, "The export folder must not contain or be inside the game folder.");
                job = new ExportJob
                {
                    GameDir = settings.GameDir,
                    DataDll = inst.DataDll,
                    InstanceName = settings.InstanceName,
                    TargetDir = target,
                    TimetableDir = settings.TimetableDirOk ? settings.TimetableDir : null,
                    HasBuiltInTimetable = inst.HasTimetable,
                    TimetableIsDatabase = inst.TimetableIsDatabase,
                    TimetableNote = inst.TimetableNote,
                };
            }

            packing = true;
            try
            {
                var result = await Task.Run(() => PackWorker(req, job));
                if (job != null && result.Ok)
                {
                    settings.LastExportDir = job.TargetDir;
                    settings.LastExportExe = result.Exe;
                    settings.Save();
                }
                return new { ok = result.Ok, log = result.Log, exportDir = job?.TargetDir, exe = result.Exe };
            }
            finally
            {
                packing = false;
            }
        }

        sealed class PackResult
        {
            public bool Ok;
            public string Log, Exe;
        }

        static PackResult PackWorker(PackRequest req, ExportJob job)
        {
            var utf8 = new UTF8Encoding(false);
            string export = AppSettings.ExportDir;
            Directory.CreateDirectory(export);
            foreach (var f in Directory.GetFiles(export)) File.Delete(f); // clear stale files
            foreach (var kv in req.Files) File.WriteAllText(Path.Combine(export, kv.Key), kv.Value, utf8);

            string trains = Path.Combine(export, "timetable", "trains.xml");
            if (req.Timetable != null)
            {
                Directory.CreateDirectory(Path.GetDirectoryName(trains));
                File.WriteAllText(trains, req.Timetable, utf8);
            }
            else if (File.Exists(trains)) File.Delete(trains); // the packer then keeps the base timetable's trains

            WriteBranding(Path.Combine(export, "branding"), req.Branding);
            if (job == null) return new PackResult { Ok = true, Log = $"Wrote {req.Files.Count} files to {export}." };

            var log = new StringBuilder();
            EnsureWritable(job.TargetDir);
            var (copied, unchanged) = GameData.SyncGameFolder(job.GameDir, job.TargetDir, job.DataDll);
            log.AppendLine($"Game copy {job.TargetDir}: {copied} files copied, {unchanged} unchanged.");

            // The game's own data DLL is the pristine source; the copy's DLL is written.
            var args = new List<string>
            {
                export, Path.Combine(job.GameDir, job.DataDll), Path.Combine(job.TargetDir, job.DataDll), "--in-place",
            };
            // A zip timetable would replace the game's own one, so never for games with a database timetable.
            string timetableDir = job.TimetableIsDatabase ? null : job.TimetableDir
                ?? (job.HasBuiltInTimetable ? GameData.DefaultTimetableDir(Path.Combine(job.GameDir, job.DataDll)) : null);
            if (timetableDir != null) { args.Add("--timetable"); args.Add(timetableDir); }
            else log.AppendLine("Note: " + job.InstanceName + ": " + (job.TimetableNote != null && job.TimetableIsDatabase
                ? job.TimetableNote : (job.TimetableNote ?? "No timetable chosen.") + " The editor's trains are not packed."));
            string mainExe = job.InstanceName + ".exe";
            if (File.Exists(Path.Combine(job.GameDir, mainExe))) { args.Add("--exe"); args.Add(mainExe); }

            // The packer reports through the console; capture it for the editor.
            var outW = Console.Out;
            var errW = Console.Error;
            var w = new StringWriter(log);
            Console.SetOut(w);
            Console.SetError(w);
            int code;
            try { code = RunPacker(args.ToArray()); }
            finally
            {
                Console.SetOut(outW);
                Console.SetError(errW);
            }
            string exe = code == 0 ? GameExe(job, req.Branding) : null;
            if (exe != null) log.AppendLine("Exported to " + job.TargetDir + ". Start " + Path.GetFileName(exe) + " to play.");
            return new PackResult { Ok = code == 0, Log = log.ToString(), Exe = exe };
        }

        /// <summary>The exe that starts the exported copy.</summary>
        static string GameExe(ExportJob job, BrandingPayload brand)
        {
            string branded = Regex.Replace((brand?.ExeName ?? "").Trim(), @"\.exe$", "", RegexOptions.IgnoreCase);
            var candidates = new List<string>();
            if (branded != "") candidates.Add(branded + ".exe");
            candidates.Add(job.InstanceName + ".exe");
            candidates.AddRange(Directory.GetFiles(job.TargetDir, "*.exe").Select(Path.GetFileName)
                .Where(n => n.IndexOf("DEMO", StringComparison.OrdinalIgnoreCase) < 0 &&
                            !n.Equals("uninst.exe", StringComparison.OrdinalIgnoreCase) &&
                            !n.Equals("Update.exe", StringComparison.OrdinalIgnoreCase)));
            return candidates.Select(n => Path.Combine(job.TargetDir, n)).FirstOrDefault(File.Exists);
        }

        static int RunPacker(string[] args) => global::Program.Run(args);

        static readonly string[] BrandingImages = { "startImage", "appIcon", "aboutImage" };
        static readonly Dictionary<string, string> ImageExt = new Dictionary<string, string>
        {
            ["image/png"] = ".png", ["image/jpeg"] = ".jpg", ["image/bmp"] = ".bmp",
            ["image/x-icon"] = ".ico", ["image/vnd.microsoft.icon"] = ".ico",
        };
        static readonly Regex GoodFolder = new Regex(@"^[^\\/:*?""<>|.][^\\/:*?""<>|]*$");
        static readonly Regex GoodExe = new Regex(@"^[^\\/:*?""<>|.,][^\\/:*?""<>|,]*$");
        static readonly Regex DataUrl = new Regex(@"^data:([^;,]+);base64,(.*)$", RegexOptions.Singleline);

        /// <summary>Same as writeBranding in vite.config.ts: branding.xml plus image files for the packer.</summary>
        static void WriteBranding(string dir, BrandingPayload b)
        {
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
            if (b == null) return;
            if (string.IsNullOrWhiteSpace(b.Name)) throw new HttpError(400, "Branding: name is empty.");
            if (!GoodFolder.IsMatch(b.Folder ?? "")) throw new HttpError(400, $"Branding: bad folder name \"{b.Folder}\".");
            string exe = Regex.Replace((b.ExeName ?? "").Trim(), @"\.exe$", "", RegexOptions.IgnoreCase);
            if (exe != "" && !GoodExe.IsMatch(exe)) throw new HttpError(400, $"Branding: bad exe name \"{exe}\".");

            Directory.CreateDirectory(dir);
            var xml = new StringBuilder("<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<Branding>\n");
            xml.Append("  <Name>").Append(Xml(b.Name.Trim())).Append("</Name>\n");
            xml.Append("  <Folder>").Append(Xml(b.Folder.Trim())).Append("</Folder>\n");
            if (exe != "") xml.Append("  <ExeName>").Append(Xml(exe)).Append("</ExeName>\n");
            xml.Append("</Branding>\n");
            File.WriteAllText(Path.Combine(dir, "branding.xml"), xml.ToString(), new UTF8Encoding(false));

            foreach (var key in BrandingImages)
            {
                if (b.Images == null || !b.Images.TryGetValue(key, out string url) || string.IsNullOrEmpty(url)) continue;
                var m = DataUrl.Match(url);
                if (!m.Success || !ImageExt.TryGetValue(m.Groups[1].Value, out string ext))
                    throw new HttpError(400, $"Branding: {key} must be a PNG, JPEG, BMP or ICO image.");
                File.WriteAllBytes(Path.Combine(dir, key + ext), Convert.FromBase64String(m.Groups[2].Value));
            }
        }

        static string Xml(string s) => s.Replace("&", "&amp;").Replace("<", "&lt;").Replace(">", "&gt;");
    }
}
