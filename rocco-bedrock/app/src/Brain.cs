// El cerebro: a que IA preguntarle y como (AiRouter, ModelResolver, GeminiClient y OpenAiCompatClient de Java).
// Prueba las que tengan clave en orden; si la primera tarda le pregunta tambien a la segunda, y si un modelo
// esta saturado cambia enseguida a otro rapido de la misma IA.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace Rocco
{
    public enum Failure { None, NotConfigured, Network, Server, Auth, RateLimit, ModelMissing, Blocked, Truncated, BadRequest, Unreadable }

    public sealed class ChatReply
    {
        public string Text;
        public Failure Failure;
        public string Error = "";
        public bool Ok { get { return Failure == Failure.None; } }
        /// <summary>Lo que alcanzó a escribir antes de quedarse sin tokens (solo con Failure.Truncated).</summary>
        public string Partial;
        public static ChatReply Good(string text) { return new ChatReply { Text = text }; }
        public static ChatReply Bad(Failure failure, string error) { return new ChatReply { Failure = failure, Error = Settings.Redact(error) }; }
        public static ChatReply Cut(string partial, string error)
        {
            var reply = Bad(Failure.Truncated, error);
            reply.Partial = partial;
            return reply;
        }

        /// <summary>Si vino cortada, se queda con las frases enteras que alcanzó a escribir (como ChatReply de Java).
        /// Si no terminó ni una, sigue siendo una falla y contesta otra IA o las frases propias.</summary>
        public ChatReply KeepWholeSentences()
        {
            if (Failure != Failure.Truncated || string.IsNullOrEmpty(Partial)) return this;
            int end = -1;
            foreach (Match m in Regex.Matches(Partial, "[.!?…]+[\"'”»)]*(?=\\s|$)")) end = m.Index + m.Length;
            return end < 8 ? Bad(Failure, Error) : Good(Partial.Substring(0, end).Trim());
        }
    }

    public sealed class ChatAsk
    {
        public string System;
        /// <summary>Pares [quien, que]: "j" el jugador, "r" Rocco.</summary>
        public List<string[]> History = new List<string[]>();
        public string Question;
        /// <summary>Alguien espera la respuesta (si no, es un comentario por su cuenta).</summary>
        public bool Hurry = true;
    }

    public sealed class Provider
    {
        public string Id;
        public string Label;
        public string Signup;
        public bool Online;

        public static readonly Provider[] All =
        {
            new Provider { Id = "gemini", Label = "Gemini", Signup = "https://aistudio.google.com/app/apikey", Online = true },
            new Provider { Id = "groq", Label = "Groq", Signup = "https://console.groq.com/keys", Online = true },
            new Provider { Id = "openrouter", Label = "OpenRouter", Signup = "https://openrouter.ai/keys", Online = true },
            new Provider { Id = "ollama", Label = "Ollama", Signup = "https://ollama.com/download" },
            new Provider { Id = "propio", Label = "Proveedor propio", Signup = "" },
        };

        public static Provider Of(string id) { return All.FirstOrDefault(p => p.Id == id.Trim().ToLowerInvariant()); }
        public string Key { get { return Id == "ollama" ? "" : Settings.Get(Id + ".clave"); } }
        public string Model { get { return Settings.Get(Id + ".modelo").Trim(); } }
        public string Url { get { return Settings.Url(Id + ".url"); } }

        public bool Configured
        {
            get
            {
                if (Id == "ollama") return Settings.On("ollama.activa") && Url != "";
                if (Id == "propio") return Url != "";
                return Key != "";
            }
        }
    }

    public static class Brain
    {
        private const int HedgeMs = 3500;
        private const int ChatTimeoutMs = 10000;
        private const int SlowTimeoutMs = 60000;
        private const int MaxTokens = 400;
        private const int MaxTokensCeiling = 1600;
        // Gemini no cuenta lo pedido contra un cupo por minuto: si se corta, se reintenta una sola vez con esto.
        private const int GeminiTokensCeiling = 2048;

        private static readonly Dictionary<string, DateTime> Paused = new Dictionary<string, DateTime>();
        private static readonly object Lock = new object();
        public static string LastUsed = "";
        public static string LastError = "";

        static Brain()
        {
            // Cambiaste una clave o un modelo: se prueba de nuevo enseguida.
            Settings.Changed += () =>
            {
                lock (Lock) { Paused.Clear(); Resolved.Clear(); Replaced.Clear(); Temporary.Clear(); Catalogs.Clear(); }
            };
        }

        public static List<Provider> Candidates()
        {
            var found = new List<Provider>();
            if (!Settings.On("ia.activa")) return found;
            foreach (string id in Settings.Get("ia.orden").Split(','))
            {
                Provider p = Provider.Of(id);
                if (p != null && p.Configured && !found.Contains(p)) found.Add(p);
            }
            foreach (Provider p in Provider.All) if (p.Configured && !found.Contains(p)) found.Add(p);
            return found;
        }

        // ------------------------------------------------------------ a quien

        public static async Task<ChatReply> Ask(ChatAsk ask)
        {
            List<Provider> all = Candidates();
            if (all.Count == 0) return ChatReply.Bad(Failure.NotConfigured, Tr.T("No hay ninguna IA configurada."));
            List<Provider> order;
            lock (Lock) order = all.Where(p => !Paused.ContainsKey(p.Id) || Paused[p.Id] < DateTime.UtcNow).ToList();
            if (order.Count == 0) order = all;

            var running = new Dictionary<Task<ChatReply>, Provider>();
            var problems = new List<string>();
            ChatReply last = null;
            int next = 0;
            Action launch = () =>
            {
                Provider p = order[next++];
                running[Task.Run(() => Attempt(p, ask))] = p;
            };
            launch();
            while (running.Count > 0)
            {
                Task finished;
                if (ask.Hurry && next < order.Count)
                {
                    Task delay = Task.Delay(HedgeMs);
                    finished = await Task.WhenAny(running.Keys.Cast<Task>().Concat(new[] { delay })).ConfigureAwait(false);
                    if (finished == delay)
                    {
                        Log.Info("La IA tarda: le pregunto tambien a " + order[next].Label);
                        launch();
                        continue;
                    }
                }
                else finished = await Task.WhenAny(running.Keys).ConfigureAwait(false);

                var task = (Task<ChatReply>)finished;
                Provider who = running[task];
                running.Remove(task);
                ChatReply reply;
                try { reply = task.Result; }
                catch (Exception e)
                {
                    Log.Info("IA " + who.Label + ": " + e.GetBaseException().GetType().Name + " " + e.GetBaseException().Message);
                    reply = ChatReply.Bad(Failure.Unreadable, Tr.T("No pude leer la respuesta de {0}.", who.Label));
                }
                if (reply.Ok)
                {
                    lock (Lock) Paused.Remove(who.Id);
                    LastUsed = who.Label;
                    LastError = "";
                    return reply;
                }
                last = reply;
                problems.Add(reply.Error);
                Pause(who, reply.Failure);
                Log.Info("IA " + who.Label + " fallo (" + reply.Failure + "): " + reply.Error);
                if (running.Count == 0 && next < order.Count) launch();
            }
            LastError = string.Join(" | ", problems.Distinct());
            return ChatReply.Bad(last.Failure, LastError);
        }

        private static void Pause(Provider p, Failure failure)
        {
            int seconds = failure == Failure.RateLimit ? 60 : failure == Failure.Auth || failure == Failure.ModelMissing ? 300
                : failure == Failure.Network || failure == Failure.Server ? 30 : failure == Failure.BadRequest ? 120 : 0;
            if (seconds > 0) lock (Lock) Paused[p.Id] = DateTime.UtcNow.AddSeconds(seconds);
        }

        private static async Task<ChatReply> Attempt(Provider p, ChatAsk ask)
        {
            string model;
            try { model = await ModelFor(p).ConfigureAwait(false); }
            catch (ProviderException e) { return ChatReply.Bad(e.Failure, e.Message); }
            catch (Exception e) { return ChatReply.Bad(Failure.Network, Web.Why(e, p.Label)); }

            ChatReply reply = await Call(p, model, ask).ConfigureAwait(false);
            if (reply.Failure == Failure.ModelMissing)
            {
                string other = await Alternative(p, model).ConfigureAwait(false);
                if (other != null)
                {
                    lock (Lock) Replaced[p.Id + "|" + p.Model] = other;
                    model = other;
                    reply = await Call(p, model, ask).ConfigureAwait(false);
                }
            }
            if (ask.Hurry && (reply.Failure == Failure.Server || reply.Failure == Failure.Network))
            {
                string other = await Alternative(p, model).ConfigureAwait(false);
                if (other != null)
                {
                    Log.Info(p.Label + ": " + model + " no contesto; pruebo con " + other);
                    ChatReply second = await Call(p, other, ask).ConfigureAwait(false);
                    if (second.Ok) lock (Lock) Temporary[p.Id] = new KeyValuePair<string, DateTime>(other, DateTime.UtcNow.AddMinutes(10));
                    reply = second;
                }
            }
            return reply;
        }

        private static async Task<ChatReply> Call(Provider p, string model, ChatAsk ask)
        {
            try
            {
                int timeout = ask.Hurry && p.Online ? ChatTimeoutMs : SlowTimeoutMs;
                ChatReply reply = p.Id == "gemini"
                    ? await Gemini(p, model, ask, timeout, 0, 0).ConfigureAwait(false)
                    : await Compatible(p, model, ask, ask.History, MaxTokens, timeout, 0).ConfigureAwait(false);
                return reply.KeepWholeSentences();
            }
            catch (Exception e) { return ChatReply.Bad(Failure.Network, Web.Why(e, p.Label)); }
        }

        // ------------------------------------------------------------ con que modelo

        private sealed class ProviderException : Exception
        {
            public readonly Failure Failure;
            public ProviderException(Failure failure, string message) : base(message) { Failure = failure; }
        }

        private static readonly Dictionary<string, string> Resolved = new Dictionary<string, string>();
        private static readonly Dictionary<string, string> Replaced = new Dictionary<string, string>();
        private static readonly Dictionary<string, KeyValuePair<string, DateTime>> Temporary = new Dictionary<string, KeyValuePair<string, DateTime>>();
        private static readonly Dictionary<string, KeyValuePair<List<string>, DateTime>> Catalogs = new Dictionary<string, KeyValuePair<List<string>, DateTime>>();

        private static readonly string[] NotForChat =
        {
            "whisper", "tts", "guard", "safety", "orpheus", "playai", "compound", "embed", "moderation", "dall-e", "image", "audio", "realtime",
            "transcribe", "search", "code", "vision", "-vl", "live", "aqa", "learnlm", "computer-use", "robotics", "native", "veo", "imagen",
        };

        private static bool Usable(string id) { string low = id.ToLowerInvariant(); return !NotForChat.Any(low.Contains); }

        private static async Task<string> ModelFor(Provider p)
        {
            string configured = p.Model;
            lock (Lock)
            {
                KeyValuePair<string, DateTime> temporary;
                if (Temporary.TryGetValue(p.Id, out temporary) && temporary.Value > DateTime.UtcNow) return temporary.Key;
                string replaced;
                if (Replaced.TryGetValue(p.Id + "|" + configured, out replaced)) return replaced;
                if (configured != "" && configured != "auto") return configured;
                string resolved;
                if (Resolved.TryGetValue(p.Id, out resolved)) return resolved;
            }
            string chosen = Choose(p, await Catalog(p).ConfigureAwait(false), null);
            if (chosen == null) throw new ProviderException(Failure.ModelMissing, Tr.T("No encontré ningún modelo para charlar en {0}.", p.Label));
            lock (Lock) Resolved[p.Id] = chosen;
            return chosen;
        }

        private static async Task<string> Alternative(Provider p, string current)
        {
            if (!p.Online) return null;
            try { return Choose(p, await Catalog(p).ConfigureAwait(false), current); }
            catch (Exception) { return null; }
        }

        /// <summary>Los modelos para charlar que ofrece hoy esa cuenta (para elegir en la ventana).</summary>
        public static async Task<List<string>> ChatModels(Provider p)
        {
            lock (Lock) Catalogs.Remove(p.Id);
            IEnumerable<string> all = (await Catalog(p).ConfigureAwait(false)).Where(Usable);
            if (p.Id == "gemini") all = all.Where(id => id.StartsWith("gemini-") || id.StartsWith("gemma-"));
            if (p.Id == "openrouter") all = all.Where(id => id.EndsWith(":free") || id == "openrouter/free");
            return all.Distinct().OrderBy(id => id).ToList();
        }

        private static async Task<List<string>> Catalog(Provider p)
        {
            lock (Lock)
            {
                KeyValuePair<List<string>, DateTime> cached;
                if (Catalogs.TryGetValue(p.Id, out cached) && cached.Value > DateTime.UtcNow) return cached.Key;
            }
            bool gemini = p.Id == "gemini";
            Reply reply = await Web.Send("GET", p.Url + (gemini ? "/models?pageSize=1000" : "/models"), Headers(p), null, null, 15000).ConfigureAwait(false);
            if (reply.Status >= 400)
            {
                ChatReply bad = Classify(p, "", reply.Status, Web.ErrorText(reply.Text));
                throw new ProviderException(bad.Failure, bad.Error);
            }
            object root = Json.Read(reply.Text);
            var found = new List<string>();
            if (gemini)
            {
                foreach (object m in Json.List(root, "models"))
                    if (Json.List(m, "supportedGenerationMethods").Cast<object>().Any(x => "generateContent".Equals(x)))
                        found.Add(Regex.Replace(Json.Str(m, "name"), "^models/", ""));
            }
            else foreach (object m in Json.List(root, "data")) found.Add(Json.Str(m, "id"));
            found.RemoveAll(id => id == "");
            lock (Lock) Catalogs[p.Id] = new KeyValuePair<List<string>, DateTime>(found, DateTime.UtcNow.AddMinutes(10));
            return found;
        }

        private static string Choose(Provider p, List<string> available, string except)
        {
            List<string> usable = available.Where(id => Usable(id) && !string.Equals(id, except, StringComparison.OrdinalIgnoreCase)).ToList();
            if (p.Id == "gemini")
            {
                // El de fabrica (gratis, rapido y con mucho cupo); si no, el flash mas nuevo (los lite casi no razonan).
                string preferred = Settings.DefaultOf("gemini.modelo");
                if (usable.Contains(preferred)) return preferred;
                foreach (string kind in new[] { "flash-lite", "flash", "gemini" })
                {
                    string best = usable.Where(id => id.StartsWith("gemini-") && id.Contains(kind))
                        .OrderBy(id => id.Contains("preview") || id.Contains("exp")).ThenByDescending(Version).FirstOrDefault();
                    if (best != null) return best;
                }
                return null;
            }
            string[] wanted = p.Id == "groq"
                ? new[] { "gpt-oss-120b", "qwen3", "qwen", "kimi", "llama-4", "llama-3.3-70b", "gpt-oss-20b", "llama", "gemma" }
                : p.Id == "openrouter" ? new[] { "openrouter/free", ":free" } : new string[0];
            foreach (string w in wanted)
            {
                string hit = usable.FirstOrDefault(id => id.ToLowerInvariant().Contains(w));
                if (hit != null) return hit;
            }
            return usable.FirstOrDefault();
        }

        private static double Version(string model)
        {
            Match m = Regex.Match(model, @"gemini-(\d+)(?:\.(\d+))?");
            return m.Success ? int.Parse(m.Groups[1].Value) * 100 + (m.Groups[2].Success ? int.Parse(m.Groups[2].Value) : 0) : -1;
        }

        private static Dictionary<string, string> Headers(Provider p)
        {
            var headers = new Dictionary<string, string>();
            string key = p.Key;
            if (key != "") headers[p.Id == "gemini" ? "x-goog-api-key" : "Authorization"] = p.Id == "gemini" ? key : "Bearer " + key;
            return headers;
        }

        // ------------------------------------------------------------ Gemini

        private static readonly string[] Levels = { "minimal", "low", "medium", "high" };
        private static readonly Dictionary<string, int> LearnedLevel = new Dictionary<string, int>();

        private static object Content(string role, string text)
        {
            var map = Json.Obj("parts", new[] { Json.Obj("text", text) });
            if (role != null) map["role"] = role;
            return map;
        }

        private static async Task<ChatReply> Gemini(Provider p, string model, ChatAsk ask, int timeout, int depth, int tokens)
        {
            var contents = ask.History.Select(t => Content(t[0] == "j" ? "user" : "model", t[1])).ToList();
            contents.Add(Content("user", ask.Question));
            double version = Version(model);
            // Los 3.x razonan antes de escribir y eso sale del mismo tope: arrancan con el doble.
            if (tokens <= 0) tokens = version >= 300 ? MaxTokens * 2 : MaxTokens;
            var generation = Json.Obj("maxOutputTokens", tokens);
            int level;
            lock (Lock) if (!LearnedLevel.TryGetValue(model, out level)) level = 1;
            if (version >= 300)
            {
                generation["thinkingConfig"] = Json.Obj("thinkingLevel", Levels[level]);
            }
            else
            {
                generation["temperature"] = 0.9;
                generation["topP"] = 0.95;
                generation["topK"] = 40;
                if (version >= 205) generation["thinkingConfig"] = Json.Obj("thinkingBudget", 0);
            }
            var safety = new[] { "HARASSMENT", "HATE_SPEECH", "SEXUALLY_EXPLICIT", "DANGEROUS_CONTENT" }
                .Select(c => Json.Obj("category", "HARM_CATEGORY_" + c, "threshold", "BLOCK_NONE")).ToArray();
            var body = Json.Obj("systemInstruction", Content(null, ask.System), "contents", contents, "generationConfig", generation, "safetySettings", safety);
            Reply reply = await Web.PostJson(p.Url + "/models/" + Uri.EscapeDataString(model) + ":generateContent", Headers(p), body, timeout).ConfigureAwait(false);
            if (reply.Status >= 400)
            {
                string detail = Web.ErrorText(reply.Text);
                if (reply.Status == 400 && version >= 300 && depth < 3 && level < 3 && Regex.IsMatch(detail, "(?i)thinking level.*not supported"))
                {
                    lock (Lock) LearnedLevel[model] = level + 1;
                    return await Gemini(p, model, ask, timeout, depth + 1, tokens).ConfigureAwait(false);
                }
                return Classify(p, model, reply.Status, detail);
            }
            object root = Json.Read(reply.Text);
            if (Json.Get(root, "candidates.0") == null)
                return Json.Get(root, "promptFeedback.blockReason") != null
                    ? ChatReply.Bad(Failure.Blocked, Tr.T("El filtro de {0} bloqueó el mensaje.", p.Label))
                    : ChatReply.Bad(Failure.Unreadable, Tr.T("{0} no devolvió ninguna respuesta.", p.Label));
            string text = string.Concat(Json.List(root, "candidates.0.content.parts").Cast<object>().Where(x => !Json.Flag(x, "thought")).Select(x => Json.Str(x, "text"))).Trim();
            text = Clean(text);
            string reason = Json.Str(root, "candidates.0.finishReason");
            // Se quedó sin tokens (pensando o escribiendo): una vez más con el tope alto. Antes se mostraba
            // lo que alcanzó a escribir, cortado a mitad de palabra.
            if (reason == "MAX_TOKENS" && depth < 4 && tokens < GeminiTokensCeiling)
                return await Gemini(p, model, ask, timeout, depth + 1, GeminiTokensCeiling).ConfigureAwait(false);
            if (reason == "MAX_TOKENS")
                return ChatReply.Cut(text, Tr.T("{0} se quedó sin tokens a mitad de la respuesta.", p.Label));
            if (text != "") return ChatReply.Good(text);
            if (reason == "SAFETY" || reason == "PROHIBITED_CONTENT") return ChatReply.Bad(Failure.Blocked, Tr.T("El filtro de {0} bloqueó la respuesta.", p.Label));
            return ChatReply.Bad(Failure.Unreadable, Tr.T("{0} devolvió una respuesta vacía.", p.Label));
        }

        private static string Clean(string text) { return Regex.Replace(text, "(?is)<think>.*?</think>", "").Trim(); }

        // ------------------------------------------------------------ los compatibles con OpenAI

        private static readonly string[] Tunable = { "max_completion_tokens", "max_tokens", "temperature", "top_p", "reasoning_effort" };
        private static readonly Dictionary<string, HashSet<string>> Dropped = new Dictionary<string, HashSet<string>>();
        private static readonly HashSet<string> CompletionTokens = new HashSet<string>();

        private static async Task<ChatReply> Compatible(Provider p, string model, ChatAsk ask, List<string[]> history, int tokens, int timeout, int depth)
        {
            string key = p.Id + "|" + model;
            HashSet<string> dropped;
            bool completion;
            lock (Lock)
            {
                if (!Dropped.TryGetValue(key, out dropped)) Dropped[key] = dropped = new HashSet<string>();
                completion = CompletionTokens.Contains(key);
            }
            var messages = new List<object> { Json.Obj("role", "system", "content", ask.System) };
            foreach (string[] t in history) messages.Add(Json.Obj("role", t[0] == "j" ? "user" : "assistant", "content", t[1]));
            messages.Add(Json.Obj("role", "user", "content", ask.Question));
            var body = Json.Obj("model", model, "stream", false, "messages", messages);
            string tokenName = completion ? "max_completion_tokens" : "max_tokens";
            if (!dropped.Contains(tokenName)) body[tokenName] = tokens;
            if (!dropped.Contains("temperature")) body["temperature"] = 0.9;
            if (!dropped.Contains("top_p")) body["top_p"] = 0.95;
            if (p.Id == "groq" && model.Contains("gpt-oss") && !dropped.Contains("reasoning_effort")) body["reasoning_effort"] = "low";

            Reply reply = await Web.PostJson(p.Url + "/chat/completions", Headers(p), body, timeout).ConfigureAwait(false);
            string payload = reply.Text;
            object root = null;
            int status = reply.Status;
            if (status < 400)
            {
                root = Json.Read(payload);
                // OpenRouter a veces contesta 200 con un error adentro.
                if (Json.Get(root, "error") != null && Json.Get(root, "choices") == null) status = Math.Max(400, (int)Json.Num(root, "error.code", 500));
            }
            if (status >= 400)
            {
                string detail = Web.ErrorText(payload);
                string low = detail.ToLowerInvariant();
                if (depth < 4)
                {
                    if (status == 400 && Adapt(key, low, dropped)) return await Compatible(p, model, ask, history, tokens, timeout, depth + 1).ConfigureAwait(false);
                    if (TooLarge(status, low) && (history.Count > 0 || tokens > 400))
                    {
                        List<string[]> shorter = history.Count <= 2 ? new List<string[]>() : history.Skip(history.Count / 2).ToList();
                        return await Compatible(p, model, ask, shorter, Math.Min(tokens, 400), timeout, depth + 1).ConfigureAwait(false);
                    }
                    int wait = reply.RetryAfter > 0 ? reply.RetryAfter : SecondsToWait(low);
                    if (status == 429 && wait > 0 && wait <= 8)
                    {
                        await Task.Delay(wait * 1000).ConfigureAwait(false);
                        return await Compatible(p, model, ask, history, tokens, timeout, 4).ConfigureAwait(false);
                    }
                }
                return Classify(p, model, status, detail);
            }
            object content = Json.Get(root, "choices.0.message.content");
            var parts = content as IList;
            string text = Clean(parts == null ? Convert.ToString(content) : string.Concat(parts.Cast<object>().Select(x => Json.Str(x, "text"))));
            string finish = Json.Str(root, "choices.0.finish_reason");
            // Cortada por el tope (también con algo escrito): se le da el doble una o dos veces.
            if (finish == "length" && depth < 4 && tokens < MaxTokensCeiling)
                return await Compatible(p, model, ask, history, Math.Min(MaxTokensCeiling, tokens * 2), timeout, depth + 1).ConfigureAwait(false);
            // Un razonamiento sin cerrar no es respuesta.
            if (finish == "length")
                return ChatReply.Cut(text.IndexOf("<think>", StringComparison.OrdinalIgnoreCase) >= 0 ? "" : text,
                    Tr.T("{0} se quedó sin tokens a mitad de la respuesta.", p.Label));
            if (text != "") return ChatReply.Good(text);
            if (finish == "content_filter") return ChatReply.Bad(Failure.Blocked, Tr.T("El filtro de {0} bloqueó la respuesta.", p.Label));
            return ChatReply.Bad(Failure.Unreadable, Tr.T("{0} devolvió una respuesta vacía.", p.Label));
        }

        private static bool Adapt(string key, string low, HashSet<string> dropped)
        {
            if (!Regex.IsMatch(low, "unsupported|not supported|does not support|unrecognized|unknown parameter|extra inputs|not permitted|use '?max_completion_tokens")) return false;
            lock (Lock)
            {
                if (low.Contains("max_tokens") && low.Contains("max_completion_tokens") && CompletionTokens.Add(key)) return true;
                foreach (string name in Tunable) if (low.Contains(name) && dropped.Add(name)) return true;
            }
            return false;
        }

        private static bool TooLarge(int status, string low) { return status == 413 || low.Contains("request too large") || low.Contains("reduce your message size"); }

        private static int SecondsToWait(string low)
        {
            Match m = Regex.Match(low, @"try again in (?:(\d+)m)?([\d.]+)s");
            if (!m.Success) return 0;
            double seconds;
            double.TryParse(m.Groups[2].Value.TrimEnd('.'), System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out seconds);
            return (m.Groups[1].Success ? int.Parse(m.Groups[1].Value) * 60 : 0) + (int)Math.Ceiling(seconds);
        }

        // ------------------------------------------------------------ los errores, en castellano

        private static ChatReply Classify(Provider p, string model, int status, string detail)
        {
            string low = detail.ToLowerInvariant();
            if (status == 401 || status == 403 || Regex.IsMatch(low, "api key not valid|api_key_invalid|invalid api key|incorrect api key"))
                return ChatReply.Bad(Failure.Auth, Tr.T("La clave de {0} no es válida.", p.Label));
            if (status == 402) return ChatReply.Bad(Failure.RateLimit, Tr.T("{0} no tiene crédito para este modelo.", p.Label));
            if (TooLarge(status, low) || status == 429 || low.Contains("rate limit") || low.Contains("quota"))
                return ChatReply.Bad(Failure.RateLimit, Tr.T("Se acabó el cupo de {0} por ahora.", p.Label));
            if (status == 404 || (low.Contains("model") && Regex.IsMatch(low, "not found|does not exist|decommissioned|no longer|not available|invalid model|unknown model")) || low.Contains("no endpoints"))
                return ChatReply.Bad(Failure.ModelMissing, Tr.T("El modelo {0} no está disponible en {1}.", model, p.Label));
            if (low.Contains("content") && Regex.IsMatch(low, "policy|moderation|flagged")) return ChatReply.Bad(Failure.Blocked, Tr.T("El filtro de {0} bloqueó la respuesta.", p.Label));
            if (status >= 500) return ChatReply.Bad(Failure.Server, Tr.T("{0} falló de su lado (HTTP {1}).", p.Label, status));
            return ChatReply.Bad(Failure.BadRequest, Tr.T("{0} rechazó la consulta (HTTP {1}): {2}", p.Label, status, detail));
        }
    }
}
