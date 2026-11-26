using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Resources;
using System.Text;
using System.Text.RegularExpressions;
using ICSharpCode.SharpZipLib.Zip;
using Mono.Cecil;

namespace OpenSignalEdit.Desktop
{
    /// <summary>
    /// Data the editor needs from the user's game installation (any Signalsoft instance), so none of it
    /// ships with the app: the tile SVGs from system_*.dat and the default timetable (consists, physics,
    /// ...) from the game's data DLL. Results are cached in %LOCALAPPDATA%\OpenSignalEdit\cache and
    /// rebuilt when the source file changes. Also copies the game for exports.
    /// </summary>
    static class GameData
    {
        /* ------------------------------ the instance ------------------------------ */

        /// <summary>What the editor found in a game folder.</summary>
        public sealed class Instance
        {
            public string DataDll;       // file name, null when the game is not supported
            public bool HasTimetable;    // built-in "default_timetable" the editor can use (zip format)
            public string TimetableNote; // why the built-in timetable cannot be used, or null
            public bool TimetableIsDatabase; // built-in timetable is not a zip: never pack one into this game
            public string Problem;       // why the folder cannot be used, or null
        }

        // Libraries every Signalsoft game ships; never the data DLL.
        static readonly string[] NotData = { "Microsoft.", "System.", "Common", "NAudio", "Signalling", "timetable", "system_" };

        /// <summary>Finds the data DLL: the one with a .resources stream that has a "Layout" entry.</summary>
        public static Instance Inspect(string dir)
        {
            if (string.IsNullOrEmpty(dir) || !Directory.Exists(dir))
                return new Instance { Problem = "The folder does not exist." };
            if (SystemDataFile(dir) == null)
                return new Instance { Problem = "This is not a Signalsoft game folder (no system_*.dat)." };
            foreach (var dll in Directory.GetFiles(dir, "*.dll")
                         .Where(f => !NotData.Any(p => Path.GetFileName(f).StartsWith(p, StringComparison.OrdinalIgnoreCase))))
            {
                var keys = ResourceKeys(dll);
                if (keys == null || !keys.Contains("Layout")) continue;
                var inst = new Instance { DataDll = Path.GetFileName(dll) };
                if (!keys.Contains("default_timetable"))
                    inst.TimetableNote = "This game has no built-in timetable.";
                else if (IsZip(ReadDllResource(dll, "default_timetable")))
                    inst.HasTimetable = true;
                else
                {
                    // Newer games (Karlsruhe, Essen, Fulda, Heidelberg, ...) store it as an Access database,
                    // which the editor cannot read yet; a zip timetable must not be packed into those games.
                    inst.TimetableIsDatabase = true;
                    inst.TimetableNote = "This game stores its timetable as a database the editor cannot read yet; " +
                                         "its own timetable is kept and the editor's trains are not packed.";
                }
                return inst;
            }
            return new Instance
            {
                Problem = "This game is not supported: it keeps its layout in a different form than the newer " +
                          "Signalsoft games (no data DLL with a \"Layout\" resource).",
            };
        }

        static bool IsZip(byte[] b) => b.Length > 4 && b[0] == (byte)'P' && b[1] == (byte)'K' && b[2] == 3 && b[3] == 4;

        /// <summary>The game's system data file: system_de.dat, else any system_*.dat.</summary>
        public static string SystemDataFile(string dir) => global::SystemData.Find(dir);

        /// <summary>Keys of the first .resources stream of the DLL that has any; null if none can be read.</summary>
        static HashSet<string> ResourceKeys(string dll)
        {
            try
            {
                var asm = AssemblyDefinition.ReadAssembly(dll, new ReaderParameters { InMemory = true });
                var all = new HashSet<string>();
                foreach (var res in asm.MainModule.Resources.OfType<EmbeddedResource>())
                {
                    if (!res.Name.EndsWith(".resources", StringComparison.Ordinal)) continue;
                    using (var reader = new ResourceReader(new MemoryStream(res.GetResourceData())))
                    {
                        var en = reader.GetEnumerator();
                        while (en.MoveNext()) all.Add((string)en.Key);
                    }
                }
                return all;
            }
            catch (Exception) { return null; } // native DLL or unreadable
        }

