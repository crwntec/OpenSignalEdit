// LayoutPack: zips a folder of layout files (password protected, flat) and swaps the result
// into the embedded "Layout" resource of the game's data DLL (NWH_data.dll for Würzburg, RK_data.dll
// for Karlsruhe, ...: whichever DLL has a .resources stream with a "Layout" entry).
//
// Usage:
//   LayoutPack <layoutDir> <sourceDll> <outputDll> [--timetable <baseTimetableDir>] [--in-place] [--exe <name.exe>]
//   LayoutPack tiles <gameDir> <outDir>
//
//   tiles        writes the game's tile graphics (from its system_*.dat) as single SVG files, cropped
//                the way the editor expects (see SystemData.cs). The editor's dev server builds its
//                sprite sheet from them; the files stay local and never go into the repository.
//
//   layoutDir    folder with the layout files (infrastructure.xml, panel.xml, ...). Flat; subfolders are ignored.
//   sourceDll    a PRISTINE copy of the data DLL (never modified by this tool)
//   outputDll    where to write the patched DLL (e.g. the game folder's data DLL)
//   --in-place   with branding: brand the game folder of outputDll itself instead of a copy of it
//                (used by the editor, which already exports into its own copy of the game).
//   --exe        with branding: which game exe to brand when the folder has several (full version and DEMO).
//   --timetable  an extracted .timetable folder (manifest.xml, UNIVERSAL/...). It is zipped (no password)
//                into the layout zip as "default_timetable.zip", with UNIVERSAL/trains/data.xml replaced by
//                <layoutDir>/timetable/trains.xml when that exists. Sim.LoadTimeTableFromResource reads
//                rmPanel.GetObject("default_timetable"), and the layout zip (ExternalResourceManager) is
//                asked before the DLL's own resource, so this replaces the built-in timetable.
//
// Branding (optional): when <layoutDir>/branding/branding.xml exists
// (<Branding><Name/><Folder/><ExeName/></Branding>), the output goes to a COPY of the game folder instead:
// <parent of outputDll's folder>/<Folder>. The game folder is copied there and the DLL is written into the
// copy. The images startImage / appIcon / aboutImage found in <layoutDir>/branding/ (png, jpg, bmp; appIcon
// also .ico) replace the DLL resources of the same name (Main.GetStartImage etc. read them from
// NWH_data.Würzburg.resources), serialized for the game's .NET 2.0 runtime. ExeBranding.cs sets the window
// title and, with ExeName, renames the exe, its assembly, satellites and config, and rewrites the version
// info and Explorer icon. The original game folder is left alone.

using System;
using System.Collections;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Resources;
using System.Xml.Linq;
using ICSharpCode.SharpZipLib.Zip;
using Mono.Cecil;
using Mono.Cecil.Cil;

public static class Program
{
    const string Password = "xJCGSPfQprwFB57";
    const string LayoutKey = "Layout";
    const string TimetableEntry = "default_timetable.zip"; // WAD key "default_timetable"
    const string TrainsEntry = "UNIVERSAL/trains/data.xml";

    // Keys the game was confirmed to need (see LayoutDocumentation.md section 6). Extend as you learn more.
    static readonly string[] RequiredKeys =
    {
        "infrastructure", "panel", "platforms", "routenetwork",
        "visibilitygroups", "catenaryGroups", "commsystem", "simManifest"
    };

    static int Main(string[] args) => Run(args);

    /// <summary>Same as the command line; output goes to Console.Out / Console.Error. Returns the exit code.</summary>
    public static int Run(string[] args)
    {
        if (args.Length > 0 && args[0] == "tiles") return Tiles(args);

        var positional = new List<string>();
        string timetableDir = null;
        bool inPlace = false;
        string preferredExe = null;
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--timetable" && i + 1 < args.Length) timetableDir = args[++i];
            else if (args[i] == "--in-place") inPlace = true;
            else if (args[i] == "--exe" && i + 1 < args.Length) preferredExe = args[++i];
            else positional.Add(args[i]);
        }
        if (positional.Count != 3)
        {
            Console.WriteLine("Usage: LayoutPack <layoutDir> <sourceDll> <outputDll> [--timetable <baseTimetableDir>] [--in-place] [--exe <name.exe>]");
            return 2;
        }

        string layoutDir = positional[0], srcDll = positional[1], outDll = positional[2];

