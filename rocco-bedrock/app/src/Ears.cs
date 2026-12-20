// El oido: manteniendo la tecla (V) adentro de Minecraft graba lo que decis, y Deepgram (o un servicio propio
// compatible con OpenAI, como Whisper en Groq) lo pasa a texto. MicRecorder, Deepgram y OpenAiTranscribe de Java.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace Rocco
{
    public static class Game
    {
        [StructLayout(LayoutKind.Sequential)]
        private struct CursorInfo { public int Size, Flags; public IntPtr Cursor; public int X, Y; }

        [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
        [DllImport("user32.dll")] private static extern bool GetCursorInfo(ref CursorInfo info);
        [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int key);

        private static IntPtr lastWindow;
        private static bool lastIsGame;

        public static bool InFront()
        {
            IntPtr window = GetForegroundWindow();
            if (window == lastWindow) return lastIsGame;
            lastWindow = window;
            lastIsGame = false;
            uint id;
            GetWindowThreadProcessId(window, out id);
            try { using (Process p = Process.GetProcessById((int)id)) lastIsGame = p.ProcessName.StartsWith("Minecraft", StringComparison.OrdinalIgnoreCase) && !p.ProcessName.Contains("Launcher"); }
            catch (Exception) { }
            return lastIsGame;
        }

        public static bool Running()
        {
            Process[] found = Process.GetProcessesByName("Minecraft.Windows");
            foreach (Process p in found) p.Dispose();
            return found.Length > 0;
        }

        /// <summary>Con el chat, el menu o un cofre abierto se ve la flecha del mouse: ahi la tecla es para escribir.</summary>
        public static bool MenuOpen()
        {
            var info = new CursorInfo { Size = Marshal.SizeOf(typeof(CursorInfo)) };
            return GetCursorInfo(ref info) && (info.Flags & 1) != 0;
        }

        public static bool KeyDown(int key) { return (GetAsyncKeyState(key) & 0x8000) != 0; }
    }

    /// <summary>Manos libres: decide donde empieza y donde termina lo que dijiste, segun el ruido que hay en la pieza.</summary>
    public sealed class VoiceGate
    {
        /// <summary>Menos que esto nunca es voz (un microfono bajito en una pieza callada da unos 50).</summary>
        private const double Least = 180;
        private readonly int longest, pause;
        private readonly Queue<byte[]> before = new Queue<byte[]>();
        private MemoryStream audio;
        private double noise = 60, quietest;
        private int loud, silent, count;

        /// <summary>Lo mas largo que graba y cuanto silencio lo corta, en bloques.</summary>
        public VoiceGate(int longest, int pause) { this.longest = longest; this.pause = pause; }

        public bool Open { get { return audio != null; } }

        public void Reset() { audio = null; before.Clear(); loud = 0; }

        /// <summary>Un bloque mas del microfono. Devuelve lo grabado cuando terminaste de hablar.</summary>
        public byte[] Push(byte[] frame, double level)
        {
            double limit = Math.Max(Least, noise * 3);
            if (audio == null)
            {
                double learn = level > limit ? 0.002 : 0.03;
                noise += (level - noise) * learn;
                before.Enqueue(frame);
                while (before.Count > 8) before.Dequeue();
                loud = level > limit ? loud + 1 : 0;
                if (loud < 3) return null;
                audio = new MemoryStream();
                foreach (byte[] old in before) audio.Write(old, 0, old.Length);
                count = before.Count;
                before.Clear();
                silent = 0;
                quietest = level;
                return null;
            }
            audio.Write(frame, 0, frame.Length);
            quietest = Math.Min(quietest, level);
            silent = level > limit * 0.6 ? 0 : silent + 1;
            if (silent < pause && ++count < longest) return null;
            byte[] said = audio.ToArray();
            // Llego al tope sin un solo silencio: era ruido (un ventilador), y desde ahora no cuenta como voz.
            bool hum = silent < pause;
            Reset();
            if (!hum) return said;
            noise = Math.Max(noise, quietest);
            return null;
        }
    }

    public static class Ears
    {
        private const int MaxSeconds = 30;
        private const int TailMs = 250;
        private const int SilenceMs = 1200;

        public static string LastError = "";
        /// <summary>true: empezo a escuchar; false: termino.</summary>
        public static event Action<bool> Listening;
        public static event Action<string> Heard;
        public static event Action<string> Failed;
        /// <summary>No se entendio nada (silencio o ruido).</summary>
        public static event Action Nothing;
        /// <summary>Apreto la tecla sin haber puesto la clave.</summary>
        public static event Action NotReady;
        /// <summary>En el modo manos libres: prendido o apagado.</summary>
        public static event Action<bool> Toggled;
        public static Func<bool> Enabled = () => true;

        public static bool Deepgram { get { return Settings.Get("mic.con") != "propio"; } }

        public static bool Ready
        {
            get { return Settings.On("mic.activo") && (Deepgram ? Settings.Get("deepgram.clave") != "" : Settings.Get("micpropio.url") != "" && (Settings.Get("micpropio.clave") != "" || !Settings.Get("micpropio.url").Contains("api."))); }
        }

        public static void Start() { new Thread(Loop) { IsBackground = true, Name = "Oido" }.Start(); }

        private static bool Talking() { return Enabled() && Game.InFront() && Game.KeyDown((int)Settings.Number("mic.tecla")); }

        private static void Loop()
        {
            while (true)
            {
                Thread.Sleep(15);
                try
                {
                    if (!Settings.On("mic.activo") || !Talking() || Game.MenuOpen()) continue;
                    if (!Ready)
                    {
                        Raise(NotReady);
                        while (Talking()) Thread.Sleep(30);
                        continue;
                    }
                    if (Settings.Get("mic.modo") == "manoslibres") HandsFree();
                    else WhileHeld();
                }
                catch (InvalidOperationException e) { Fail(e.Message); WaitRelease(); }
                catch (Exception e) { Log.Info("Oido: " + e); WaitRelease(); }
            }
        }

        private static void WaitRelease() { while (Talking()) Thread.Sleep(30); }

        private static void WhileHeld()
        {
            var audio = new MemoryStream();
            double loudest = 0;
            using (var mic = new Microphone())
            {
                Raise(Listening, true);
                Voice.Ducked = true;
                try
                {
                    // Se suelta la tecla un pelito antes de terminar la palabra: se graba un cachito mas.
                    int tail = TailMs / Microphone.BlockMs;
                    while (audio.Length < MaxSeconds * Microphone.Rate * 2)
                    {
                        byte[] frame = mic.Read();
                        if (frame == null) break;
                        audio.Write(frame, 0, frame.Length);
                        loudest = Math.Max(loudest, Microphone.Level(frame));
                        if (!Talking() && --tail < 0) break;
                    }
                }
                finally
                {
                    Voice.Ducked = false;
                    Raise(Listening, false);
                }
            }
            // Un toque de la tecla o puro silencio: no se gasta un pedido.
            if (audio.Length < Microphone.Rate * 2 * 45 / 100 || loudest < 80) { Raise(Nothing); return; }
            Transcribe(audio.ToArray());
        }

        // La tecla prende y apaga. Empieza a grabar cuando hay voz y corta con el silencio.
        private static void HandsFree()
        {
            WaitRelease();
            Raise(Toggled, true);
            try
            {
                using (var mic = new Microphone())
                {
                    var gate = new VoiceGate(MaxSeconds * 1000 / Microphone.BlockMs, SilenceMs / Microphone.BlockMs);
                    while (Enabled() && Settings.Get("mic.modo") == "manoslibres" && Settings.On("mic.activo"))
                    {
                        if (Talking() && !Game.MenuOpen()) { WaitRelease(); return; }
                        byte[] frame = mic.Read();
                        if (frame == null) return;
                        bool was = gate.Open;
                        // Lo que sale por los parlantes no es para el: mientras habla, no escucha.
                        if (Voice.Speaking) gate.Reset();
                        byte[] said = Voice.Speaking ? null : gate.Push(frame, Microphone.Level(frame));
                        if (was != gate.Open) Raise(Listening, gate.Open);
                        if (said != null) Transcribe(said);
                    }
                }
            }
            finally { Raise(Toggled, false); }
        }

        private static void Transcribe(byte[] pcm)
        {
            Task.Run(async () =>
            {
                try
                {
                    string text = await ToText(Wav.Write(pcm, Microphone.Rate)).ConfigureAwait(false);
                    LastError = "";
                    if (text.Trim() == "") Raise(Nothing);
                    else Raise(Heard, text.Trim());
                }
                catch (Exception e) { Fail(e is ServiceException ? e.Message : Web.Why(e, Deepgram ? "Deepgram" : Tr.T("tu servicio de micrófono"))); }
            });
        }

        private static void Fail(string error)
        {
            LastError = error;
            Log.Info("Microfono: " + error);
            Raise(Failed, error);
        }

        private static void Raise(Action a) { if (a != null) a(); }
        private static void Raise<T>(Action<T> a, T value) { if (a != null) a(value); }

        // ------------------------------------------------------------ a texto

        public sealed class ServiceException : Exception { public ServiceException(string message) : base(message) { } }

        public static async Task<string> ToText(byte[] wav)
        {
            return Deepgram ? await AskDeepgram(wav, Settings.Get("deepgram.modelo")).ConfigureAwait(false) : await AskOwn(wav).ConfigureAwait(false);
        }

        private static async Task<string> AskDeepgram(byte[] wav, string model)
        {
            if (model == "") model = "nova-3";
            string language = Settings.Get("mic.idioma");
            string url = Settings.Url("deepgram.url");
            url += (url.Contains("?") ? "&" : "?") + "model=" + Uri.EscapeDataString(model) + (language == "" ? "" : "&language=" + Uri.EscapeDataString(language)) + "&smart_format=true&punctuate=true";
            var headers = new Dictionary<string, string> { { "Authorization", "Token " + Settings.Get("deepgram.clave") } };
            Reply reply = await Web.Send("POST", url, headers, wav, "audio/wav", 30000).ConfigureAwait(false);
            if (reply.Status == 401 || reply.Status == 403) throw new ServiceException(Tr.T("Deepgram rechazó la clave. Revisala en la app."));
            // El modelo nuevo no tiene ese idioma: se prueba con el anterior.
            if (reply.Status == 400 && model.StartsWith("nova-3")) return await AskDeepgram(wav, "nova-2").ConfigureAwait(false);
            if (reply.Status == 402 || reply.Status == 429) throw new ServiceException(Tr.T("Se acabó el crédito o el cupo de Deepgram por ahora."));
            if (reply.Status >= 400) throw new ServiceException(Tr.T("{0} respondió un error (HTTP {1}): {2}", "Deepgram", reply.Status, Web.ErrorText(reply.Text)));
            return Json.Str(Json.Read(reply.Text), "results.channels.0.alternatives.0.transcript");
        }

        private static async Task<string> AskOwn(byte[] wav)
        {
            string who = Tr.T("tu servicio de micrófono");
            string url = Settings.Url("micpropio.url");
            if (!url.EndsWith("/audio/transcriptions")) url += "/audio/transcriptions";
            string boundary = "----rocco" + Guid.NewGuid().ToString("N");
            var body = new MemoryStream();
            Action<string> write = text => { byte[] b = Encoding.UTF8.GetBytes(text); body.Write(b, 0, b.Length); };
            Action<string, string> field = (name, value) => write("--" + boundary + "\r\nContent-Disposition: form-data; name=\"" + name + "\"\r\n\r\n" + value + "\r\n");
            if (Settings.Get("micpropio.modelo") != "") field("model", Settings.Get("micpropio.modelo"));
            string language = Settings.Get("mic.idioma");
            if (language != "" && language != "multi") field("language", language.Length > 2 ? language.Substring(0, 2) : language);
            field("response_format", "json");
            field("temperature", "0");
            write("--" + boundary + "\r\nContent-Disposition: form-data; name=\"file\"; filename=\"rocco.wav\"\r\nContent-Type: audio/wav\r\n\r\n");
            body.Write(wav, 0, wav.Length);
            write("\r\n--" + boundary + "--\r\n");
            var headers = new Dictionary<string, string>();
            if (Settings.Get("micpropio.clave") != "") headers["Authorization"] = "Bearer " + Settings.Get("micpropio.clave");
            Reply reply = await Web.Send("POST", url, headers, body.ToArray(), "multipart/form-data; boundary=" + boundary, 30000).ConfigureAwait(false);
            if (reply.Status == 401 || reply.Status == 403) throw new ServiceException(Tr.T("Tu servicio de micrófono rechazó la clave. Revisala en la app."));
            if (reply.Status >= 400) throw new ServiceException(Tr.T("{0} respondió un error (HTTP {1}): {2}", who, reply.Status, Web.ErrorText(reply.Text)));
            return Json.Str(Json.Read(reply.Text), "text");
        }
    }
}