        /// <summary>
        /// Brings <paramref name="to"/> up to date with the game folder <paramref name="from"/>: copies files
        /// that are missing or differ (size or time), so repeated exports only copy what changed.
        /// Backups (*.bak) and <paramref name="skipFile"/> (the data DLL the packer writes) are left out.
        /// Returns (copied, unchanged).
        /// </summary>
        public static (int copied, int unchanged) SyncGameFolder(string from, string to, string skipFile)
        {
            int copied = 0, same = 0;
            string root = Path.GetFullPath(from).TrimEnd('\\', '/');
            foreach (var f in Directory.GetFiles(root, "*", SearchOption.AllDirectories))
            {
                string rel = f.Substring(root.Length + 1);
                if (rel.EndsWith(".bak", StringComparison.OrdinalIgnoreCase)) continue;
                if (rel.Equals(skipFile, StringComparison.OrdinalIgnoreCase)) continue;
                string dest = Path.Combine(to, rel);
                var src = new FileInfo(f);
                var dst = new FileInfo(dest);
                if (dst.Exists && dst.Length == src.Length && dst.LastWriteTimeUtc == src.LastWriteTimeUtc) { same++; continue; }
                Directory.CreateDirectory(Path.GetDirectoryName(dest));
                if (dst.Exists && dst.IsReadOnly) dst.IsReadOnly = false;
                try { File.Copy(f, dest, true); }
                catch (IOException ex) { throw new Exception("Could not copy to " + dest + " (is the exported game still running?): " + ex.Message); }
                File.SetAttributes(dest, File.GetAttributes(dest) & ~FileAttributes.ReadOnly);
                copied++;
            }
            return (copied, same);
        }

        /* ------------------------------ caching ------------------------------ */

        static readonly string CacheDir = Path.Combine(AppSettings.DataDir, "cache");
        static readonly object Gate = new object();

        static string Stamp(string file)
        {
            var fi = new FileInfo(file);
            return fi.FullName + "|" + fi.Length + "|" + fi.LastWriteTimeUtc.Ticks;
        }

        static bool Fresh(string stampFile, string stamp) =>
            File.Exists(stampFile) && File.ReadAllText(stampFile) == stamp;

        /* ------------------------------ tile sprites ------------------------------ */

        const int SheetFormat = 2; // bump when the sheet is built differently, so cached sheets are rebuilt

        /// <summary>The sprite sheet the editor loads from /icons/tiles-sprite.svg (see packer/SystemData.cs).</summary>
        public static byte[] SpriteSheet(string gameDir)
        {
            string dat = SystemDataFile(gameDir) ?? throw new FileNotFoundException("No system_*.dat in the game folder.");
            string sheet = Path.Combine(CacheDir, "tiles-sprite.svg");
            string stampFile = sheet + ".stamp";
            string stamp = Stamp(dat) + "|" + SheetFormat;
            lock (Gate)
            {
                if (Fresh(stampFile, stamp) && File.Exists(sheet)) return File.ReadAllBytes(sheet);
                byte[] data = global::SystemData.SpriteSheet(dat);
                Directory.CreateDirectory(CacheDir);
                File.WriteAllBytes(sheet, data);
                File.WriteAllText(stampFile, stamp);
                return data;
            }
        }

        static byte[] Read(ZipFile zip, ZipEntry e)
        {
            using (var s = zip.GetInputStream(e))
            using (var ms = new MemoryStream())
            {
                s.CopyTo(ms);
                return ms.ToArray();
            }
        }

        /* --------------------------- default timetable --------------------------- */

        const int TimetableFormat = 2; // bump when the extraction changes, so cached timetables are rebuilt

        // A timetable is a catalog the game shares with any layout (consists, vehicles, physics, ...) plus
        // parts that only fit the game's own layout: its trains, the trains parked at start
        // (stabledtrains), predefined paths and automatic steering rules, all keyed by the game's track
        // names. The editor always brings its own layout, and track names like "003AT" also occur in it,
        // so those parts would put the game's parked trains onto the editor's tracks (blocking routes
        // and overlaps) or rewrite train numbers there. Only the catalog is kept.
        static readonly string[] CatalogFiles =
        {
            "manifest.xml", "expertLevels.xml", "specialdates.xml", "translations.xml",
            "activityCodes.xml", "orders.xml",
        };
        static readonly string[] CatalogFolders = { "consisttemplates", "physics", "vehicles", "loadclasses", "loadtypes" };