        try
        {
            if (!Directory.Exists(layoutDir)) throw new Exception("Layout folder not found: " + layoutDir);
            if (!File.Exists(srcDll)) throw new Exception("Source DLL not found: " + srcDll);
            if (Path.GetFullPath(srcDll).Equals(Path.GetFullPath(outDll), StringComparison.OrdinalIgnoreCase))
                throw new Exception("Output must differ from the source DLL (keep a pristine copy as the source).");

            string outDir = Path.GetDirectoryName(Path.GetFullPath(outDll));
            if (!Directory.Exists(outDir))
                throw new Exception("Output folder not found: " + outDir +
                    "\n(If it contains characters like 'ü' and looks garbled, the path was mangled by a batch file's encoding.)");

            // 0. branding: redirect the output into a copy of the game folder
            Branding brand = Branding.Load(Path.Combine(layoutDir, "branding"));
            if (brand != null && !inPlace)
            {
                string copyDir = Path.Combine(Path.GetDirectoryName(outDir), brand.Folder);
                if (Path.GetFullPath(copyDir).TrimEnd('\\', '/').Equals(outDir.TrimEnd('\\', '/'), StringComparison.OrdinalIgnoreCase))
                    throw new Exception("Branding folder must differ from the game folder it is copied from.");
                int copied = CopyGameFolder(outDir, copyDir, Path.GetFileName(outDll));
                Console.WriteLine($"Branding: copied {copied} files of {outDir} to {copyDir}");
                outDll = Path.Combine(copyDir, Path.GetFileName(outDll));
                outDir = copyDir;
            }

            // 1. zip (the timetable becomes one more entry)
            byte[] timetable = timetableDir == null ? null : BuildTimetableZip(timetableDir, layoutDir);
            byte[] zip = BuildZip(layoutDir, timetable, out List<string> keys);
            Console.WriteLine($"Zip: {keys.Count} entries, {zip.Length:N0} bytes");

            // 2. swap into the DLL
            var asm = AssemblyDefinition.ReadAssembly(srcDll, new ReaderParameters { InMemory = true });
            var mod = asm.MainModule;

            int idx = -1;
            for (int i = 0; i < mod.Resources.Count; i++)
            {
                if (mod.Resources[i] is EmbeddedResource er && er.Name.EndsWith(".resources", StringComparison.Ordinal)
                    && ResourceNames(er.GetResourceData()).Contains(LayoutKey))
                {
                    if (idx >= 0) throw new Exception("More than one resource contains a 'Layout' entry.");
                    idx = i;
                }
            }
            if (idx < 0) throw new Exception("No embedded .resources stream with a 'Layout' entry found.");

            var old = (EmbeddedResource)mod.Resources[idx];
            byte[] oldRes = old.GetResourceData();
            var replace = new Dictionary<string, Action<ResourceWriter>> { [LayoutKey] = w => w.AddResource(LayoutKey, zip) };
            if (brand != null) brand.AddImages(replace);
            byte[] newRes = ReplaceEntries(oldRes, replace, out int count);
            mod.Resources[idx] = new EmbeddedResource(old.Name, old.Attributes, newRes);

            try { asm.Write(outDll); }
            catch (IOException ex) { throw new Exception("Could not write " + outDll + " (is the game still running?): " + ex.Message); }

            Console.WriteLine($"Resource '{old.Name}': {count} entries rewritten, replaced: {string.Join(", ", replace.Keys)}.");

            // 3. verify by reading the written file back
            Verify(outDll, old.Name, oldRes, zip, new HashSet<string>(replace.Keys));
            if (brand != null)
            {
                string exe = ExeBranding.Apply(outDir, brand, preferredExe);
                Console.WriteLine("Branding: start " + exe + " to play the copy.");
            }
            Console.WriteLine("OK: " + outDll);
            return 0;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine("ERROR: " + ex.Message);
            return 1;
        }
    }

    static int Tiles(string[] args)
    {
        if (args.Length != 3)
        {
            Console.WriteLine("Usage: LayoutPack tiles <gameDir> <outDir>");
            return 2;
        }
        try
        {
            string dat = SystemData.Find(args[1]) ?? throw new Exception("No system_*.dat in " + args[1] + ".");
            int n = SystemData.WriteTiles(dat, args[2]);
            Console.WriteLine($"Tiles: {n} SVGs from {dat} written to {Path.GetFullPath(args[2])}");
            return 0;
        }
        catch (Exception ex)
        {
            Console.Error.WriteLine("ERROR: " + ex.Message);
            return 1;
        }
    }

    static byte[] BuildZip(string dir, byte[] timetable, out List<string> keys)
    {
        if (Directory.GetDirectories(dir).Length > 0)
            Console.WriteLine("Note: subfolders are ignored (the game flattens paths anyway).");

        var files = Directory.GetFiles(dir)
            .Where(f => !f.EndsWith(".bak", StringComparison.OrdinalIgnoreCase)) // .bak files shadow real keys
            .OrderBy(f => f, StringComparer.Ordinal)
            .ToList();

        // Same key rule as Main.LoadWADData: file name without extension, spaces -> '_', case-sensitive, first wins.
        var byKey = new Dictionary<string, string>();
        foreach (var f in files)
        {
            string key = Path.GetFileNameWithoutExtension(f).Replace(' ', '_');
            if (byKey.TryGetValue(key, out string other))
                throw new Exception($"Key collision '{key}': '{Path.GetFileName(other)}' and '{Path.GetFileName(f)}'.");
            byKey[key] = f;
        }

        if (timetable != null)
        {
            string key = Path.GetFileNameWithoutExtension(TimetableEntry);
            if (byKey.TryGetValue(key, out string other))
                throw new Exception($"Key collision '{key}': '{Path.GetFileName(other)}' and the generated {TimetableEntry}.");
            byKey[key] = TimetableEntry;
        }

        var missing = RequiredKeys.Where(k => !byKey.ContainsKey(k)).ToList();
        if (missing.Count > 0)
            Console.WriteLine("WARNING: missing keys the game is known to need: " + string.Join(", ", missing));

        using (var ms = new MemoryStream())
        {
            using (var zs = new ZipOutputStream(ms) { Password = Password, IsStreamOwner = false })
            {
                zs.SetLevel(6); // password set and no AES key size on the entry => traditional ZipCrypto
                foreach (var f in files)
                    PutEntry(zs, Path.GetFileName(f), File.ReadAllBytes(f));
                if (timetable != null)
                    PutEntry(zs, TimetableEntry, timetable);
            }
            keys = byKey.Keys.ToList();
            return ms.ToArray();
        }
    }

    static void PutEntry(ZipOutputStream zs, string name, byte[] data)
    {
        zs.PutNextEntry(new ZipEntry(name)
        {
            DateTime = new DateTime(2020, 1, 1), // deterministic output
            Size = data.Length
        });
        zs.Write(data, 0, data.Length);
        zs.CloseEntry();
    }

    /// <summary>
    /// Zips an extracted timetable folder the way the game reads it (TimetableDataCollection.Read via
    /// DotNetZip): no password, '/' separated paths relative to the folder. UNIVERSAL/trains/data.xml
    /// comes from the editor when &lt;layoutDir&gt;/timetable/trains.xml exists.
    /// </summary>
    static byte[] BuildTimetableZip(string baseDir, string layoutDir)
    {
        string root = Path.GetFullPath(baseDir).TrimEnd('\\', '/');
        if (!File.Exists(Path.Combine(root, "manifest.xml")))
            throw new Exception("Not a timetable folder (no manifest.xml): " + root);

        var entries = new SortedDictionary<string, byte[]>(StringComparer.Ordinal);
        foreach (var f in Directory.GetFiles(root, "*", SearchOption.AllDirectories))
        {
            string rel = f.Substring(root.Length + 1).Replace('\\', '/');
            if (rel.EndsWith(".bak", StringComparison.OrdinalIgnoreCase)) continue;
            entries[rel] = File.ReadAllBytes(f);
        }

        string trainsFile = Path.Combine(layoutDir, "timetable", "trains.xml");
        if (File.Exists(trainsFile))
        {
            entries[TrainsEntry] = File.ReadAllBytes(trainsFile);
            Console.WriteLine("Timetable: trains from " + trainsFile);
        }
        else
        {
            Console.WriteLine("Timetable: no " + trainsFile + ", keeping the base timetable's trains.");
        }

        if (!entries.TryGetValue(TrainsEntry, out byte[] trains))
            throw new Exception("Timetable has no " + TrainsEntry + ".");
        CheckManifest(entries["manifest.xml"]);
        CheckTrains(trains);

        using (var ms = new MemoryStream())
        {
            using (var zs = new ZipOutputStream(ms) { IsStreamOwner = false })
            {
                zs.SetLevel(6);
                foreach (var e in entries) PutEntry(zs, e.Key, e.Value);
            }
            Console.WriteLine($"Timetable: {entries.Count} files from {root}, {ms.Length:N0} bytes zipped");
            return ms.ToArray();
        }
    }

    static void CheckTrains(byte[] xml)
    {
        XDocument doc;
        try { doc = XDocument.Load(new MemoryStream(xml)); }
        catch (Exception ex) { throw new Exception(TrainsEntry + " is not valid XML: " + ex.Message); }
        if (doc.Root?.Name.LocalName != "ArrayOfTTrain")
            throw new Exception(TrainsEntry + ": root must be <ArrayOfTTrain>, found <" + doc.Root?.Name.LocalName + ">.");
        var trains = doc.Root.Elements("TTrain").ToList();
        var layouts = trains.SelectMany(t => t.Elements("EP")).Select(e => (string)e.Attribute("Layout")).Distinct();
        Console.WriteLine($"Timetable: {trains.Count} trains, EP layouts: {string.Join(", ", layouts)}");
    }

    // ReadStops only reads <Region>/trains/data.xml when the manifest says the trains are bundled.
    static void CheckManifest(byte[] xml)
    {
        var doc = XDocument.Load(new MemoryStream(xml));
        if (!string.Equals((string)doc.Root?.Element("BundledTrains"), "true", StringComparison.OrdinalIgnoreCase))
            throw new Exception("manifest.xml must have <BundledTrains>true</BundledTrains> for trains/data.xml to be read.");
    }

    static List<string> ResourceNames(byte[] resBytes)
    {
        var names = new List<string>();
        try
        {
            using (var reader = new ResourceReader(new MemoryStream(resBytes)))
            {
                var en = reader.GetEnumerator();
                while (en.MoveNext()) names.Add((string)en.Key); // Key only: never deserializes values
            }
        }
        catch { /* not a .resources stream */ }
        return names;
    }

    static byte[] ReplaceEntries(byte[] oldRes, Dictionary<string, Action<ResourceWriter>> replace, out int count)
    {
        var names = ResourceNames(oldRes);
        var unknown = replace.Keys.Where(k => !names.Contains(k)).ToList();
        if (unknown.Count > 0) throw new Exception("Resource entries not found: " + string.Join(", ", unknown));
        using (var reader = new ResourceReader(new MemoryStream(oldRes)))
        {
            var ms = new MemoryStream();
            var writer = new ResourceWriter(ms);
            foreach (var name in names)
            {
                if (replace.TryGetValue(name, out var add))
                {
                    add(writer);
                }
                else
                {
                    // raw copy: keeps every other entry byte-identical, whatever its type
                    reader.GetResourceData(name, out string type, out byte[] data);
                    writer.AddResourceData(name, type, data);
                }
            }
            writer.Generate();
            count = names.Count;
            return ms.ToArray();
        }
    }

    static void Verify(string outDll, string resName, byte[] oldRes, byte[] zip, HashSet<string> replaced)
    {
        var asm = AssemblyDefinition.ReadAssembly(outDll, new ReaderParameters { InMemory = true });
        var er = asm.MainModule.Resources.OfType<EmbeddedResource>().FirstOrDefault(r => r.Name == resName)
                 ?? throw new Exception("Verify: resource missing in output.");
        byte[] newRes = er.GetResourceData();

        var oldNames = ResourceNames(oldRes);
        var newNames = ResourceNames(newRes);
        if (!oldNames.OrderBy(n => n).SequenceEqual(newNames.OrderBy(n => n)))
            throw new Exception("Verify: entry names differ between original and patched resources.");

        using (var o = new ResourceReader(new MemoryStream(oldRes)))
        using (var n = new ResourceReader(new MemoryStream(newRes)))
        {
            foreach (var name in oldNames.Where(x => !replaced.Contains(x)))
            {
                o.GetResourceData(name, out string ot, out byte[] od);
                n.GetResourceData(name, out string nt, out byte[] nd);
                if (ot != nt || !od.SequenceEqual(nd))
                    throw new Exception("Verify: entry '" + name + "' changed unexpectedly.");
            }

            byte[] stored = null;
            var en = n.GetEnumerator();
            while (en.MoveNext())
                if ((string)en.Key == LayoutKey) stored = en.Value as byte[];
            if (stored == null || !stored.SequenceEqual(zip))
                throw new Exception("Verify: stored Layout bytes differ from the zip that was built.");
        }

        // open the zip the way the game does: with the password
        using (var zf = new ZipFile(new MemoryStream(zip)) { Password = Password })
        {
            if (!zf.TestArchive(true)) throw new Exception("Verify: zip failed the integrity test with the password.");
            Console.WriteLine($"Verify: {oldNames.Count - replaced.Count} other entries unchanged, zip opens with password ({zf.Count} files).");

            var tt = zf.GetEntry(TimetableEntry);
            if (tt != null)
            {
                using (var s = zf.GetInputStream(tt))
                using (var buf = new MemoryStream())
                {
                    s.CopyTo(buf);
                    using (var inner = new ZipFile(new MemoryStream(buf.ToArray())))
                    {
                        if (!inner.TestArchive(true)) throw new Exception("Verify: " + TimetableEntry + " failed the integrity test.");
                        if (inner.GetEntry("manifest.xml") == null || inner.GetEntry(TrainsEntry) == null)
                            throw new Exception("Verify: " + TimetableEntry + " lacks manifest.xml or " + TrainsEntry + ".");
                        Console.WriteLine($"Verify: {TimetableEntry} opens without password ({inner.Count} files).");
                    }
                }
            }
        }
    }

    /* ------------------------------ branding ------------------------------ */

    /// <summary>
    /// Copies the game folder into the branded copy, overwriting what is there, so the copy always
    /// runs the same exe and libraries as its source. Backups (*.bak) and the DLL that is written
    /// next are skipped.
    /// </summary>
    static int CopyGameFolder(string from, string to, string skipFile)
    {
        int n = 0;
        string root = Path.GetFullPath(from).TrimEnd('\\', '/');
        foreach (var f in Directory.GetFiles(root, "*", SearchOption.AllDirectories))
        {
            string rel = f.Substring(root.Length + 1);
            if (rel.EndsWith(".bak", StringComparison.OrdinalIgnoreCase)) continue;
            if (rel.Equals(skipFile, StringComparison.OrdinalIgnoreCase)) continue;
            string dest = Path.Combine(to, rel);
            Directory.CreateDirectory(Path.GetDirectoryName(dest));
            try { File.Copy(f, dest, true); }
            catch (IOException ex) { throw new Exception("Could not copy to " + dest + " (is the copy still running?): " + ex.Message); }
            n++;
        }
        return n;
    }
}

