// Tile graphics from a Signalsoft game's system_*.dat. Used by the desktop app (sprite sheet built at
// runtime) and by "LayoutPack tiles" (single SVG files for the editor's dev server), so both crop the
// tiles the same way.
using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using System.Text.RegularExpressions;
using ICSharpCode.SharpZipLib.Zip;

public static class SystemData
{
    // How the game protects system_*.dat: outer zip (AES, password) → inner zip (same password) →
    // every file XORed with 147.
    const string Password = "Ti1R3E3eg433kK51Cs7b";
    const byte Xor = 147;

    /// <summary>One tile: its name, the attributes of its &lt;svg&gt; element and what is inside it.</summary>
    public sealed class Tile
    {
        public string Id;
        public string Attributes; // without xmlns, xmlns:xlink, version, width, height, id; viewBox cropped
        public string Body;

        public string ToSymbol() => "<symbol id=\"" + Id + "\"" + Attributes + ">" + Body + "</symbol>";

        public string ToSvgFile() =>
            "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n" +
            "<svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\"" + Attributes + ">" +
            Body + "</svg>\n";
    }

    // The game draws every tile on a 3×3 canvas (viewBox "0 0 290.66 183") with the tile itself in the
    // middle cell. The editor expects the viewBox to be that middle cell (TILE in useSpriteCache.ts) and
    // measures anything drawn outside it, so the viewBox is cropped.
    const string TileViewBox = "96.886 60.999 96.887 61.002";
    // Text fields that span two cells: middle cell plus the one to its right.
    static readonly HashSet<string> WideTiles = new HashSet<string>
    {
        "text_description_long", "straight_trainnumberdescriptor_newdigits_text",
    };
    const string WideViewBox = "96.886 60.999 193.774 61.002";
    // Drawn over the whole canvas on purpose; left as they are.
    static readonly HashSet<string> FullTiles = new HashSet<string>
    {
        "signal_shunt_left_rightside_rightS59", "PANELSBETINDICATORS_vorlage_S59",
    };

    static readonly Regex SvgOpen = new Regex(@"<svg\b[^>]*>", RegexOptions.IgnoreCase);
    static readonly Regex DropAttr = new Regex(@"\s(?:xmlns|xmlns:xlink|version|width|height|id)\s*=\s*(""[^""]*""|'[^']*')", RegexOptions.IgnoreCase);
    static readonly Regex ViewBoxAttr = new Regex(@"\sviewBox\s*=\s*(""[^""]*""|'[^']*')", RegexOptions.IgnoreCase);
    static readonly Regex EnableBackground = new Regex(@"\senable-background\s*=\s*(""[^""]*""|'[^']*')", RegexOptions.IgnoreCase);

    static string CropViewBox(string id, string attrs)
    {
        if (FullTiles.Contains(id)) return attrs;
        string vb = " viewBox=\"" + (WideTiles.Contains(id) ? WideViewBox : TileViewBox) + "\"";
        attrs = EnableBackground.Replace(attrs, "");
        return ViewBoxAttr.IsMatch(attrs) ? ViewBoxAttr.Replace(attrs, vb) : attrs + vb;
    }

    /// <summary>The tile SVGs at the top level of the .dat (subfolders hold other graphics).</summary>
    public static List<Tile> Tiles(string dat)
    {
        var tiles = new List<Tile>();
        foreach (var (name, bytes) in Files(dat))
        {
            if (name.Contains("/") || !name.EndsWith(".svg", StringComparison.OrdinalIgnoreCase)) continue;
            string text = Encoding.UTF8.GetString(bytes).TrimStart('﻿');
            var open = SvgOpen.Match(text);
            int close = text.LastIndexOf("</svg>", StringComparison.OrdinalIgnoreCase);
            if (!open.Success || close < open.Index) continue;
            string id = name.Substring(0, name.Length - 4);
            tiles.Add(new Tile
            {
                Id = id,
                Attributes = CropViewBox(id, DropAttr.Replace(open.Value.Substring(4, open.Value.Length - 5), "")),
                Body = text.Substring(open.Index + open.Length, close - open.Index - open.Length),
            });
        }
        if (tiles.Count == 0) throw new Exception(Path.GetFileName(dat) + " contains no tile graphics.");
        return tiles;
    }

    /// <summary>The sprite sheet the editor loads from /icons/tiles-sprite.svg: one &lt;symbol&gt; per tile.</summary>
    public static byte[] SpriteSheet(string dat)
    {
        var sb = new StringBuilder();
        sb.Append("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n");
        sb.Append("<svg xmlns=\"http://www.w3.org/2000/svg\" xmlns:xlink=\"http://www.w3.org/1999/xlink\" width=\"0\" height=\"0\">\n<defs>\n");
        foreach (var t in Tiles(dat)) sb.Append(t.ToSymbol()).Append('\n');
        sb.Append("</defs>\n</svg>\n");
        return Encoding.UTF8.GetBytes(sb.ToString());
    }

    /// <summary>Writes every tile as its own .svg into <paramref name="outDir"/> (emptied first). Returns the count.</summary>
    public static int WriteTiles(string dat, string outDir)
    {
        var tiles = Tiles(dat);
        if (Directory.Exists(outDir))
            foreach (var f in Directory.GetFiles(outDir, "*.svg")) File.Delete(f);
        Directory.CreateDirectory(outDir);
        var utf8 = new UTF8Encoding(false);
        foreach (var t in tiles) File.WriteAllText(Path.Combine(outDir, t.Id + ".svg"), t.ToSvgFile(), utf8);
        return tiles.Count;
    }

    /// <summary>The game's system data file: system_de.dat, else any system_*.dat; null if there is none.</summary>
    public static string Find(string gameDir)
    {
        if (string.IsNullOrEmpty(gameDir) || !Directory.Exists(gameDir)) return null;
        string de = Path.Combine(gameDir, "system_de.dat");
        if (File.Exists(de)) return de;
        var all = Directory.GetFiles(gameDir, "system_*.dat");
        Array.Sort(all, StringComparer.OrdinalIgnoreCase);
        return all.Length > 0 ? all[0] : null;
    }

    /// <summary>All files of the .dat, decrypted.</summary>
    static IEnumerable<(string name, byte[] data)> Files(string dat)
    {
        byte[] inner;
        using (var outer = new ZipFile(dat) { Password = Password })
        {
            if (outer.Count == 0) throw new Exception(Path.GetFileName(dat) + " is empty.");
            inner = Read(outer, outer[0]);
        }
        using (var zip = new ZipFile(new MemoryStream(inner)) { Password = Password })
        {
            foreach (ZipEntry e in zip)
            {
                if (!e.IsFile) continue;
                byte[] b = Read(zip, e);
                for (int i = 0; i < b.Length; i++) b[i] ^= Xor;
                yield return (e.Name, b);
            }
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
}