        // Layout-specific files are written empty, the way the game expects them to look.
        static readonly Dictionary<string, string> EmptyFiles = new Dictionary<string, string>
        {
            ["paths.xml"] = "<?xml version=\"1.0\" encoding=\"utf-8\"?>\r\n<Paths>\r\n</Paths>",
            ["autosteering.xml"] = "<?xml version=\"1.0\" encoding=\"utf-8\"?>\r\n<ArrayOfTAutoTrainPattern />",
            ["trains/data.xml"] = "<?xml version=\"1.0\" encoding=\"utf-8\"?>\r\n<ArrayOfTTrain />",
        };

        /// <summary>Whether a timetable entry belongs to the catalog. Paths are '/'-separated, relative to the timetable.</summary>
        static bool IsCatalog(string rel)
        {
            var parts = rel.Split('/');
            if (parts.Length == 1) return CatalogFiles.Contains(parts[0], StringComparer.OrdinalIgnoreCase); // root files
            if (parts.Length == 2) return CatalogFiles.Contains(parts[1], StringComparer.OrdinalIgnoreCase); // <Region>/file
            return CatalogFolders.Contains(parts[1], StringComparer.OrdinalIgnoreCase);                      // <Region>/folder/...
        }

        /// <summary>
        /// The game's built-in timetable (resource "default_timetable" of its data DLL) as a folder the packer
        /// and <see cref="TimetableBase"/> read: the catalog only, with empty trains, paths and steering
        /// rules and no parked trains. The packer never changes this resource, so a patched DLL works too.
        /// </summary>
        public static string DefaultTimetableDir(string dll)
        {
            string dir = Path.Combine(CacheDir, "default_timetable");
            string stampFile = dir + ".stamp";
            string stamp = Stamp(dll) + "|" + TimetableFormat;
            lock (Gate)
            {
                if (Fresh(stampFile, stamp) && File.Exists(Path.Combine(dir, "manifest.xml"))) return dir;
                byte[] zipBytes = ReadDllResource(dll, "default_timetable");
                if (Directory.Exists(dir)) Directory.Delete(dir, true);
                Directory.CreateDirectory(dir);
                string root = Path.GetFullPath(dir) + Path.DirectorySeparatorChar;
                var regions = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                using (var zip = new ZipFile(new MemoryStream(zipBytes)))
                    foreach (ZipEntry e in zip)
                    {
                        string rel = e.Name.Replace('\\', '/').TrimStart('/');
                        if (rel.Contains("/")) regions.Add(rel.Split('/')[0]);
                        if (!e.IsFile || !IsCatalog(rel)) continue;
                        string target = Path.GetFullPath(Path.Combine(dir, rel.Replace('/', Path.DirectorySeparatorChar)));
                        if (!target.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue; // zip slip
                        Directory.CreateDirectory(Path.GetDirectoryName(target));
                        File.WriteAllBytes(target, Read(zip, e));
                    }
                var utf8 = new UTF8Encoding(false);
                foreach (var region in regions)
                    foreach (var kv in EmptyFiles)
                    {
                        string target = Path.Combine(dir, region, kv.Key.Replace('/', Path.DirectorySeparatorChar));
                        Directory.CreateDirectory(Path.GetDirectoryName(target));
                        File.WriteAllText(target, kv.Value, utf8);
                    }
                File.WriteAllText(stampFile, stamp);
                return dir;
            }
        }

        static byte[] ReadDllResource(string dll, string key)
        {
            var asm = AssemblyDefinition.ReadAssembly(dll, new ReaderParameters { InMemory = true });
            foreach (var res in asm.MainModule.Resources.OfType<EmbeddedResource>())
            {
                if (!res.Name.EndsWith(".resources", StringComparison.Ordinal)) continue;
                using (var reader = new ResourceReader(new MemoryStream(res.GetResourceData())))
                {
                    var en = reader.GetEnumerator();
                    bool found = false;
                    while (en.MoveNext()) if ((string)en.Key == key) { found = true; break; }
                    if (!found) continue;
                    reader.GetResourceData(key, out _, out byte[] data);
                    // byte[] resources are stored with a 4-byte length prefix
                    return data.Skip(4).ToArray();
                }
            }
            throw new Exception("Resource '" + key + "' not found in " + Path.GetFileName(dll) + ".");
        }
    }
}
