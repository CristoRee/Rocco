// Parlantes y microfono de Windows (winmm), sin librerias de afuera.
using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

namespace Rocco
{
    internal static class Mm
    {
        [StructLayout(LayoutKind.Sequential)]
        public struct Format { public ushort Tag, Channels; public uint Rate, BytesPerSecond; public ushort Align, Bits, Extra; }

        [StructLayout(LayoutKind.Sequential)]
        public struct Header { public IntPtr Data; public uint Length, Recorded; public IntPtr User; public uint Flags, Loops; public IntPtr Next, Reserved; }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
        public struct OutCaps { public ushort Mid, Pid; public uint Version; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Name; public uint Formats; public ushort Channels, Reserved; public uint Support; }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
        public struct InCaps { public ushort Mid, Pid; public uint Version; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Name; public uint Formats; public ushort Channels, Reserved; }

        public const uint Done = 1, CallbackEvent = 0x50000, Mapper = 0xFFFFFFFF;

        [DllImport("winmm.dll")] public static extern uint waveOutOpen(out IntPtr handle, uint device, ref Format format, IntPtr callback, IntPtr instance, uint flags);
        [DllImport("winmm.dll")] public static extern uint waveOutPrepareHeader(IntPtr handle, IntPtr header, int size);
        [DllImport("winmm.dll")] public static extern uint waveOutUnprepareHeader(IntPtr handle, IntPtr header, int size);
        [DllImport("winmm.dll")] public static extern uint waveOutWrite(IntPtr handle, IntPtr header, int size);
        [DllImport("winmm.dll")] public static extern uint waveOutReset(IntPtr handle);
        [DllImport("winmm.dll")] public static extern uint waveOutClose(IntPtr handle);
        [DllImport("winmm.dll")] public static extern uint waveOutGetNumDevs();
        [DllImport("winmm.dll", CharSet = CharSet.Auto)] public static extern uint waveOutGetDevCaps(UIntPtr device, out OutCaps caps, int size);

        [DllImport("winmm.dll")] public static extern uint waveInOpen(out IntPtr handle, uint device, ref Format format, IntPtr callback, IntPtr instance, uint flags);
        [DllImport("winmm.dll")] public static extern uint waveInPrepareHeader(IntPtr handle, IntPtr header, int size);
        [DllImport("winmm.dll")] public static extern uint waveInUnprepareHeader(IntPtr handle, IntPtr header, int size);
        [DllImport("winmm.dll")] public static extern uint waveInAddBuffer(IntPtr handle, IntPtr header, int size);
        [DllImport("winmm.dll")] public static extern uint waveInStart(IntPtr handle);
        [DllImport("winmm.dll")] public static extern uint waveInReset(IntPtr handle);
        [DllImport("winmm.dll")] public static extern uint waveInClose(IntPtr handle);
        [DllImport("winmm.dll")] public static extern uint waveInGetNumDevs();
        [DllImport("winmm.dll", CharSet = CharSet.Auto)] public static extern uint waveInGetDevCaps(UIntPtr device, out InCaps caps, int size);

        public static readonly int HeaderSize = Marshal.SizeOf(typeof(Header));
        public static readonly int FlagsAt = Marshal.OffsetOf(typeof(Header), "Flags").ToInt32();
        public static readonly int RecordedAt = Marshal.OffsetOf(typeof(Header), "Recorded").ToInt32();

        public static Format Pcm(int rate, int channels)
        {
            return new Format { Tag = 1, Channels = (ushort)channels, Rate = (uint)rate, Bits = 16, Align = (ushort)(channels * 2), BytesPerSecond = (uint)(rate * channels * 2) };
        }

        /// <summary>Un pedazo de audio en memoria fija, con su cabecera.</summary>
        public sealed class Block : IDisposable
        {
            public readonly IntPtr Pointer;
            public readonly IntPtr Data;
            public readonly int Size;

            public Block(int size)
            {
                Size = size;
                Data = Marshal.AllocHGlobal(size);
                Pointer = Marshal.AllocHGlobal(HeaderSize);
                Marshal.StructureToPtr(new Header { Data = Data, Length = (uint)size }, Pointer, false);
            }

            public bool Finished { get { return ((uint)Marshal.ReadInt32(Pointer, FlagsAt) & Done) != 0; } }
            public int Recorded { get { return Marshal.ReadInt32(Pointer, RecordedAt); } }
            public void Dispose() { Marshal.FreeHGlobal(Data); Marshal.FreeHGlobal(Pointer); }
        }
    }

