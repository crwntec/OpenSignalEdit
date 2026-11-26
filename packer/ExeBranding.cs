// Branding of the game exe in the copied game folder: window title, exe / assembly name (with the
// satellite resource assemblies and the .exe.config), Win32 version info and the Explorer icon.

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Formatters;
using System.Runtime.Serialization.Formatters.Binary;
using System.Text;
using Mono.Cecil;
using Mono.Cecil.Cil;

static class ExeBranding
{
    const string OriginalTitle = "Zentralstellwerk Würzburg Hbf";

    /// <summary>
    /// Patches the game exe in <paramref name="dir"/>; returns the path of the exe to start.
    /// <paramref name="preferredExe"/> (file name) picks the exe when the folder has several game exes,
    /// e.g. "Zentralstellwerk Würzburg Hbf.exe" next to "... DEMO.exe".
    /// </summary>
    public static string Apply(string dir, Branding brand, string preferredExe = null)
    {
        var resolver = new DefaultAssemblyResolver();
        resolver.AddSearchDirectory(dir);
        var rp = new ReaderParameters { InMemory = true, AssemblyResolver = resolver };

        // The game exe is the .NET exe with Main.SetIconAndTitle. A file already carrying the new name is
        // the result of an earlier export and gets overwritten from the freshly copied original.
        string target = brand.ExeName == null ? null : Path.Combine(dir, brand.ExeName + ".exe");
        var found = new List<(string exe, AssemblyDefinition asm)>();
        foreach (var exe in Directory.GetFiles(dir, "*.exe"))
        {
            if (target != null && exe.Equals(target, StringComparison.OrdinalIgnoreCase)) continue;
            AssemblyDefinition a;
            try { a = AssemblyDefinition.ReadAssembly(exe, rp); }
            catch (BadImageFormatException) { continue; } // native, e.g. uninst.exe
            if (!a.MainModule.GetTypes().Any(t => t.Methods.Any(m => m.Name == "SetIconAndTitle"))) continue;
            found.Add((exe, a));
        }
        if (found.Count == 0) throw new Exception("Branding: no game exe (with Main.SetIconAndTitle) found in " + dir);
        // Several game exes (full version, DEMO, own modifications): the preferred one, else the only
        // one that is not a DEMO.
        var pick = found.Where(f => preferredExe != null && Path.GetFileName(f.exe).Equals(preferredExe, StringComparison.OrdinalIgnoreCase)).ToList();
        if (pick.Count == 0) pick = found.Count == 1 ? found : found.Where(f => Path.GetFileName(f.exe).IndexOf("DEMO", StringComparison.OrdinalIgnoreCase) < 0).ToList();
        if (pick.Count != 1)
            throw new Exception("Branding: several game exes found, cannot tell which to brand: " +
                string.Join(", ", found.Select(f => Path.GetFileName(f.exe))));
        string src = pick[0].exe;
        AssemblyDefinition asm = pick[0].asm;
        target = target ?? src;
        string oldName = asm.Name.Name;

        // 1. window title
        int hits = 0;
        foreach (var m in asm.MainModule.GetTypes().SelectMany(t => t.Methods).Where(m => m.Name == "SetIconAndTitle" && m.HasBody))
            foreach (var ins in m.Body.Instructions)
            {
                // Builds differ: some set Text = "<game name>", others Text = Application.ProductName.
                // Both push one string, so ldstr replaces either. A literal counts when it is the game
                // name we know or goes straight into set_Text (other games have other names).
                bool literal = ins.OpCode == OpCodes.Ldstr &&
                    ((string)ins.Operand == OriginalTitle ||
                     ins.Next != null && (ins.Next.OpCode == OpCodes.Call || ins.Next.OpCode == OpCodes.Callvirt) &&
                     ins.Next.Operand is MethodReference setter && setter.Name == "set_Text");
                bool product = ins.OpCode == OpCodes.Call && ins.Operand is MethodReference mr
                    && mr.Name == "get_ProductName" && mr.DeclaringType.FullName == "System.Windows.Forms.Application";
                if (!literal && !product) continue;
                ins.OpCode = OpCodes.Ldstr;
                ins.Operand = brand.Name;
                hits++;
            }
        Console.WriteLine(hits > 0 ? $"Branding: window title set to '{brand.Name}'."
                                   : "WARNING: Branding: Main.SetIconAndTitle sets no known title; title unchanged.");

        // 2. assembly identity and the attributes Application.ProductName / About read
        if (brand.ExeName != null)
        {
            asm.Name.Name = brand.ExeName;
            asm.MainModule.Name = brand.ExeName + ".exe";
            // Patched builds can reference their own types through an AssemblyRef to the old name
            // ("…DEMO, Version=0.0.0.0"); after the rename that would no longer resolve.
            foreach (var r in asm.MainModule.AssemblyReferences.Where(r => r.Name == oldName))
            {
                r.Name = brand.ExeName;
                Console.WriteLine("Branding: self-reference " + oldName + " -> " + brand.ExeName);
            }
            foreach (var ca in asm.CustomAttributes)
            {
                string n = ca.AttributeType.FullName;
                if ((n == "System.Reflection.AssemblyTitleAttribute" || n == "System.Reflection.AssemblyProductAttribute")
                    && ca.ConstructorArguments.Count == 1)
                    ca.ConstructorArguments[0] = new CustomAttributeArgument(ca.ConstructorArguments[0].Type, brand.Name);
            }
        }
        asm.Write(target);
        if (!target.Equals(src, StringComparison.OrdinalIgnoreCase)) File.Delete(src);

        if (brand.ExeName != null)
        {
            // 3. config file belongs to the exe file name
            string cfg = src + ".config";
            if (File.Exists(cfg))
            {
                File.Copy(cfg, target + ".config", true);
                if (!cfg.Equals(target + ".config", StringComparison.OrdinalIgnoreCase)) File.Delete(cfg);
            }

            // 4. other assemblies of the game that reference the exe by name
            foreach (var dll in Directory.GetFiles(dir, "*.dll"))
            {
                AssemblyDefinition d;
                try { d = AssemblyDefinition.ReadAssembly(dll, rp); }
                catch (BadImageFormatException) { continue; }
                var refs = d.MainModule.AssemblyReferences.Where(r => r.Name == oldName).ToList();
                if (refs.Count == 0) continue;
                foreach (var r in refs) r.Name = brand.ExeName;
                d.Write(dll);
                Console.WriteLine("Branding: reference to " + oldName + " renamed in " + Path.GetFileName(dll));
            }

            // 5. satellite assemblies are found by the main assembly's name: <name>.resources.dll
            foreach (var sub in Directory.GetDirectories(dir))
            {
                string sat = Path.Combine(sub, oldName + ".resources.dll");
                if (!File.Exists(sat)) continue;
                var s = AssemblyDefinition.ReadAssembly(sat, new ReaderParameters { InMemory = true });
                s.Name.Name = brand.ExeName + ".resources";
                s.MainModule.Name = brand.ExeName + ".resources.dll";
                string dest = Path.Combine(sub, brand.ExeName + ".resources.dll");
                s.Write(dest);
                if (!dest.Equals(sat, StringComparison.OrdinalIgnoreCase)) File.Delete(sat);
                Console.WriteLine("Branding: satellite " + Path.GetFileName(sub) + "\\" + Path.GetFileName(dest));
            }
        }

        // 5. native resources: version info (Explorer, task manager) and the Explorer icon
        Dictionary<string, string> strings = null;
        if (brand.ExeName != null)
            strings = new Dictionary<string, string>
            {
                ["ProductName"] = brand.Name,
                ["FileDescription"] = brand.Name,
                ["InternalName"] = brand.ExeName + ".exe",
                ["OriginalFilename"] = brand.ExeName + ".exe",
            };
        Win32Res.Update(target, strings, brand.IconFile);

        if (brand.ExeName != null)
            Console.WriteLine($"Branding: {Path.GetFileName(src)} ({oldName}) -> {Path.GetFileName(target)} ({brand.ExeName})");
        return target;
    }
}

