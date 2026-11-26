using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Text.RegularExpressions;

namespace OpenSignalEdit.Desktop
{
    /// <summary>
    /// Consist templates, physics and activity codes of the base timetable for the editor's pickers.
    /// Read by the editor as BaseInfo (editor/src/core/timetable/validate.ts).
    /// </summary>
    static class TimetableBase
    {
        public sealed class Template { public int Id { get; set; } public string Description { get; set; } }
        public sealed class Physics { public int Id { get; set; } public string Name { get; set; } }
        public sealed class Info
        {
            public string Dir { get; set; }
            public List<Template> Templates { get; set; }
            public List<Physics> Physics { get; set; }
            public List<string> ActivityCodes { get; set; }
        }

        static string Attr(string tag, string name)
        {
            var m = Regex.Match(tag, @"\s" + name + "=\"([^\"]*)\"");
            return m.Success ? m.Groups[1].Value : null;
        }

        static string Unescape(string s) => WebUtility.HtmlDecode(s ?? "");

        public static Info Read(string dir)
        {
            string uni = Path.Combine(dir, "UNIVERSAL");
            if (!Directory.Exists(uni)) throw new Exception("Base timetable not found: " + uni);

            var templates = new List<Template>();
            string ct = Path.Combine(uni, "consisttemplates", "data.xml");
            if (File.Exists(ct))
                foreach (Match m in Regex.Matches(File.ReadAllText(ct), @"<TConsistTemplate\s[^>]*>"))
                    if (int.TryParse(Attr(m.Value, "ID"), out int id))
                        templates.Add(new Template { Id = id, Description = Unescape(Attr(m.Value, "Description")) });

            var physics = new List<Physics>();
            string ph = Path.Combine(uni, "physics");
            if (Directory.Exists(ph))
                foreach (var f in Directory.GetFiles(ph, "*.xml"))
                {
                    string xml = File.ReadAllText(f);
                    var id = Regex.Match(xml, @"<ID>(\d+)</ID>");
                    if (id.Success)
                        physics.Add(new Physics
                        {
                            Id = int.Parse(id.Groups[1].Value),
                            Name = Unescape(Regex.Match(xml, "<Name>([^<]*)</Name>").Groups[1].Value),
                        });
                }

            string codesFile = Path.Combine(uni, "activityCodes.xml");
            var codes = File.Exists(codesFile)
                ? Regex.Matches(File.ReadAllText(codesFile), "<Code>([^<]*)</Code>").Cast<Match>()
                    .Select(m => Unescape(m.Groups[1].Value)).ToList()
                : new List<string>();

            return new Info
            {
                Dir = dir,
                Templates = templates.OrderBy(t => t.Id).ToList(),
                Physics = physics.OrderBy(p => p.Id).ToList(),
                ActivityCodes = codes,
            };
        }
    }
}
