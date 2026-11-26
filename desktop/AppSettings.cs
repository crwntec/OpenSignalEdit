using System;
using System.IO;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace OpenSignalEdit.Desktop
{
    /// <summary>
    /// Per-installation settings, kept in %LOCALAPPDATA%\OpenSignalEdit\settings.json.
    /// The selected game (any Signalsoft instance) is only read; exports go into a copy of it under
    /// <see cref="ExportRoot"/>, where no administrator rights are needed.
    /// </summary>
    sealed class AppSettings
    {
        /// <summary>%LOCALAPPDATA%\OpenSignalEdit, or LAYOUTMAKER_DATA (for tests).</summary>
        public static readonly string DataDir =
            Environment.GetEnvironmentVariable("LAYOUTMAKER_DATA") is string d && d != ""
                ? Path.GetFullPath(d)
                : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "OpenSignalEdit");
        public static readonly string ExportDir = Path.Combine(DataDir, "export");
        static readonly string FilePath = Path.Combine(DataDir, "settings.json");

        /// <summary>Folder of the selected game installation (read only).</summary>
        public string GameDir { get; set; }
        /// <summary>File name of the game's data DLL (the one holding the "Layout" resource), detected on selection.</summary>
        public string DataDll { get; set; }
        /// <summary>Where exported copies of the game go; null = Documents\OpenSignalEdit.</summary>
        public string ExportRoot { get; set; }
        /// <summary>Custom base timetable folder; null = the game's built-in timetable from its data DLL.</summary>
        public string TimetableDir { get; set; }
        /// <summary>Project file opened or saved last; reopened on start.</summary>
        public string LastProject { get; set; }
        /// <summary>Game copy written by the last export, and the exe to start it.</summary>
        public string LastExportDir { get; set; }
        public string LastExportExe { get; set; }

        [JsonIgnore] public string InstanceName => string.IsNullOrEmpty(GameDir) ? null : Path.GetFileName(GameDir.TrimEnd('\\', '/'));
        [JsonIgnore] public string GameDll =>
            string.IsNullOrEmpty(GameDir) || string.IsNullOrEmpty(DataDll) ? null : Path.Combine(GameDir, DataDll);
        [JsonIgnore] public bool GameDirOk => GameDll != null && File.Exists(GameDll);
        [JsonIgnore] public string ExportRootOrDefault => !string.IsNullOrEmpty(ExportRoot) ? ExportRoot
            : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments), "OpenSignalEdit");
        [JsonIgnore] public bool TimetableDirOk =>
            !string.IsNullOrEmpty(TimetableDir) && File.Exists(Path.Combine(TimetableDir, "manifest.xml"));

        public static AppSettings Load()
        {
            try
            {
                if (File.Exists(FilePath))
                    return JsonSerializer.Deserialize<AppSettings>(File.ReadAllText(FilePath)) ?? new AppSettings();
            }
            catch (Exception) { /* broken file: start over */ }
            return new AppSettings();
        }

        public void Save()
        {
            Directory.CreateDirectory(DataDir);
            File.WriteAllText(FilePath, JsonSerializer.Serialize(this, new JsonSerializerOptions { WriteIndented = true }));
        }
    }
}