/// <summary>
/// The game runs on the .NET 2.0 runtime, so resources must name System.Drawing 2.0.0.0: in the
/// resource type table and inside the BinaryFormatter payload. This packer runs on .NET 4, whose
/// ResourceWriter and BinaryFormatter would write 4.0.0.0, which the game cannot load.
/// </summary>
static class Net20
{
    const string Drawing = "System.Drawing, Version=2.0.0.0, Culture=neutral, PublicKeyToken=b03f5f7f11d50a3a";
    public const string Bitmap = "System.Drawing.Bitmap, " + Drawing;
    public const string Icon = "System.Drawing.Icon, " + Drawing;

    sealed class Binder : SerializationBinder
    {
        public override void BindToName(Type t, out string assemblyName, out string typeName)
        {
            typeName = null; // keep
            assemblyName = t.Assembly.GetName().Name == "System.Drawing" ? Drawing : null;
        }
        public override Type BindToType(string assemblyName, string typeName) => null;
    }

    public static byte[] Serialize(object o)
    {
        var bf = new BinaryFormatter { Binder = new Binder(), AssemblyFormat = FormatterAssemblyStyle.Full };
        using (var ms = new MemoryStream())
        {
            bf.Serialize(ms, o);
            byte[] data = ms.ToArray();
            if (Encoding.UTF8.GetString(data).Contains("Version=4.0.0.0"))
                throw new Exception("Net20: serialized " + o.GetType().Name + " still references a 4.0 assembly.");
            return data;
        }
    }
}