/// <summary>Contents of &lt;layoutDir&gt;/branding/: branding.xml plus optional images.</summary>
sealed class Branding
{
    public string Name, Folder, Dir;
    public string ExeName; // new exe / assembly name without ".exe", or null to keep the original

    // resource name -> size in the original DLL; other sizes are scaled to it
    static readonly (string key, int w, int h)[] Images = { ("startImage", 944, 680), ("aboutImage", 389, 494) };
    static readonly int[] IconSizes = { 16, 24, 32, 48, 64 };

    public static Branding Load(string dir)
    {
        string file = Path.Combine(dir, "branding.xml");
        if (!File.Exists(file)) return null;
        var root = XDocument.Load(file).Root;
        var b = new Branding
        {
            Dir = dir,
            Name = ((string)root?.Element("Name"))?.Trim(),
            Folder = ((string)root?.Element("Folder"))?.Trim(),
            ExeName = ((string)root?.Element("ExeName"))?.Trim(),
        };
        if (string.IsNullOrEmpty(b.ExeName)) b.ExeName = null;
        else
        {
            if (b.ExeName.EndsWith(".exe", StringComparison.OrdinalIgnoreCase)) b.ExeName = b.ExeName.Substring(0, b.ExeName.Length - 4);
            if (b.ExeName.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || b.ExeName.StartsWith(".") || b.ExeName.Contains(","))
                throw new Exception("branding.xml: <ExeName> must be a plain file name without commas, got '" + b.ExeName + "'.");
        }
        if (string.IsNullOrEmpty(b.Name)) throw new Exception("branding.xml: <Name> is empty.");
        if (string.IsNullOrEmpty(b.Folder) || b.Folder.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || b.Folder.StartsWith("."))
            throw new Exception("branding.xml: <Folder> must be a plain folder name, got '" + b.Folder + "'.");
        Console.WriteLine($"Branding: '{b.Name}' into folder '{b.Folder}'");
        return b;
    }

