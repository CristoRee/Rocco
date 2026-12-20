// La puerta por la que entra Minecraft: un servidor WebSocket que solo escucha en esta PC. En el juego se
// conecta con /connect. Si el juego pide que la conexion vaya cifrada (lo trae asi de fabrica), se cifra.
using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

namespace Rocco
{
    public sealed class GameSocket : IDisposable
    {
        private readonly TcpClient client;
        private readonly NetworkStream stream;
        private readonly object writing = new object();
        private Cfb8 encoder;
        private Cfb8 decoder;
        private volatile bool closed;

        public event Action<string> Received;
        public event Action Closed;

        private GameSocket(TcpClient client)
        {
            this.client = client;
            stream = client.GetStream();
        }

        // ------------------------------------------------------------ el servidor

        public static TcpListener Listen(int port, Action<GameSocket> connected)
        {
            var listener = new TcpListener(IPAddress.Loopback, port);
            listener.Start();
            var thread = new Thread(() =>
            {
                while (true)
                {
                    TcpClient client;
                    try { client = listener.AcceptTcpClient(); }
                    catch (Exception) { return; }
                    ThreadPool.QueueUserWorkItem(_ =>
                    {
                        try
                        {
                            client.NoDelay = true;
                            client.ReceiveTimeout = 5000;
                            var socket = new GameSocket(client);
                            if (!socket.Handshake()) { client.Close(); return; }
                            client.ReceiveTimeout = 0;
                            connected(socket);
                            socket.ReadLoop();
                        }
                        catch (Exception e)
                        {
                            Log.Info("Conexion cortada: " + e.GetType().Name);
                            client.Close();
                        }
                    });
                }
            });
            thread.IsBackground = true;
            thread.Start();
            return listener;
        }