/// <summary>Native (Win32) resources of a PE file: VS_VERSIONINFO strings and the main icon group.</summary>
static class Win32Res
{
    const int RT_ICON = 3, RT_GROUP_ICON = 14, RT_VERSION = 16;

    [DllImport("kernel32", SetLastError = true, CharSet = CharSet.Unicode)]
    static extern IntPtr LoadLibraryEx(string file, IntPtr reserved, uint flags);
    [DllImport("kernel32", SetLastError = true)] static extern bool FreeLibrary(IntPtr h);
    [DllImport("kernel32", SetLastError = true)] static extern IntPtr FindResourceEx(IntPtr h, IntPtr type, IntPtr name, ushort lang);
    [DllImport("kernel32", SetLastError = true)] static extern IntPtr LoadResource(IntPtr h, IntPtr res);
    [DllImport("kernel32", SetLastError = true)] static extern IntPtr LockResource(IntPtr data);
    [DllImport("kernel32", SetLastError = true)] static extern uint SizeofResource(IntPtr h, IntPtr res);
    delegate bool EnumNameProc(IntPtr h, IntPtr type, IntPtr name, IntPtr param);
    delegate bool EnumLangProc(IntPtr h, IntPtr type, IntPtr name, ushort lang, IntPtr param);
    [DllImport("kernel32", SetLastError = true)] static extern bool EnumResourceNames(IntPtr h, IntPtr type, EnumNameProc cb, IntPtr param);
    [DllImport("kernel32", SetLastError = true)] static extern bool EnumResourceLanguages(IntPtr h, IntPtr type, IntPtr name, EnumLangProc cb, IntPtr param);
    [DllImport("kernel32", SetLastError = true, CharSet = CharSet.Unicode)] static extern IntPtr BeginUpdateResource(string file, bool deleteExisting);
    [DllImport("kernel32", SetLastError = true)] static extern bool UpdateResource(IntPtr h, IntPtr type, IntPtr name, ushort lang, byte[] data, uint size);
    [DllImport("kernel32", SetLastError = true)] static extern bool EndUpdateResource(IntPtr h, bool discard);

