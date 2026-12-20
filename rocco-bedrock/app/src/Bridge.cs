// La charla con el complemento. Un complemento de Bedrock no puede mandar nada afuera del juego por su cuenta,
// asi que la app le pregunta cada tanto con un comando (rocco:puente) y Rocco le contesta en el resultado. En cada
// vuelta viaja un pedazo de ida y otro de vuelta; los mensajes largos se parten solos.
//
// OJO con el ritmo: si llegan muchos comandos por segundo, Minecraft echa al jugador ("Desconexion del anfitrion").
// Con 8 por segundo pasaba a los 20 segundos; con 3 anda horas. Por eso hay un cupo (Allowance).
using System;
using System.Collections.Generic;
using System.Text;
using System.Threading;

namespace Rocco
{
    public sealed class Bridge
    {
        private const int OutChunk = 1800;
        /// <summary>Cada cuanto se pregunta si no hay nada que llevar.</summary>
        private const int CalmMs = 350;
        /// <summary>Despues de llevarle algo, enseguida se pasa a buscar lo que contesto (un tick del juego son 50 ms).</summary>
        private const int FollowMs = 110;
        private const double PerSecond = 3.2;
        private const double Burst = 7;
        private const int AnswerMs = 6000;

        private readonly GameSocket socket;
        private readonly string session = Guid.NewGuid().ToString("N").Substring(0, 8);
        private readonly StringBuilder outgoing = new StringBuilder();
        private readonly StringBuilder incoming = new StringBuilder();
        private readonly AutoResetEvent wake = new AutoResetEvent(false);
        private readonly AutoResetEvent answered = new AutoResetEvent(false);
        private readonly object sync = new object();
        private volatile bool alive = true;
        private string waitingFor;
        private string lastAnswer;
        private int lastStatus;
        private int seq;
        private string encryptId;

        public string Player = "";
        /// <summary>El complemento contesto al menos una vez.</summary>
        public volatile bool Ready;
        /// <summary>Volumen (0 a 1) y lado (-1 a 1) con que se oye a Rocco desde donde estas.</summary>
        public event Action<float, float> Placed;
        public event Action<Dictionary<string, object>> Message;
        /// <summary>Lo que escribiste en el chat del juego (quien, que).</summary>
        public event Action<string, string> Chat;
        public event Action StateChanged;
        public event Action Ended;

        public Bridge(GameSocket socket)
        {
            this.socket = socket;
            socket.Received += OnReceived;
            socket.Closed += () =>
            {
                alive = false;
                wake.Set();
                answered.Set();
                var handler = Ended;
                if (handler != null) handler();
            };
        }

        public void Start()
        {
            var thread = new Thread(Run) { IsBackground = true, Name = "Puente" };
            thread.Start();
        }

        public void Close() { socket.Dispose(); }

        public void Send(params object[] pairs)
        {
            string text = Encode(Json.Write(Json.Obj(pairs)));
            lock (sync) outgoing.Append(text).Append('|');
            wake.Set();
        }

        // ------------------------------------------------------------ el juego

        private static string Envelope(string purpose, string id, object body)
        {
            return Json.Write(Json.Obj("header", Json.Obj("version", 1, "requestId", id, "messagePurpose", purpose, "messageType", "commandRequest"), "body", body));
        }

        private void Command(string line, string id)
        {
            socket.Send(Envelope("commandRequest", id, Json.Obj("version", 1, "commandLine", line, "origin", Json.Obj("type", "player"))));
        }

        private void OnReceived(string text)
        {
            if (Trace) Log.Info("juego: " + (text.Length > 700 ? text.Substring(0, 700) : text));
            object root;
            try { root = Json.Read(text); }
            catch (Exception) { return; }
            string purpose = Json.Str(root, "header.messagePurpose");
            string id = Json.Str(root, "header.requestId");
            if (encryptId != null && (purpose == "ws:encrypt" || (id == encryptId && Json.Str(root, "body.publicKey") != "")))
            {
                string key = Json.Str(root, "body.publicKey");
                encryptId = null;
                if (key != "")
                {
                    try { socket.StartEncryption(key); }
                    catch (Exception e) { Log.Info("No pude cifrar: " + e.GetType().Name); }
                }
                answered.Set();
                return;
            }
            if (purpose == "event")
            {
                string name = Json.Str(root, "header.eventName", Json.Str(root, "body.eventName"));
                if (name != "PlayerMessage") return;
                string type = Json.Str(root, "body.type", Json.Str(root, "body.properties.MessageType"));
                string sender = Json.Str(root, "body.sender", Json.Str(root, "body.properties.Sender"));
                string message = Json.Str(root, "body.message", Json.Str(root, "body.properties.Message"));
                var handler = Chat;
                if (type == "chat" && handler != null) handler(sender, message);
                return;
            }
            if (id == "" || id != waitingFor) return;
            lastAnswer = Json.Str(root, "body.statusMessage");
            lastStatus = (int)Json.Num(root, "body.statusCode");
            waitingFor = null;
            answered.Set();
        }

