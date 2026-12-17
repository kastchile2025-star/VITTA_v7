using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

[assembly: AssemblyTitle("VITTA")]
[assembly: AssemblyProduct("VITTA")]
[assembly: AssemblyDescription("Lanzador de VITTA para Windows")]
[assembly: AssemblyVersion("2.0.0.0")]

internal static class Launcher
{
    [STAThread]
    private static int Main(string[] args)
    {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        string runtime = Path.Combine(root, "runtime", "pythonw.exe");
        string application = Path.Combine(root, "app", "vitta_escritorio.pyw");
        if (!File.Exists(runtime) || !File.Exists(application))
        {
            MessageBox.Show("Extrae todo el archivo ZIP antes de abrir VITTA.exe.", "VITTA",
                            MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        }

        string options = args.Length == 1 && args[0] == "--no-browser" ? " --no-browser" : "";
        try
        {
            var start = new ProcessStartInfo(runtime, "\"" + application + "\"" + options);
            start.WorkingDirectory = Path.GetDirectoryName(application);
            start.UseShellExecute = false;
            start.CreateNoWindow = true;
            using (Process.Start(start)) { }
            return 0;
        }
        catch (System.ComponentModel.Win32Exception error)
        {
            MessageBox.Show("No se pudo abrir VITTA.\n\n" + error.Message, "VITTA",
                            MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