    public static class Devices
    {
        public static List<string> Outputs()
        {
            var names = new List<string>();
            for (uint i = 0; i < Mm.waveOutGetNumDevs(); i++)
            {
                Mm.OutCaps caps;
                if (Mm.waveOutGetDevCaps((UIntPtr)i, out caps, Marshal.SizeOf(typeof(Mm.OutCaps))) == 0) names.Add(caps.Name);
            }
            return names;
        }

        public static List<string> Inputs()
        {
            var names = new List<string>();
            for (uint i = 0; i < Mm.waveInGetNumDevs(); i++)
            {
                Mm.InCaps caps;
                if (Mm.waveInGetDevCaps((UIntPtr)i, out caps, Marshal.SizeOf(typeof(Mm.InCaps))) == 0) names.Add(caps.Name);
            }
            return names;
        }

        /// <summary>El numero de ese equipo, o el de Windows si no esta (o no se eligio ninguno).</summary>
        public static uint Number(List<string> names, string wanted)
        {
            int at = wanted == "" ? -1 : names.IndexOf(wanted);
            return at < 0 ? Mm.Mapper : (uint)at;
        }
    }

    /// <summary>Un audio que puede ir llegando mientras suena: PCM de 16 bits, mono.</summary>
    public sealed class Sound
    {
        private readonly MemoryStream data = new MemoryStream();
        private long readAt;
        private bool complete;
        public int Rate = 24000;

        public void Add(byte[] bytes, int from, int count)
        {
            lock (data)
            {
                data.Position = data.Length;
                data.Write(bytes, from, count);
                Monitor.PulseAll(data);
            }
        }

        public void Finish() { lock (data) { complete = true; Monitor.PulseAll(data); } }
        public long Length { get { lock (data) return data.Length; } }
        public byte[] ToArray() { lock (data) return data.ToArray(); }

        /// <summary>Espera a tener ese tanto (o todo).</summary>
        public void WaitFor(int bytes, int timeoutMs)
        {
            DateTime until = DateTime.UtcNow.AddMilliseconds(timeoutMs);
            lock (data)
                while (!complete && data.Length < bytes)
                {
                    int left = (int)(until - DateTime.UtcNow).TotalMilliseconds;
                    if (left <= 0 || !Monitor.Wait(data, left)) return;
                }
        }

        /// <summary>Lee lo que haya: 0 si todavia no llego mas, -1 si termino.</summary>
        public int Read(byte[] buffer)
        {
            lock (data)
            {
                int available = (int)Math.Min(buffer.Length, data.Length - readAt) & ~1;
                if (available <= 0) return complete ? -1 : 0;
                data.Position = readAt;
                int n = data.Read(buffer, 0, available);
                readAt += n;
                return n;
            }
        }
    }

    public static class Wav
    {
        public static byte[] Write(byte[] pcm, int rate)
        {
            var output = new MemoryStream();
            var w = new BinaryWriter(output);
            w.Write(Encoding.ASCII.GetBytes("RIFF"));
            w.Write(36 + pcm.Length);
            w.Write(Encoding.ASCII.GetBytes("WAVEfmt "));
            w.Write(16);
            w.Write((short)1);
            w.Write((short)1);
            w.Write(rate);
            w.Write(rate * 2);
            w.Write((short)2);
            w.Write((short)16);
            w.Write(Encoding.ASCII.GetBytes("data"));
            w.Write(pcm.Length);
            w.Write(pcm);
            w.Flush();
            return output.ToArray();
        }
    }

    /// <summary>Entiende un WAV a medida que llega y lo pasa a mono. El tamaño del encabezado no importa (en vivo viene mal).</summary>
    public sealed class WavReader
    {
        private readonly Sound sound;
        private readonly MemoryStream pending = new MemoryStream();
        private bool started;
        private int channels = 1;
        public bool Bad;

        public WavReader(Sound sound) { this.sound = sound; }

