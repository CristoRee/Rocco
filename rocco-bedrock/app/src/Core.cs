// Lo basico de la app: JSON, registro, ajustes (con las claves cifradas por Windows) y los pedidos HTTP.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Net;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace Rocco
{
    /// <summary>Un objeto JSON comodo: Get("a.b.0.c") y nunca tira por algo que falta.</summary>
    public static class Json
    {
        private static JavaScriptSerializer Make()
        {
            return new JavaScriptSerializer { MaxJsonLength = 64 * 1024 * 1024, RecursionLimit = 100 };
        }

        public static string Write(object value) { return Make().Serialize(value); }

        public static object Read(string text) { return Make().DeserializeObject(text); }

        public static object Get(object root, string path)
        {
            object at = root;
            foreach (string part in path.Split('.'))
            {
                var map = at as IDictionary<string, object>;
                var list = at as IList;
                int index;
                if (map != null)
                {
                    if (!map.TryGetValue(part, out at)) return null;
                }
                else if (list != null && int.TryParse(part, out index) && index >= 0 && index < list.Count) at = list[index];
                else return null;
            }
            return at;
        }

        public static string Str(object root, string path, string fallback = "")
        {
            object v = Get(root, path);
            return v == null ? fallback : Convert.ToString(v, CultureInfo.InvariantCulture);
        }

        public static double Num(object root, string path, double fallback = 0)
        {
            object v = Get(root, path);
            if (v == null) return fallback;
            try { return Convert.ToDouble(v, CultureInfo.InvariantCulture); }
            catch (Exception) { return fallback; }
        }

        public static bool Flag(object root, string path, bool fallback = false)
        {
            object v = Get(root, path);
            return v is bool ? (bool)v : fallback;
        }

        public static IList List(object root, string path) { return Get(root, path) as IList ?? new object[0]; }

        public static Dictionary<string, object> Obj(params object[] pairs)
        {
            var map = new Dictionary<string, object>();
            for (int i = 0; i + 1 < pairs.Length; i += 2) map[(string)pairs[i]] = pairs[i + 1];
            return map;
        }
    }

    /// <summary>Registro en la carpeta de datos. Nunca escribe claves ni lo que se charla.</summary>
    public static class Log
    {
        private static readonly object Lock = new object();

        public static void Info(string text)
        {
            string line = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff ") + Settings.Redact(text);
            lock (Lock)
            {
                try
                {
                    string file = Path.Combine(Settings.Folder, "registro.txt");
                    var info = new FileInfo(file);
                    if (info.Exists && info.Length > 512 * 1024) File.Delete(file);
                    File.AppendAllText(file, line + Environment.NewLine, Encoding.UTF8);
                }
                catch (IOException) { }
                catch (UnauthorizedAccessException) { }
            }
        }
    }

    /// <summary>
    /// Los ajustes. Van a %APPDATA%\RoccoBedrock\ajustes.json; las claves, cifradas con la cuenta de Windows
    /// (DPAPI): copiado a otra PC, ese archivo no sirve. Nunca viajan al juego ni al registro.
    /// </summary>
    public static class Settings
    {
        public static string Folder = Environment.GetEnvironmentVariable("ROCCO_APP_DATOS")
            ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "RoccoBedrock");

        public static readonly string[] SecretNames = { "gemini.clave", "groq.clave", "openrouter.clave", "propio.clave", "fish.clave", "vozpropia.clave", "deepgram.clave", "micpropio.clave" };

        private static readonly Dictionary<string, string> Defaults = new Dictionary<string, string>
        {
            { "idioma", "" }, { "puerto", "19141" },
            { "gemini.modelo", "gemma-4-26b-a4b-it" }, { "gemini.url", "https://generativelanguage.googleapis.com/v1beta" },
            { "groq.modelo", "auto" }, { "groq.url", "https://api.groq.com/openai/v1" },
            { "openrouter.modelo", "openrouter/free" }, { "openrouter.url", "https://openrouter.ai/api/v1" },
            { "ollama.activa", "no" }, { "ollama.modelo", "auto" }, { "ollama.url", "http://localhost:11434/v1" },
            { "propio.modelo", "auto" }, { "propio.url", "" },
            { "ia.orden", "gemini,propio,groq,openrouter,ollama" }, { "ia.activa", "si" },
            { "voz.activa", "si" }, { "voz.con", "fish" }, { "voz.volumen", "100" }, { "voz.velocidad", "1.0" }, { "voz.salida", "" },
            { "fish.voz", "" }, { "fish.modelo", "s2.1-pro-free" }, { "fish.url", "https://api.fish.audio" }, { "fish.imitaciones", "si" },
            { "vozpropia.url", "https://api.openai.com/v1" }, { "vozpropia.modelo", "gpt-4o-mini-tts" }, { "vozpropia.voz", "ash" },
            { "mic.activo", "si" }, { "mic.con", "deepgram" }, { "mic.tecla", "86" }, { "mic.modo", "mantener" }, { "mic.equipo", "" },
            { "mic.ganancia", "1.0" }, { "mic.idioma", "es" },
            { "deepgram.modelo", "nova-3" }, { "deepgram.url", "https://api.deepgram.com/v1/listen" },
            { "micpropio.url", "https://api.groq.com/openai/v1" }, { "micpropio.modelo", "whisper-large-v3-turbo" },
        };

        private static readonly Dictionary<string, string> Values = new Dictionary<string, string>();
        private static readonly object Lock = new object();
        public static event Action Changed;

        public static bool IsSecret(string name) { return Array.IndexOf(SecretNames, name) >= 0; }

        public static string Get(string name)
        {
            lock (Lock)
            {
                string v;
                if (Values.TryGetValue(name, out v)) return v;
                return Defaults.TryGetValue(name, out v) ? v : "";
            }
        }

        public static string DefaultOf(string name) { string v; return Defaults.TryGetValue(name, out v) ? v : ""; }
        public static bool On(string name) { return Get(name) == "si"; }

        public static double Number(string name)
        {
            double v;
            if (double.TryParse(Get(name).Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out v)) return v;
            double.TryParse(DefaultOf(name), NumberStyles.Float, CultureInfo.InvariantCulture, out v);
            return v;
        }

        public static string Url(string name) { return Get(name).Trim().TrimEnd('/'); }

        /// <summary>Lo que se pega suele traer de mas: espacios, saltos, comillas, "Bearer " o la direccion entera de la voz.</summary>
        public static string Clean(string name, string value)
        {
            if (IsSecret(name))
            {
                value = Regex.Replace(value, @"[\s\p{C}]+", " ").Trim(' ', '"', '\'', '`');
                return Regex.Replace(value, @"(?i)^bearer ", "").Replace(" ", "");
            }
            if (name != "fish.voz") return value;
            Match id = Regex.Match(value, "(?i)[0-9a-f]{32}");
            return id.Success ? id.Value.ToLowerInvariant() : Regex.Replace(value, @"[\s\p{C}""]+", "");
        }

        /// <summary>true si es una copia para probar (otra carpeta de datos): ahi no van claves de verdad.</summary>
        public static readonly bool TestCopy = Environment.GetEnvironmentVariable("ROCCO_APP_DATOS") != null;

        public static void Set(string name, string value)
        {
            value = Clean(name, (value ?? "").Trim());
            lock (Lock)
            {
                if (Get(name) == value) return;
                Values[name] = value;
                Save();
            }
            var handler = Changed;
            if (handler != null) handler();
        }

        public static void Load()
        {
            Directory.CreateDirectory(Folder);
            string file = Path.Combine(Folder, "ajustes.json");
            if (!File.Exists(file)) return;
            try
            {
                var map = Json.Read(File.ReadAllText(file, Encoding.UTF8)) as IDictionary<string, object>;
                if (map == null) return;
                lock (Lock)
                {
                    foreach (var pair in map)
                    {
                        string v = Convert.ToString(pair.Value, CultureInfo.InvariantCulture);
                        if (IsSecret(pair.Key)) v = Unprotect(v);
                        Values[pair.Key] = v;
                    }
                }
            }
            catch (Exception e) { Log.Info("No pude leer los ajustes: " + e.GetType().Name); }
        }

        private static void Save()
        {
            var map = new Dictionary<string, object>();
            foreach (var pair in Values) map[pair.Key] = IsSecret(pair.Key) ? Protect(pair.Value) : pair.Value;
            string file = Path.Combine(Folder, "ajustes.json");
            try
            {
                Directory.CreateDirectory(Folder);
                File.WriteAllText(file + ".nuevo", Json.Write(map), Encoding.UTF8);
                if (File.Exists(file)) File.Replace(file + ".nuevo", file, null);
                else File.Move(file + ".nuevo", file);
            }
            catch (Exception e) { Log.Info("No pude guardar los ajustes: " + e.GetType().Name); }
        }

        private static string Protect(string plain)
        {
            if (string.IsNullOrEmpty(plain)) return "";
            return Convert.ToBase64String(ProtectedData.Protect(Encoding.UTF8.GetBytes(plain), null, DataProtectionScope.CurrentUser));
        }

        private static string Unprotect(string stored)
        {
            if (string.IsNullOrEmpty(stored)) return "";
            try { return Encoding.UTF8.GetString(ProtectedData.Unprotect(Convert.FromBase64String(stored), null, DataProtectionScope.CurrentUser)); }
            catch (Exception) { return ""; }
        }

        /// <summary>Tapa cualquier clave que un servicio repita en sus errores.</summary>
        public static string Redact(string text)
        {
            if (string.IsNullOrEmpty(text)) return "";
            lock (Lock)
            {
                foreach (string name in SecretNames)
                {
                    string v;
                    if (Values.TryGetValue(name, out v) && v.Length >= 6) text = text.Replace(v, "***");
                }
            }
            return Regex.Replace(text, @"\b(AIza[\w-]{10,}|gsk_\w{8,}|sk-[\w-]{8,})", "***");
        }
    }

    public sealed class Reply
    {
        public int Status;
        public byte[] Body;
        public int RetryAfter;
        public string Text { get { return Body == null ? "" : Encoding.UTF8.GetString(Body); } }
    }

    public static class Web
    {
        public static readonly HttpClient Client = Create();

        private static HttpClient Create()
        {
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            ServicePointManager.DefaultConnectionLimit = 16;
            ServicePointManager.Expect100Continue = false;
            var handler = new HttpClientHandler { AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate };
            var client = new HttpClient(handler) { Timeout = Timeout.InfiniteTimeSpan };
            client.DefaultRequestHeaders.TryAddWithoutValidation("User-Agent", "RoccoBedrock/1.0");
            return client;
        }

        public static HttpRequestMessage Request(string method, string url, IDictionary<string, string> headers, byte[] body, string type)
        {
            var request = new HttpRequestMessage(new HttpMethod(method), url);
            if (body != null)
            {
                request.Content = new ByteArrayContent(body);
                request.Content.Headers.TryAddWithoutValidation("Content-Type", type ?? "application/json");
            }
            if (headers != null) foreach (var h in headers) request.Headers.TryAddWithoutValidation(h.Key, h.Value);
            return request;
        }

        /// <summary>Tira TimeoutException o HttpRequestException (con el mensaje de adentro) si no hay respuesta.</summary>
        public static async Task<Reply> Send(string method, string url, IDictionary<string, string> headers, byte[] body, string type, int timeoutMs)
        {
            using (var cancel = new CancellationTokenSource(timeoutMs))
            using (var request = Request(method, url, headers, body, type))
            {
                try
                {
                    using (var response = await Client.SendAsync(request, HttpCompletionOption.ResponseContentRead, cancel.Token).ConfigureAwait(false))
                    {
                        var reply = new Reply { Status = (int)response.StatusCode, Body = await response.Content.ReadAsByteArrayAsync().ConfigureAwait(false) };
                        if (response.Headers.RetryAfter != null && response.Headers.RetryAfter.Delta.HasValue)
                            reply.RetryAfter = (int)Math.Ceiling(response.Headers.RetryAfter.Delta.Value.TotalSeconds);
                        return reply;
                    }
                }
                catch (OperationCanceledException) { throw new TimeoutException(); }
            }
        }

        public static Task<Reply> PostJson(string url, IDictionary<string, string> headers, object body, int timeoutMs)
        {
            return Send("POST", url, headers, Encoding.UTF8.GetBytes(Json.Write(body)), "application/json", timeoutMs);
        }

        /// <summary>El mensaje que manda el servicio en un error, corto y sin claves.</summary>
        public static string ErrorText(string payload)
        {
            string text = "";
            try
            {
                object root = Json.Read(payload);
                object list = root as IList;
                if (list != null) root = ((IList)list)[0];
                text = Json.Str(root, "error.message");
                if (text == "") text = Json.Get(root, "error") as string ?? "";
                if (text == "") text = Json.Str(root, "message");
                if (text == "") text = Json.Str(root, "err_msg");
                if (text == "") text = Json.Str(root, "detail");
            }
            catch (Exception) { }
            if (text == "") text = Regex.Replace(payload ?? "", @"\s+", " ").Trim();
            if (text.Length > 200) text = text.Substring(0, 200) + "...";
            return Settings.Redact(text);
        }

        /// <summary>"No hay internet", "tardo demasiado": en castellano y sin claves.</summary>
        public static string Why(Exception e, string who)
        {
            if (e is TimeoutException) return Tr.T("{0} tardó demasiado en contestar.", who);
            Exception inner = e;
            while (inner.InnerException != null) inner = inner.InnerException;
            var web = inner as WebException;
            var socket = inner as System.Net.Sockets.SocketException;
            if (web != null && web.Status == WebExceptionStatus.NameResolutionFailure) return Tr.T("No hay conexión a internet (no encuentro a {0}).", who);
            if (socket != null) return Tr.T("No pude conectar con {0}. ¿Está abierto?", who);
            return who + ": " + Settings.Redact(inner.Message);
        }
    }

    /// <summary>Los textos de la app: la clave es el texto en castellano.</summary>
    public static class Tr
    {
        private static Dictionary<string, string> table = new Dictionary<string, string>();
        public static string Language = "es";

        public static void Load()
        {
            string wanted = Settings.Get("idioma");
            if (wanted == "") wanted = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
            Language = wanted == "es" || wanted == "pt" ? wanted : "en";
            table = new Dictionary<string, string>();
            if (Language == "es") return;
            using (var stream = typeof(Tr).Assembly.GetManifestResourceStream("textos." + Language + ".json"))
            {
                if (stream == null) return;
                using (var reader = new StreamReader(stream, Encoding.UTF8))
                {
                    var map = Json.Read(reader.ReadToEnd()) as IDictionary<string, object>;
                    if (map != null) foreach (var pair in map) table[pair.Key] = Convert.ToString(pair.Value);
                }
            }
        }

        public static string T(string text, params object[] values)
        {
            string found;
            if (!table.TryGetValue(text, out found)) found = text;
            return values.Length == 0 ? found : string.Format(found, values);
        }
    }
}