        public static bool Trace;

        /// <summary>Corre un comando y devuelve lo que contesto, o null si no contesto.</summary>
        private string Ask(string line)
        {
            string id = Guid.NewGuid().ToString();
            answered.Reset();
            waitingFor = id;
            Command(line, id);
            if (!answered.WaitOne(AnswerMs) || !alive) return null;
            return lastAnswer ?? "";
        }

        // ------------------------------------------------------------ las vueltas

        private double saved = Burst;
        private DateTime lastAsk = DateTime.UtcNow;

        /// <summary>Espera hasta que haya cupo para otro comando.</summary>
        private void Allowance()
        {
            while (alive)
            {
                DateTime now = DateTime.UtcNow;
                saved = Math.Min(Burst, saved + (now - lastAsk).TotalSeconds * PerSecond);
                lastAsk = now;
                if (saved >= 1) { saved -= 1; return; }
                Thread.Sleep((int)Math.Ceiling((1 - saved) / PerSecond * 1000));
            }
        }

        private void Run()
        {
            try
            {
                encryptId = Guid.NewGuid().ToString();
                answered.Reset();
                socket.Send(Envelope("ws:encrypt", encryptId, socket.OfferEncryption()));
                if (!answered.WaitOne(1500)) { encryptId = null; Log.Info("Sigo sin cifrar."); }
                if (!alive) return;
                socket.Send(Envelope("subscribe", Guid.NewGuid().ToString(), Json.Obj("eventName", "PlayerMessage")));
                int misses = 0;
                while (alive)
                {
                    Allowance();
                    string chunk;
                    lock (sync) chunk = outgoing.ToString(0, Math.Min(OutChunk, outgoing.Length));
                    seq++;
                    string answer = Ask("rocco:puente \"" + session + "\" " + seq + " \"" + (chunk == "" ? "-" : chunk) + "\"");
                    if (!alive) return;
                    bool more = false;
                    if (answer != null && answer.StartsWith("R1;"))
                    {
                        misses = 0;
                        lock (sync) outgoing.Remove(0, chunk.Length);
                        if (!Ready)
                        {
                            Ready = true;
                            Changed();
                        }
                        more = Take(answer);
                    }
                    else
                    {
                        // Entro al mundo sin Rocco, o los paquetes se estan recargando.
                        if (++misses == 3 && Ready) { Ready = false; Changed(); }
                        if (misses == 3) Log.Info("El complemento no contesta (" + lastStatus + "): " + answer);
                        if (answer == null) seq--;
                        wake.WaitOne(1500);
                        continue;
                    }
                    bool pending;
                    lock (sync) pending = outgoing.Length > 0;
                    if (more || pending) continue;
                    if (chunk != "") Thread.Sleep(FollowMs);
                    else wake.WaitOne(CalmMs);
                }
            }
            catch (Exception e)
            {
                Log.Info("Puente: " + e);
                socket.Dispose();
            }
        }

        private void Changed()
        {
            var handler = StateChanged;
            if (handler != null) handler();
        }

        // "R1;volumen;lado;queda;datos"
        private bool Take(string answer)
        {
            string[] parts = answer.Split(new[] { ';' }, 5);
            if (parts.Length < 5) return false;
            int volume, side;
            if (int.TryParse(parts[1], out volume) && int.TryParse(parts[2], out side))
            {
                var placed = Placed;
                if (placed != null) placed(volume / 100f, side / 100f);
            }
            incoming.Append(parts[4]);
            while (true)
            {
                string all = incoming.ToString();
                int end = all.IndexOf('|');
                if (end < 0) break;
                incoming.Remove(0, end + 1);
                try
                {
                    var message = Json.Read(Decode(all.Substring(0, end))) as Dictionary<string, object>;
                    var handler = Message;
                    if (message != null && handler != null) handler(message);
                }
                catch (Exception e) { Log.Info("Mensaje que no entendi: " + e.GetType().Name); }
            }
            return parts[3] == "1";
        }

        // Sin comillas, barras, espacios ni %: pasa tal cual por un comando y por un mensaje del juego.
        public static string Encode(string text)
        {
            var output = new StringBuilder(text.Length * 2);
            foreach (byte b in Encoding.UTF8.GetBytes(text))
            {
                char c = (char)b;
                if ((c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_' || c == '.' || c == ',' || c == ':') output.Append(c);
                else if (c == ' ') output.Append('+');
                else output.Append('~').Append(b.ToString("X2"));
            }
            return output.ToString();
        }

        public static string Decode(string text)
        {
            var bytes = new List<byte>(text.Length);
            for (int i = 0; i < text.Length; i++)
            {
                char c = text[i];
                if (c == '+') bytes.Add((byte)' ');
                else if (c == '~' && i + 2 < text.Length)
                {
                    bytes.Add(Convert.ToByte(text.Substring(i + 1, 2), 16));
                    i += 2;
                }
                else bytes.Add((byte)c);
            }
            return Encoding.UTF8.GetString(bytes.ToArray());
        }
    }
}