    /// <summary>A resource name: an integer id or a string.</summary>
    sealed class ResName : IDisposable
    {
        public readonly int Id = -1; public readonly string Text; IntPtr str;
        public ResName(IntPtr p) { if ((long)p >> 16 == 0) Id = (int)p; else Text = Marshal.PtrToStringUni(p); }
        public ResName(int id) { Id = id; }
        public IntPtr Ptr => Id >= 0 ? (IntPtr)Id : (str != IntPtr.Zero ? str : (str = Marshal.StringToHGlobalUni(Text)));
        public void Dispose() { if (str != IntPtr.Zero) Marshal.FreeHGlobal(str); str = IntPtr.Zero; }
        public override string ToString() => Id >= 0 ? "#" + Id : Text;
    }

    sealed class Res { public int Type; public ResName Name; public ushort Lang; public byte[] Data; }

    static List<Res> ReadAll(string file, params int[] types)
    {
        IntPtr h = LoadLibraryEx(file, IntPtr.Zero, 0x2 | 0x20); // AS_DATAFILE | AS_IMAGE_RESOURCE
        if (h == IntPtr.Zero) throw new Exception("Win32Res: cannot open " + file + " (" + Marshal.GetLastWin32Error() + ")");
        var list = new List<Res>();
        try
        {
            foreach (int type in types)
            {
                var names = new List<ResName>();
                EnumResourceNames(h, (IntPtr)type, (m, t, n, p) => { names.Add(new ResName(n)); return true; }, IntPtr.Zero);
                foreach (var name in names)
                {
                    var langs = new List<ushort>();
                    EnumResourceLanguages(h, (IntPtr)type, name.Ptr, (m, t, n, l, p) => { langs.Add(l); return true; }, IntPtr.Zero);
                    foreach (var lang in langs)
                    {
                        IntPtr r = FindResourceEx(h, (IntPtr)type, name.Ptr, lang);
                        var data = new byte[SizeofResource(h, r)];
                        Marshal.Copy(LockResource(LoadResource(h, r)), data, 0, data.Length);
                        list.Add(new Res { Type = type, Name = name, Lang = lang, Data = data });
                    }
                }
            }
        }
        finally { FreeLibrary(h); }
        return list;
    }

    /// <summary>Replaces version strings (null = keep) and the first icon group (null = keep).</summary>
    public static void Update(string file, Dictionary<string, string> strings, byte[] ico)
    {
        if (strings == null && ico == null) return;
        var all = ReadAll(file, RT_VERSION, RT_GROUP_ICON, RT_ICON);
        var updates = new List<(int type, ResName name, ushort lang, byte[] data)>();

        if (strings != null)
        {
            var ver = all.Where(r => r.Type == RT_VERSION).ToList();
            if (ver.Count == 0) Console.WriteLine("WARNING: Branding: exe has no version resource.");
            foreach (var r in ver)
            {
                var root = VerNode.Parse(r.Data, 0);
                int n = root.SetStrings(strings);
                updates.Add((RT_VERSION, r.Name, r.Lang, root.ToBytes()));
                Console.WriteLine($"Branding: version info: {n} strings set.");
            }
        }

        if (ico != null)
        {
            var group = all.FirstOrDefault(r => r.Type == RT_GROUP_ICON);
            ushort lang = group?.Lang ?? 1033;
            var groupName = group?.Name ?? new ResName(1);
            if (group != null) // drop the images of the old group
            {
                int count = BitConverter.ToUInt16(group.Data, 4);
                for (int i = 0; i < count; i++)
                {
                    int id = BitConverter.ToUInt16(group.Data, 6 + 14 * i + 12);
                    foreach (var img in all.Where(x => x.Type == RT_ICON && x.Name.Id == id))
                        updates.Add((RT_ICON, img.Name, img.Lang, null));
                }
            }
            int nextId = all.Where(x => x.Type == RT_ICON).Select(x => x.Name.Id).DefaultIfEmpty(0).Max() + 1;
            int entries = BitConverter.ToUInt16(ico, 4);
            var grp = new MemoryStream();
            var gw = new BinaryWriter(grp);
            gw.Write((short)0); gw.Write((short)1); gw.Write((short)entries);
            for (int i = 0; i < entries; i++)
            {
                int e = 6 + 16 * i;
                int size = BitConverter.ToInt32(ico, e + 8), offset = BitConverter.ToInt32(ico, e + 12);
                var img = new byte[size];
                Buffer.BlockCopy(ico, offset, img, 0, size);
                gw.Write(ico, e, 12);              // width, height, colours, reserved, planes, bpp, size
                gw.Write((ushort)(nextId + i));    // nID instead of the file offset
                updates.Add((RT_ICON, new ResName(nextId + i), lang, img));
            }
            updates.Add((RT_GROUP_ICON, groupName, lang, grp.ToArray()));
            Console.WriteLine($"Branding: Explorer icon replaced ({entries} sizes, group {groupName}).");
        }

        IntPtr h = BeginUpdateResource(file, false);
        if (h == IntPtr.Zero) throw new Exception("Win32Res: BeginUpdateResource failed (" + Marshal.GetLastWin32Error() + ")");
        try
        {
            foreach (var u in updates)
                if (!UpdateResource(h, (IntPtr)u.type, u.name.Ptr, u.lang, u.data, (uint)(u.data?.Length ?? 0)))
                    throw new Exception($"Win32Res: UpdateResource {u.type}/{u.name} failed ({Marshal.GetLastWin32Error()})");
        }
        catch { EndUpdateResource(h, true); throw; }
        if (!EndUpdateResource(h, false)) throw new Exception("Win32Res: EndUpdateResource failed (" + Marshal.GetLastWin32Error() + ")");
        foreach (var r in all) r.Name.Dispose();
    }