    string Find(string key, params string[] exts) =>
        exts.Select(e => Path.Combine(Dir, key + e)).FirstOrDefault(File.Exists);

    public void AddImages(Dictionary<string, Action<ResourceWriter>> replace)
    {
        foreach (var (key, w, h) in Images)
        {
            string f = Find(key, ".png", ".jpg", ".jpeg", ".bmp");
            if (f == null) continue;
            Bitmap bmp = LoadBitmap(f);
            if (bmp.Width != w || bmp.Height != h)
            {
                Console.WriteLine($"Branding: {key} is {bmp.Width}x{bmp.Height}, scaled to {w}x{h}.");
                bmp = Scale(bmp, w, h);
            }
            byte[] data = Net20.Serialize(bmp);
            replace[key] = wr => wr.AddResourceData(key, Net20.Bitmap, data);
        }

        if (IconFile != null)
        {
            byte[] data = Net20.Serialize(new Icon(new MemoryStream(IconFile)));
            replace["appIcon"] = wr => wr.AddResourceData("appIcon", Net20.Icon, data);
        }
    }

    /// <summary>appIcon as .ico bytes (given, or built from an image), or null for the original icon.</summary>
    public byte[] IconFile
    {
        get
        {
            if (iconFile != null) return iconFile;
            string ico = Find("appIcon", ".ico");
            string img = ico == null ? Find("appIcon", ".png", ".jpg", ".jpeg", ".bmp") : null;
            if (ico != null) iconFile = File.ReadAllBytes(ico);
            else if (img != null) iconFile = BuildIco(LoadBitmap(img));
            return iconFile;
        }
    }
    byte[] iconFile;