        public void Feed(byte[] bytes, int count)
        {
            pending.Position = pending.Length;
            pending.Write(bytes, 0, count);
            byte[] all = pending.ToArray();
            int at = 0;
            if (!started)
            {
                if (all.Length < 12) return;
                if (Encoding.ASCII.GetString(all, 0, 4) != "RIFF") { Bad = true; return; }
                int p = 12;
                while (true)
                {
                    if (p + 8 > all.Length) return;
                    string id = Encoding.ASCII.GetString(all, p, 4);
                    uint size = BitConverter.ToUInt32(all, p + 4);
                    if (id == "data") { at = p + 8; break; }
                    if (p + 8 + size > all.Length) return;
                    if (id == "fmt ")
                    {
                        channels = BitConverter.ToInt16(all, p + 10);
                        sound.Rate = BitConverter.ToInt32(all, p + 12);
                        if (BitConverter.ToInt16(all, p + 22) != 16 || channels < 1) { Bad = true; return; }
                    }
                    p += 8 + (int)size + ((int)size & 1);
                }
                started = true;
            }
            int frame = 2 * channels;
            int whole = (all.Length - at) / frame * frame;
            if (channels == 1) sound.Add(all, at, whole);
            else
            {
                var mono = new byte[whole / channels];
                for (int f = 0; f < whole / frame; f++)
                {
                    int sum = 0;
                    for (int c = 0; c < channels; c++) sum += BitConverter.ToInt16(all, at + f * frame + c * 2);
                    short s = (short)(sum / channels);
                    mono[f * 2] = (byte)s;
                    mono[f * 2 + 1] = (byte)(s >> 8);
                }
                sound.Add(mono, 0, mono.Length);
            }
            pending.SetLength(0);
            pending.Write(all, at + whole, all.Length - at - whole);
        }
    }

    /// <summary>Hace sonar un audio, con el volumen y el lado cambiando en vivo (Rocco camina mientras habla).</summary>
    public static class Speaker
    {
        private const int BlockMs = 40;
        private const int Blocks = 4;

        /// <summary>Vuelve cuando termino. 'gain' da volumen (0 a 2) y lado (-1 a 1) en cada pedacito; 'stop' lo corta.</summary>
        public static bool Play(Sound sound, Func<float[]> gain, Func<bool> stop)
        {
            sound.WaitFor(sound.Rate * 2 * 3 / 10, 15000);
            if (sound.Length == 0) return false;
            int rate = sound.Rate;
            var format = Mm.Pcm(rate, 2);
            var done = new AutoResetEvent(false);
            IntPtr signal = done.SafeWaitHandle.DangerousGetHandle();
            IntPtr device;
            uint number = Devices.Number(Devices.Outputs(), Settings.Get("voz.salida"));
            if (Mm.waveOutOpen(out device, number, ref format, signal, IntPtr.Zero, Mm.CallbackEvent) != 0
                && Mm.waveOutOpen(out device, Mm.Mapper, ref format, signal, IntPtr.Zero, Mm.CallbackEvent) != 0) return false;
            int samples = rate * BlockMs / 1000;
            var mono = new byte[samples * 2];
            var stereo = new byte[samples * 4];
            var free = new Queue<Mm.Block>();
            var busy = new Queue<Mm.Block>();
            for (int i = 0; i < Blocks; i++)
            {
                var block = new Mm.Block(stereo.Length);
                Mm.waveOutPrepareHeader(device, block.Pointer, Mm.HeaderSize);
                free.Enqueue(block);
            }
            float left = -1, right = -1;
            bool ended = false;
            try
            {
                while (!ended || busy.Count > 0)
                {
                    if (stop()) return true;
                    while (busy.Count > 0 && busy.Peek().Finished) free.Enqueue(busy.Dequeue());
                    if (ended || free.Count == 0) { done.WaitOne(30); continue; }
                    int n = sound.Read(mono);
                    if (n < 0) { ended = true; continue; }
                    // Todavia no llego mas audio: un cachito de silencio antes que un ruido.
                    Array.Clear(mono, n, mono.Length - n);
                    float[] g = gain();
                    float side = Math.Max(-1, Math.Min(1, g[1]));
                    float toLeft = g[0] * (side > 0 ? 1 - side * 0.75f : 1);
                    float toRight = g[0] * (side < 0 ? 1 + side * 0.75f : 1);
                    if (left < 0) { left = toLeft; right = toRight; }
                    for (int i = 0; i < samples; i++)
                    {
                        // De a poquito: un salto de volumen se oye como un "clic".
                        float k = (i + 1f) / samples;
                        short s = (short)(mono[i * 2] | (mono[i * 2 + 1] << 8));
                        Put(stereo, i * 4, s * (left + (toLeft - left) * k));
                        Put(stereo, i * 4 + 2, s * (right + (toRight - right) * k));
                    }
                    left = toLeft;
                    right = toRight;
                    Mm.Block next = free.Dequeue();
                    Marshal.Copy(stereo, 0, next.Data, stereo.Length);
                    Mm.waveOutWrite(device, next.Pointer, Mm.HeaderSize);
                    busy.Enqueue(next);
                }
                return true;
            }
            finally
            {
                Mm.waveOutReset(device);
                foreach (var list in new[] { free, busy })
                    foreach (Mm.Block b in list) { Mm.waveOutUnprepareHeader(device, b.Pointer, Mm.HeaderSize); b.Dispose(); }
                Mm.waveOutClose(device);
                done.Close();
            }
        }