    /// <summary>One node of a VS_VERSIONINFO tree (wLength, wValueLength, wType, key, value, children).</summary>
    sealed class VerNode
    {
        public string Key; public int Type; public byte[] Value; public int ValueLength;
        public readonly List<VerNode> Children = new List<VerNode>();

        static int Align(int o) => (o + 3) & ~3;

        public static VerNode Parse(byte[] b, int o)
        {
            int len = BitConverter.ToUInt16(b, o), vlen = BitConverter.ToUInt16(b, o + 2);
            var n = new VerNode { Type = BitConverter.ToUInt16(b, o + 4), ValueLength = vlen };
            int p = o + 6, start = p;
            while (BitConverter.ToUInt16(b, p) != 0) p += 2;
            n.Key = Encoding.Unicode.GetString(b, start, p - start);
            p = Align(p + 2);
            int vbytes = n.Type == 1 ? vlen * 2 : vlen;
            vbytes = Math.Min(vbytes, Math.Max(0, o + len - p));
            n.Value = new byte[vbytes];
            Buffer.BlockCopy(b, p, n.Value, 0, vbytes);
            p = Align(p + vbytes);
            while (p < o + len)
            {
                var c = Parse(b, p);
                n.Children.Add(c);
                p = Align(p + BitConverter.ToUInt16(b, p));
            }
            return n;
        }

        public int SetStrings(Dictionary<string, string> strings)
        {
            int n = 0;
            if (Type == 1 && strings.TryGetValue(Key, out string v) && Children.Count == 0)
            {
                Value = Encoding.Unicode.GetBytes(v + "\0");
                ValueLength = v.Length + 1;
                n++;
            }
            foreach (var c in Children) n += c.SetStrings(strings);
            return n;
        }

        public byte[] ToBytes()
        {
            var ms = new MemoryStream();
            var w = new BinaryWriter(ms);
            w.Write((ushort)0); w.Write((ushort)ValueLength); w.Write((ushort)Type);
            w.Write(Encoding.Unicode.GetBytes(Key + "\0"));
            while (ms.Length % 4 != 0) w.Write((byte)0);
            w.Write(Value);
            foreach (var c in Children)
            {
                while (ms.Length % 4 != 0) w.Write((byte)0);
                w.Write(c.ToBytes());
            }
            byte[] r = ms.ToArray();
            BitConverter.GetBytes((ushort)r.Length).CopyTo(r, 0);
            return r;
        }
    }
}
