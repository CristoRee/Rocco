// La voz de Rocco: Fish Audio, o un servicio propio compatible con OpenAI (FishAudio y OpenAiVoice de Java).
// El audio empieza a sonar a medida que llega. Lo que ya dijo una vez queda guardado y no se paga de nuevo.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace Rocco
{
    public static class Voice
    {
        public const string FreeModel = "s2.1-pro-free";
        private const int MaxChars = 400;
        private const long CacheBytes = 64L * 1024 * 1024;

        // Las etiquetas que pide el prompt. Los s2 las entienden tal cual entre corchetes; s1 tiene su lista, entre parentesis.
        private static readonly Dictionary<string, string> S1 = new Dictionary<string, string>
        {
            { "deadpan", "indifferent" }, { "sarcastic", "sarcastic" }, { "calm", "relaxed" }, { "relaxed", "relaxed" }, { "whispering", "whispering" },
            { "sighing", "sighing" }, { "laughing", "laughing" }, { "evil laugh", "chuckling" }, { "teasing", "amused" }, { "playful", "amused" },
            { "proud", "proud" }, { "scared", "scared" }, { "worried", "worried" }, { "low voice", "soft tone" }, { "shouting", "shouting" },
            { "excited", "excited" }, { "warm", "sincere" }, { "offended", "upset" }, { "angry", "angry" }, { "sad", "sad" }, { "suspicious", "disapproving" },
            { "serious", "serious" }, { "confused", "confused" }, { "happy", "joyful" }, { "surprised", "surprised" }, { "nervous", "nervous" },
        };

        public sealed class Line
        {
            public string Id = "";
            public string Text = "";
            public Sound Sound;
            public string Error;
            public bool Fatal;
            public readonly int Batch;
            public readonly ManualResetEventSlim Ready = new ManualResetEventSlim();
            public Line(int batch) { Batch = batch; }
        }

        private static readonly BlockingCollection<Line> Waiting = new BlockingCollection<Line>();
        private static int batch;
        private static float placeVolume = 1;
        private static float placeSide;
        private static string noCreditFor;
        private static string pausedFor;
        private static DateTime pausedUntil;

        /// <summary>Mientras te escucha, habla bajito.</summary>
        public static volatile bool Ducked;
        public static volatile bool Speaking;
        public static string LastError = "";

        public static event Action<Line> Started;
        public static event Action<Line> Ended;
        public static event Action<string> Failed;

        public static bool Fish { get { return Settings.Get("voz.con") != "propia"; } }

        public static bool Ready
        {
            get
            {
                if (!Settings.On("voz.activa")) return false;
                return Fish ? Settings.Get("fish.clave") != "" && Settings.Get("fish.voz") != "" : Settings.Get("vozpropia.url") != "";
            }
        }

        /// <summary>Lista, y sin que el servicio haya rechazado la clave hace un ratito.</summary>
        public static bool Usable { get { return Ready && !(pausedFor == Setup() && DateTime.UtcNow < pausedUntil); } }

        public static string FishModel
        {
            get
            {
                string model = Settings.Get("fish.modelo").Trim();
                return model == "" || model == noCreditFor ? FreeModel : model;
            }
        }

        /// <summary>Entiende etiquetas como [whispering].</summary>
        public static bool Emotions { get { return Ready && Fish && HasEmotions(FishModel); } }

        private static bool HasEmotions(string model) { return Regex.IsMatch(model, "(?i)^(s1|s2|drama)"); }

        public static void Start()
        {
            Settings.Changed += () => { pausedFor = null; noCreditFor = null; };
            new Thread(Loop) { IsBackground = true, Name = "Voz" }.Start();
        }

        public static void Place(float volume, float side)
        {
            placeVolume = volume;
            placeSide = side;
        }

        /// <summary>Se empieza a generar ya, aunque este diciendo otra cosa: asi no hay pausa entre frase y frase.</summary>
        public static void Say(string id, string text)
        {
            string clean = Speakable(text);
            if (!Usable || clean == "") return;
            var line = new Line(batch) { Id = id, Text = clean };
            ThreadPool.QueueUserWorkItem(_ =>
            {
                try { Make(line); }
                catch (Exception e) { line.Error = Web.Why(e, Who); }
                finally { line.Ready.Set(); }
            });
            Waiting.Add(line);
        }

        /// <summary>Olvida el ultimo rechazo: vuelve a probar ya.</summary>
        public static void Retry() { pausedFor = null; }

        /// <summary>Se calla: lo que esta diciendo y lo que tenia en la fila.</summary>
        public static void Stop() { Interlocked.Increment(ref batch); }

        private static void Loop()
        {
            foreach (Line line in Waiting.GetConsumingEnumerable())
            {
                if (line.Batch != batch) continue;
                line.Ready.Wait(45000);
                bool played = false;
                if (line.Sound != null && line.Batch == batch)
                {
                    Speaking = true;
                    nearVolume = placeVolume;
                    nearSide = placeSide;
                    var started = Started;
                    if (started != null) started(line);
                    try { played = Speaker.Play(line.Sound, Gain, () => line.Batch != batch); }
                    catch (Exception e) { Log.Info("Parlantes: " + e.Message); }
                    Speaking = false;
                    var ended = Ended;
                    if (ended != null) ended(line);
                    if (!played && line.Error == null) line.Error = Tr.T("No pude hacer sonar la voz en los parlantes.");
                }
                if (line.Error == null)
                {
                    if (played) LastError = "";
                    continue;
                }
                LastError = line.Error;
                Log.Info("Voz: " + line.Error);
                if (line.Fatal)
                {
                    pausedFor = Setup();
                    pausedUntil = DateTime.UtcNow.AddMinutes(5);
                }
                var failed = Failed;
                if (failed != null) failed(line.Error);
            }
        }

        private static float nearVolume = 1, nearSide;

        private static float[] Gain()
        {
            // El juego avisa donde esta varias veces por segundo: en el medio se va llegando de a poco.
            nearVolume += (placeVolume - nearVolume) * 0.14f;
            nearSide += (placeSide - nearSide) * 0.14f;
            float master = (float)Math.Max(0, Math.Min(2, Settings.Number("voz.volumen") / 100));
            return new[] { nearVolume * master * (Ducked ? 0.25f : 1), nearSide };
        }

        private static string Setup() { return Settings.Get("voz.con") + Settings.Get("fish.clave") + Settings.Get("fish.voz") + Settings.Get("vozpropia.clave") + Settings.Get("vozpropia.url"); }
        private static string Who { get { return Fish ? "Fish Audio" : Tr.T("tu servicio de voz"); } }

        private static string Speakable(string text)
        {
            string clean = Regex.Replace(Regex.Replace(text, @"[*_~`#<>§]", " "), @"\s+", " ").Trim();
            if (clean.Length <= MaxChars) return clean;
            int at = clean.LastIndexOf(' ', MaxChars);
            return clean.Substring(0, at > MaxChars / 2 ? at : MaxChars);
        }

        /// <summary>Las {emociones} en el formato de ese modelo, o afuera si no las entiende.</summary>
        public static string WithEmotions(string text, string model)
        {
            bool knows = HasEmotions(model), old = model.StartsWith("s1", StringComparison.OrdinalIgnoreCase);
            string done = Regex.Replace(text, @"\{([a-z ]{2,24})\}", m =>
            {
                string tag = m.Groups[1].Value, s1;
                if (!knows || !S1.TryGetValue(tag, out s1)) return " ";
                return old ? " (" + s1 + ") " : " [" + tag + "] ";
            });
            return Regex.Replace(done, @"\s+", " ").Trim();
        }

        // ------------------------------------------------------------ generarla

        private static void Make(Line line)
        {
            if (!Fish) { MakeOwn(line); return; }
            string model = FishModel;
            MakeFish(line, model);
            if (line.Error == null || line.Error != NoCredit || model == FreeModel) return;
            // Sin credito para ese modelo: con el gratis anda igual.
            noCreditFor = Settings.Get("fish.modelo").Trim();
            line.Error = null;
            line.Fatal = false;
            MakeFish(line, FreeModel);
        }

        private static string NoCredit { get { return Tr.T("Tu cuenta de Fish Audio no tiene crédito de API para ese modelo. Usá el gratis: {0}.", FreeModel); } }

        private static void MakeFish(Line line, string model)
        {
            string voice = Settings.Get("fish.voz");
            double speed = Math.Max(0.5, Math.Min(2, Settings.Number("voz.velocidad")));
            string text = WithEmotions(line.Text, model);
            var body = Json.Obj("text", text, "reference_id", voice, "format", "wav", "sample_rate", 24000, "latency", "normal", "normalize", true,
                "prosody", Json.Obj("speed", speed, "volume", 0));
            var headers = new Dictionary<string, string> { { "Authorization", "Bearer " + Settings.Get("fish.clave") }, { "model", model } };
            string url = Settings.Url("fish.url");
            if (!url.EndsWith("/v1/tts")) url += "/v1/tts";
            Fetch(line, string.Join("|", model, voice, speed, text), url, headers, body, (status, detail) =>
            {
                if (status == 402) { line.Fatal = true; return NoCredit; }
                // Si la direccion no es la de Fish Audio, que se sepa quien contesto.
                string who = new Uri(url).Host == "api.fish.audio" ? "" : " (" + new Uri(url).Authority + ")";
                if (status == 401) { line.Fatal = true; return Tr.T("Fish Audio rechazó la clave. Revisala en la app.") + who; }
                if (status == 403) { line.Fatal = true; return Tr.T("Fish Audio no te deja usar esa voz con esa clave: {0}", detail) + who; }
                if (status == 429) return Tr.T("Llegaste al límite de uso de Fish Audio por ahora.");
                return Tr.T("{0} respondió un error (HTTP {1}): {2}", "Fish Audio", status, detail);
            });
        }

        private static void MakeOwn(Line line)
        {
            string url = Settings.Url("vozpropia.url");
            if (!url.EndsWith("/audio/speech")) url += "/audio/speech";
            string model = Settings.Get("vozpropia.modelo"), voice = Settings.Get("vozpropia.voz"), text = WithEmotions(line.Text, "");
            double speed = Math.Max(0.5, Math.Min(2, Settings.Number("voz.velocidad")));
            var body = Json.Obj("input", text, "response_format", "wav");
            if (model != "") body["model"] = model;
            if (voice != "") body["voice"] = voice;
            if (speed != 1) body["speed"] = speed;
            var headers = new Dictionary<string, string> { { "Accept", "audio/wav" } };
            if (Settings.Get("vozpropia.clave") != "") headers["Authorization"] = "Bearer " + Settings.Get("vozpropia.clave");
            Fetch(line, string.Join("|", "propia", url, model, voice, speed, text), url, headers, body, (status, detail) =>
            {
                if (status == 401 || status == 403) { line.Fatal = true; return Tr.T("Tu servicio de voz rechazó la clave. Revisala en la app."); }
                if (status == 404) { line.Fatal = true; return Tr.T("Tu servicio de voz no existe en esa dirección. Revisala en la app."); }
                return Tr.T("{0} respondió un error (HTTP {1}): {2}", Who, status, detail);
            });
        }

        private static void Fetch(Line line, string key, string url, Dictionary<string, string> headers, object body, Func<int, string, string> explain)
        {
            string file = Path.Combine(Settings.Folder, "voz", Hash(key) + ".wav");
            var sound = new Sound();
            var reader = new WavReader(sound);
            if (File.Exists(file))
            {
                byte[] old = File.ReadAllBytes(file);
                reader.Feed(old, old.Length);
                if (sound.Length > 0)
                {
                    sound.Finish();
                    line.Sound = sound;
                    try { File.SetLastWriteTimeUtc(file, DateTime.UtcNow); }
                    catch (IOException) { }
                    return;
                }
                sound = new Sound();
                reader = new WavReader(sound);
            }
            using (var cancel = new CancellationTokenSource(30000))
            using (var request = Web.Request("POST", url, headers, Encoding.UTF8.GetBytes(Json.Write(body)), "application/json"))
            {
                try
                {
                    using (var response = Web.Client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancel.Token).GetAwaiter().GetResult())
                    {
                        if ((int)response.StatusCode >= 400)
                        {
                            line.Error = explain((int)response.StatusCode, Web.ErrorText(response.Content.ReadAsStringAsync().GetAwaiter().GetResult()));
                            return;
                        }
                        using (Stream stream = response.Content.ReadAsStreamAsync().GetAwaiter().GetResult())
                        {
                            var buffer = new byte[8192];
                            int n;
                            while (!reader.Bad && (n = stream.ReadAsync(buffer, 0, buffer.Length, cancel.Token).GetAwaiter().GetResult()) > 0)
                            {
                                reader.Feed(buffer, n);
                                // Apenas hay algo para oir, que empiece a sonar.
                                if (line.Sound == null && sound.Length > 0)
                                {
                                    line.Sound = sound;
                                    line.Ready.Set();
                                }
                            }
                        }
                    }
                }
                catch (OperationCanceledException) { throw new TimeoutException(); }
                finally { sound.Finish(); }
            }
            if (sound.Length == 0)
            {
                line.Error = Tr.T("{0} mandó un audio que no pude leer.", Who);
                return;
            }
            Keep(file, Wav.Write(sound.ToArray(), sound.Rate));
        }

        private static void Keep(string file, byte[] wav)
        {
            try
            {
                string folder = Path.GetDirectoryName(file);
                Directory.CreateDirectory(folder);
                File.WriteAllBytes(file, wav);
                FileInfo[] all = new DirectoryInfo(folder).GetFiles("*.wav").OrderByDescending(f => f.LastWriteTimeUtc).ToArray();
                long total = 0;
                foreach (FileInfo f in all)
                {
                    total += f.Length;
                    if (total > CacheBytes) f.Delete();
                }
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
        }

        private static string Hash(string text)
        {
            using (var sha = SHA1.Create()) return string.Concat(sha.ComputeHash(Encoding.UTF8.GetBytes(text)).Select(b => b.ToString("x2")));
        }
    }
}