        private bool Handshake()
        {
            var head = new StringBuilder();
            while (!head.ToString().EndsWith("\r\n\r\n"))
            {
                int b = stream.ReadByte();
                if (b < 0 || head.Length > 8192) return false;
                head.Append((char)b);
            }
            string text = head.ToString();
            // Una pagina web abierta en el navegador tambien podria intentar conectarse: esas mandan "Origin". El juego no.
            if (Regex.IsMatch(text, @"(?im)^Origin:\s*https?://")) return false;
            Match key = Regex.Match(text, @"(?im)^Sec-WebSocket-Key:\s*(\S+)");
            if (!key.Success) return false;
            string accept;
            using (var sha = SHA1.Create())
                accept = Convert.ToBase64String(sha.ComputeHash(Encoding.ASCII.GetBytes(key.Groups[1].Value + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")));
            string answer = "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + accept + "\r\n";
            Match protocol = Regex.Match(text, @"(?im)^Sec-WebSocket-Protocol:\s*([^\r\n,]+)");
            if (protocol.Success) answer += "Sec-WebSocket-Protocol: " + protocol.Groups[1].Value.Trim() + "\r\n";
            byte[] bytes = Encoding.ASCII.GetBytes(answer + "\r\n");
            stream.Write(bytes, 0, bytes.Length);
            return true;
        }

        // ------------------------------------------------------------ mensajes

        private byte[] ReadExactly(int count)
        {
            var buffer = new byte[count];
            int at = 0;
            while (at < count)
            {
                int n = stream.Read(buffer, at, count - at);
                if (n <= 0) throw new EndOfStreamException();
                at += n;
            }
            return buffer;
        }

        private void ReadLoop()
        {
            var whole = new MemoryStream();
            try
            {
                while (!closed)
                {
                    byte[] head = ReadExactly(2);
                    bool last = (head[0] & 0x80) != 0;
                    int opcode = head[0] & 0x0F;
                    long length = head[1] & 0x7F;
                    if (length == 126)
                    {
                        byte[] more = ReadExactly(2);
                        length = (more[0] << 8) | more[1];
                    }
                    else if (length == 127)
                    {
                        byte[] more = ReadExactly(8);
                        length = 0;
                        for (int i = 0; i < 8; i++) length = (length << 8) | more[i];
                    }
                    if (length > 16 * 1024 * 1024) throw new InvalidDataException();
                    byte[] mask = (head[1] & 0x80) != 0 ? ReadExactly(4) : null;
                    byte[] data = ReadExactly((int)length);
                    if (mask != null) for (int i = 0; i < data.Length; i++) data[i] ^= mask[i & 3];
                    if (opcode == 8) break;
                    if (opcode == 9) { WriteFrame(10, data); continue; }
                    if (opcode == 10) continue;
                    whole.Write(data, 0, data.Length);
                    if (!last) continue;
                    byte[] message = whole.ToArray();
                    whole.SetLength(0);
                    // Al empezar a cifrar, el juego todavia manda algun mensaje en claro: ese no se descifra.
                    if (decoder != null && !(message.Length > 1 && message[0] == '{' && message[message.Length - 1] <= '}' && LooksPlain(message))) decoder.Run(message);
                    var handler = Received;
                    if (handler != null) handler(Encoding.UTF8.GetString(message));
                }
            }
            catch (IOException) { }
            catch (ObjectDisposedException) { }
            catch (InvalidDataException) { }
            finally { Dispose(); }
        }

        private static bool LooksPlain(byte[] message)
        {
            int start = Math.Min(message.Length, 24);
            for (int i = 0; i < start; i++) if (message[i] < 9 || message[i] > 126) return false;
            return true;
        }

        public void Send(string text)
        {
            lock (writing)
            {
                byte[] data = Encoding.UTF8.GetBytes(text);
                if (encoder != null) encoder.Run(data);
                WriteFrame(encoder != null ? 2 : 1, data);
            }
        }

        private void WriteFrame(int opcode, byte[] data)
        {
            if (closed) return;
            byte[] head;
            if (data.Length < 126) head = new byte[] { (byte)(0x80 | opcode), (byte)data.Length };
            else if (data.Length < 65536) head = new byte[] { (byte)(0x80 | opcode), 126, (byte)(data.Length >> 8), (byte)data.Length };
            else
            {
                head = new byte[10];
                head[0] = (byte)(0x80 | opcode);
                head[1] = 127;
                for (int i = 0; i < 8; i++) head[2 + i] = (byte)((long)data.Length >> (56 - 8 * i));
            }
            var frame = new byte[head.Length + data.Length];
            Buffer.BlockCopy(head, 0, frame, 0, head.Length);
            Buffer.BlockCopy(data, 0, frame, head.Length, data.Length);
            try { lock (writing) stream.Write(frame, 0, frame.Length); }
            catch (IOException) { Dispose(); }
            catch (ObjectDisposedException) { }
        }

        public void Dispose()
        {
            lock (writing)
            {
                if (closed) return;
                closed = true;
            }
            client.Close();
            var handler = Closed;
            if (handler != null) handler();
        }

        // ------------------------------------------------------------ cifrado (ws:encrypt: ECDH P-384 y AES-256-CFB8)

        // Lo que va adelante de los 96 bytes del punto en una clave publica P-384 (SubjectPublicKeyInfo).
        private static readonly byte[] SpkiHead =
        {
            0x30, 0x76, 0x30, 0x10, 0x06, 0x07, 0x2A, 0x86, 0x48, 0xCE, 0x3D, 0x02, 0x01, 0x06, 0x05, 0x2B, 0x81, 0x04, 0x00, 0x22, 0x03, 0x62, 0x00, 0x04,
        };

        private ECDiffieHellmanCng exchange;
        private byte[] salt;

        /// <summary>Lo que hay que mandarle al juego para empezar a cifrar.</summary>
        public Dictionary<string, object> OfferEncryption()
        {
            exchange = new ECDiffieHellmanCng(384) { KeyDerivationFunction = ECDiffieHellmanKeyDerivationFunction.Hash, HashAlgorithm = CngAlgorithm.Sha256 };
            salt = new byte[16];
            using (var random = RandomNumberGenerator.Create()) random.GetBytes(salt);
            byte[] blob = exchange.PublicKey.ToByteArray(); // 8 bytes de cabecera y el punto
            var key = new byte[SpkiHead.Length + 96];
            Buffer.BlockCopy(SpkiHead, 0, key, 0, SpkiHead.Length);
            Buffer.BlockCopy(blob, 8, key, SpkiHead.Length, 96);
            return Json.Obj("publicKey", Convert.ToBase64String(key), "salt", Convert.ToBase64String(salt));
        }

        /// <summary>El juego acepto y mando su clave: de aca en mas va todo cifrado.</summary>
        public void StartEncryption(string theirKey)
        {
            byte[] spki = Convert.FromBase64String(theirKey.Trim());
            var blob = new byte[8 + 96];
            // "ECK3": clave publica P-384 de CNG.
            blob[0] = 0x45; blob[1] = 0x43; blob[2] = 0x4B; blob[3] = 0x33; blob[4] = 48;
            Buffer.BlockCopy(spki, spki.Length - 96, blob, 8, 96);
            exchange.SecretPrepend = salt;
            byte[] secret;
            using (CngKey key = CngKey.Import(blob, CngKeyBlobFormat.EccPublicBlob)) secret = exchange.DeriveKeyMaterial(key);
            var iv = new byte[16];
            Buffer.BlockCopy(secret, 0, iv, 0, 16);
            lock (writing)
            {
                encoder = new Cfb8(secret, iv, true);
                decoder = new Cfb8(secret, iv, false);
            }
        }

        private sealed class Cfb8
        {
            private readonly ICryptoTransform block;
            private readonly byte[] state = new byte[16];
            private readonly byte[] output = new byte[16];
            private readonly bool encrypting;

            public Cfb8(byte[] key, byte[] iv, bool encrypting)
            {
                var aes = new AesCryptoServiceProvider { Mode = CipherMode.ECB, Padding = PaddingMode.None, KeySize = 256, Key = key };
                block = aes.CreateEncryptor();
                Buffer.BlockCopy(iv, 0, state, 0, 16);
                this.encrypting = encrypting;
            }

            public void Run(byte[] data)
            {
                for (int i = 0; i < data.Length; i++)
                {
                    block.TransformBlock(state, 0, 16, output, 0);
                    byte before = data[i];
                    data[i] = (byte)(before ^ output[0]);
                    Buffer.BlockCopy(state, 1, state, 0, 15);
                    state[15] = encrypting ? data[i] : before;
                }
            }
        }
    }
}
