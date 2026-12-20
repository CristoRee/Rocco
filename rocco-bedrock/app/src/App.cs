// Junta todo: el juego (Bridge), el cerebro (Brain), la voz (Voice) y el oido (Ears).
using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace Rocco
{
    public static class App
    {
        public const string Version = "1.0.0";
        private static readonly object Lock = new object();
        private static Bridge bridge;
        private static readonly Dictionary<string, string> Blocks = new Dictionary<string, string>();

        public static string PortError = "";
        public static event Action Changed;
        /// <summary>Desde el juego apretaron "Claves y ajustes".</summary>
        public static event Action ShowRequested;

        public static int Port { get { return (int)Settings.Number("puerto"); } }
        public static string ConnectCommand { get { return "/connect localhost:" + Port; } }
        public static bool Connected { get { Bridge b = bridge; return b != null && b.Ready; } }
        /// <summary>Se conecto, pero en ese mundo no esta el complemento.</summary>
        public static bool WrongWorld { get { Bridge b = bridge; return b != null && !b.Ready; } }
        public static string Player { get { Bridge b = bridge; return b == null ? "" : b.Player; } }

        public static void Start()
        {
            Voice.Start();
            Voice.Started += line => Send("t", "voz", "on", true);
            Voice.Ended += line => { Send("t", "voz", "on", false); if (Voice.LastError != "") Tell(false); };
            Voice.Failed += error => { Send("t", "problema", "de", "voz", "texto", error); Tell(false); };

            Ears.Enabled = () => Connected;
            Ears.Listening += on => Send("t", "escucha", "on", on);
            Ears.Nothing += () => Send("t", "escucha", "on", false, "como", "nothing");
            Ears.NotReady += () => Send("t", "escucha", "on", false, "como", "falta");
            Ears.Toggled += on => Send("t", "escucha", "on", on, "como", on ? "on" : "off");
            Ears.Heard += text => Send("t", "oido", "texto", text, "por", "mic");
            Ears.Failed += error => { Send("t", "problema", "de", "mic", "texto", error); Tell(false); };
            Ears.Start();

            Settings.Changed += () => Tell(true);
            try { GameSocket.Listen(Port, OnConnected); }
            catch (SocketException) { PortError = Tr.T("El puerto {0} está ocupado. ¿Ya tenés la app abierta?", Port); }
        }

        private static void OnConnected(GameSocket socket)
        {
            var b = new Bridge(socket);
            b.Message += m => OnMessage(b, m);
            b.Chat += (who, text) => { if (who == b.Player) b.Send("t", "oido", "texto", text, "por", "chat"); };
            b.Placed += Voice.Place;
            b.StateChanged += RaiseChanged;
            b.Ended += () =>
            {
                lock (Lock) if (bridge == b) bridge = null;
                Voice.Stop();
                Log.Info("Minecraft se desconecto.");
                RaiseChanged();
            };
            Bridge old;
            lock (Lock) { old = bridge; bridge = b; }
            if (old != null) old.Close();
            Log.Info("Minecraft se conecto.");
            b.Start();
            RaiseChanged();
        }

        private static void RaiseChanged() { var handler = Changed; if (handler != null) handler(); }
        private static void Send(params object[] pairs) { Bridge b = bridge; if (b != null) b.Send(pairs); }

        // ------------------------------------------------------------ como anda todo

        public static string KeyName { get { return new KeysConverter().ConvertToString((Keys)(int)Settings.Number("mic.tecla")); } }

        private static Dictionary<string, object> Status(bool fresh)
        {
            List<Provider> ready = Brain.Candidates();
            string brain = ready.Count == 0 ? "" : Brain.LastUsed != "" ? Brain.LastUsed : ready[0].Label;
            return Json.Obj("t", "estado", "nuevo", fresh, "ia", ready.Count > 0, "voz", Voice.Usable, "emociones", Voice.Emotions, "mic", Ears.Ready, "tecla", KeyName, "libres", Settings.Get("mic.modo") == "manoslibres",
                "detalle", Json.Obj(
                    "ia", Json.Obj("con", brain, "error", Brain.LastError),
                    "voz", Json.Obj("con", Voice.Ready ? Voice.Fish ? "Fish Audio" : Settings.Get("vozpropia.modelo") : "", "error", Voice.LastError, "apagada", !Settings.On("voz.activa"), "volumen", Settings.Number("voz.volumen")),
                    "mic", Json.Obj("con", Ears.Ready ? Ears.Deepgram ? "Deepgram" : Settings.Get("micpropio.modelo") : "", "error", Ears.LastError, "apagado", !Settings.On("mic.activo"))));
        }

        /// <summary>Le cuenta al juego como esta todo. 'fresh': cambio algo de los ajustes.</summary>
        private static void Tell(bool fresh)
        {
            Bridge b = bridge;
            if (b == null || !b.Ready || b.Player == "") return;
            var pairs = new List<object>();
            foreach (var pair in Status(fresh)) { pairs.Add(pair.Key); pairs.Add(pair.Value); }
            b.Send(pairs.ToArray());
            RaiseChanged();
        }

        // ------------------------------------------------------------ lo que pide el juego

        private static void OnMessage(Bridge b, Dictionary<string, object> m)
        {
            switch (Json.Str(m, "t"))
            {
                case "hola":
                    b.Player = Json.Str(m, "jugador");
                    lock (Blocks) Blocks.Clear();
                    Log.Info("Hola, " + (b.Player == "" ? "?" : "jugador") + ".");
                    b.Send("t", "persona", "notas", LoadNotes(b.Player));
                    Tell(true);
                    break;
                case "bloque":
                    lock (Blocks) Blocks[Json.Str(m, "k")] = Json.Str(m, "d");
                    break;
                case "pensar":
                    Think(b, m);
                    break;
                case "decir":
                    Voice.Say(Json.Str(m, "id"), Json.Str(m, "texto"));
                    break;
                case "calla":
                    Voice.Stop();
                    break;
                case "persona":
                    SaveNotes(b.Player, Json.Get(m, "notas"));
                    break;
                case "ajuste":
                    // Desde el juego solo se tocan estos: las claves, nunca.
                    string name = Json.Str(m, "k");
                    if (name == "voz.activa" || name == "mic.activo" || name == "voz.volumen") Settings.Set(name, Json.Str(m, "v"));
                    if (name == "voz.activa" && !Settings.On("voz.activa")) Voice.Stop();
                    break;
                case "abrir":
                    var handler = ShowRequested;
                    if (handler != null) handler();
                    break;
            }
        }

        private static void Think(Bridge b, Dictionary<string, object> m)
        {
            int id = (int)Json.Num(m, "id");
            var ask = new ChatAsk { Question = Json.Str(m, "pregunta"), Hurry = Json.Flag(m, "apuro", true) };
            lock (Blocks)
            {
                string system;
                Blocks.TryGetValue(Json.Str(m, "sistema"), out system);
                ask.System = Regex.Replace(system ?? "", @"\{\{(\w+)\}\}", match =>
                {
                    string value = Json.Str(m, "con." + match.Groups[1].Value), block;
                    return value.StartsWith("@") && Blocks.TryGetValue(value.Substring(1), out block) ? block : value;
                });
            }
            foreach (object turn in Json.List(m, "charla")) ask.History.Add(new[] { Json.Str(turn, "0"), Json.Str(turn, "1") });
            Task.Run(async () =>
            {
                ChatReply reply;
                bool hadError = Brain.LastError != "";
                DateTime from = DateTime.UtcNow;
                try { reply = await Brain.Ask(ask).ConfigureAwait(false); }
                catch (Exception e) { reply = ChatReply.Bad(Failure.Unreadable, Web.Why(e, "IA")); }
                Log.Info("La IA " + (reply.Ok ? "contesto" : "fallo") + " en " + (int)(DateTime.UtcNow - from).TotalMilliseconds + " ms");
                b.Send("t", "respuesta", "id", id, "ok", reply.Ok, "texto", reply.Text ?? "", "tipo", reply.Failure.ToString(), "error", reply.Error);
                // Solo si cambio algo: cada mensaje de mas gasta cupo.
                if (!reply.Ok || hadError) Tell(false);
            });
        }

        // ------------------------------------------------------------ lo que recuerda de vos en todos los mundos

        private static string NotesFile(string player)
        {
            return Path.Combine(Settings.Folder, "memoria", Regex.Replace(player == "" ? "jugador" : player, @"[^\w\- ]", "_") + ".json");
        }

        private static object LoadNotes(string player)
        {
            try { if (File.Exists(NotesFile(player))) return Json.Read(File.ReadAllText(NotesFile(player), Encoding.UTF8)); }
            catch (Exception) { }
            return new object[0];
        }

        private static void SaveNotes(string player, object notes)
        {
            if (notes == null) return;
            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(NotesFile(player)));
                File.WriteAllText(NotesFile(player), Json.Write(notes), Encoding.UTF8);
            }
            catch (Exception e) { Log.Info("No pude guardar la memoria: " + e.GetType().Name); }
        }
    }

    /// <summary>Deja prendidos los WebSockets en las opciones de Minecraft (de fabrica vienen apagados).</summary>
    public static class GameOptions
    {
        private const string Line = "websockets_enabled:";

        public static List<string> Files()
        {
            var found = new List<string>();
            string roaming = Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            foreach (string users in new[] { Path.Combine(roaming, "Minecraft Bedrock", "Users"), Path.Combine(roaming, "Minecraft Bedrock Preview", "Users") })
                if (Directory.Exists(users)) foreach (string user in Directory.GetDirectories(users)) found.Add(Path.Combine(user, "games", "com.mojang", "minecraftpe", "options.txt"));
            found.Add(Path.Combine(local, "Packages", "Microsoft.MinecraftUWP_8wekyb3d8bbwe", "LocalState", "games", "com.mojang", "minecraftpe", "options.txt"));
            return found.FindAll(File.Exists);
        }

        /// <summary>null si no encuentra Minecraft; si no, si ya estan prendidos en todas.</summary>
        public static bool? Enabled()
        {
            List<string> files = Files();
            if (files.Count == 0) return null;
            // Cada cuenta que entro en el juego tiene el suyo: manda el que se uso ultimo.
            files.Sort((a, b) => File.GetLastWriteTimeUtc(b).CompareTo(File.GetLastWriteTimeUtc(a)));
            return Read(files[0]).Contains(Line + "1");
        }

        private static string Read(string file) { try { return File.ReadAllText(file); } catch (IOException) { return ""; } }

        /// <summary>Con el juego cerrado (si no, al cerrarse pisa el cambio).</summary>
        public static bool Enable()
        {
            if (Game.Running()) return false;
            foreach (string f in Files())
            {
                string text = Read(f);
                if (text == "") continue;
                string done = text.Contains(Line) ? Regex.Replace(text, "(?m)^" + Line + @"\d", Line + "1") : text.TrimEnd() + "\r\n" + Line + "1\r\n";
                if (done != text) File.WriteAllText(f, done, new UTF8Encoding(false));
            }
            return Enabled() == true;
        }
    }
}