    static Bitmap LoadBitmap(string file)
    {
        using (var img = Image.FromStream(new MemoryStream(File.ReadAllBytes(file))))
            return new Bitmap(img); // detached from the stream
    }

    static Bitmap Scale(Bitmap src, int w, int h)
    {
        var dst = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(dst))
        {
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.PixelOffsetMode = PixelOffsetMode.HighQuality;
            g.CompositingQuality = CompositingQuality.HighQuality;
            g.DrawImage(src, 0, 0, w, h);
        }
        return dst;
    }

    /// <summary>ICO with 32bpp BMP entries in several sizes; the image is fitted into the square, centred.</summary>
    static byte[] BuildIco(Bitmap src)
    {
        var entries = new List<byte[]>();
        foreach (int size in IconSizes)
        {
            using (var bmp = new Bitmap(size, size, PixelFormat.Format32bppArgb))
            {
                using (var g = Graphics.FromImage(bmp))
                {
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    float k = Math.Min((float)size / src.Width, (float)size / src.Height);
                    float w = src.Width * k, h = src.Height * k;
                    g.DrawImage(src, (size - w) / 2, (size - h) / 2, w, h);
                }
                var ms = new MemoryStream();
                var bw = new BinaryWriter(ms);
                // BITMAPINFOHEADER; the height covers colour and AND mask
                bw.Write(40); bw.Write(size); bw.Write(size * 2);
                bw.Write((short)1); bw.Write((short)32);
                bw.Write(0); bw.Write(0); bw.Write(0); bw.Write(0); bw.Write(0); bw.Write(0);
                for (int y = size - 1; y >= 0; y--) // bottom-up BGRA
                    for (int x = 0; x < size; x++)
                    {
                        Color c = bmp.GetPixel(x, y);
                        bw.Write(c.B); bw.Write(c.G); bw.Write(c.R); bw.Write(c.A);
                    }
                int maskRow = ((size + 31) / 32) * 4; // AND mask all 0: the alpha channel does the work
                bw.Write(new byte[maskRow * size]);
                entries.Add(ms.ToArray());
            }
        }
        var outMs = new MemoryStream();
        var o = new BinaryWriter(outMs);
        o.Write((short)0); o.Write((short)1); o.Write((short)entries.Count);
        int offset = 6 + 16 * entries.Count;
        for (int i = 0; i < entries.Count; i++)
        {
            int size = IconSizes[i];
            o.Write((byte)size); o.Write((byte)size);
            o.Write((byte)0); o.Write((byte)0); o.Write((short)1); o.Write((short)32);
            o.Write(entries[i].Length); o.Write(offset);
            offset += entries[i].Length;
        }
        foreach (var e in entries) o.Write(e);
        return outMs.ToArray();
    }
}