        private static void Put(byte[] to, int at, float value)
        {
            short s = (short)Math.Max(short.MinValue, Math.Min(short.MaxValue, value));
            to[at] = (byte)s;
            to[at + 1] = (byte)(s >> 8);
        }
    }

    /// <summary>El microfono a 16 kHz mono, de a 50 ms (Windows convierte lo que grabe el equipo).</summary>
    public sealed class Microphone : IDisposable
    {
        public const int Rate = 16000;
        public const int BlockMs = 50;
        private readonly AutoResetEvent ready = new AutoResetEvent(false);
        private readonly Queue<Mm.Block> blocks = new Queue<Mm.Block>();
        private readonly IntPtr device;
        private readonly float gain;

        public Microphone()
        {
            var format = Mm.Pcm(Rate, 1);
            uint number = Devices.Number(Devices.Inputs(), Settings.Get("mic.equipo"));
            IntPtr signal = ready.SafeWaitHandle.DangerousGetHandle();
            uint error = Mm.waveInOpen(out device, number, ref format, signal, IntPtr.Zero, Mm.CallbackEvent);
            if (error != 0 && number != Mm.Mapper) error = Mm.waveInOpen(out device, Mm.Mapper, ref format, signal, IntPtr.Zero, Mm.CallbackEvent);
            if (error != 0) throw new InvalidOperationException(Tr.T("No pude abrir el micrófono. Fijate que esté enchufado y que Windows deje usarlo (Configuración > Privacidad > Micrófono)."));
            gain = (float)Math.Max(0.1, Math.Min(5, Settings.Number("mic.ganancia")));
            for (int i = 0; i < 6; i++)
            {
                var block = new Mm.Block(Rate * 2 * BlockMs / 1000);
                Mm.waveInPrepareHeader(device, block.Pointer, Mm.HeaderSize);
                Mm.waveInAddBuffer(device, block.Pointer, Mm.HeaderSize);
                blocks.Enqueue(block);
            }
            Mm.waveInStart(device);
        }

        /// <summary>Los proximos 50 ms, o null si el microfono dejo de mandar.</summary>
        public byte[] Read()
        {
            Mm.Block block = blocks.Peek();
            for (int i = 0; !block.Finished; i++)
            {
                if (i > 20) return null;
                ready.WaitOne(100);
            }
            blocks.Dequeue();
            var data = new byte[block.Recorded & ~1];
            Marshal.Copy(block.Data, data, 0, data.Length);
            Mm.waveInAddBuffer(device, block.Pointer, Mm.HeaderSize);
            blocks.Enqueue(block);
            if (Math.Abs(gain - 1) > 0.01f)
                for (int i = 0; i + 1 < data.Length; i += 2)
                {
                    short s = (short)Math.Max(short.MinValue, Math.Min(short.MaxValue, (short)(data[i] | (data[i + 1] << 8)) * gain));
                    data[i] = (byte)s;
                    data[i + 1] = (byte)(s >> 8);
                }
            return data;
        }

        public static double Level(byte[] frame)
        {
            double sum = 0;
            for (int i = 0; i + 1 < frame.Length; i += 2)
            {
                short s = (short)(frame[i] | (frame[i + 1] << 8));
                sum += (double)s * s;
            }
            return frame.Length < 2 ? 0 : Math.Sqrt(sum / (frame.Length / 2));
        }

        public void Dispose()
        {
            Mm.waveInReset(device);
            foreach (Mm.Block b in blocks) { Mm.waveInUnprepareHeader(device, b.Pointer, Mm.HeaderSize); b.Dispose(); }
            Mm.waveInClose(device);
            ready.Close();
        }
    }
}
