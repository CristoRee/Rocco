// La ventana: Inicio (conectar y como anda todo), Cerebro, Voz y Microfono.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace Rocco
{
    internal static class Look
    {
        public static readonly Color Back = Color.FromArgb(24, 28, 33), Side = Color.FromArgb(17, 20, 24), Card = Color.FromArgb(34, 40, 47), Field = Color.FromArgb(20, 24, 29),
            Border = Color.FromArgb(62, 72, 82), Ink = Color.FromArgb(236, 239, 242), Soft = Color.FromArgb(160, 170, 180), Green = Color.FromArgb(98, 178, 74), GreenHot = Color.FromArgb(116, 198, 90),
            Yellow = Color.FromArgb(240, 196, 84), Red = Color.FromArgb(232, 104, 92);
        public static readonly Font Normal = new Font("Segoe UI", 9.75f), Bold = new Font("Segoe UI Semibold", 9.75f), Title = new Font("Segoe UI Semibold", 17f), Head = new Font("Segoe UI Semibold", 11.5f),
            Small = new Font("Segoe UI", 8.75f), Mono = new Font("Consolas", 12f, FontStyle.Bold);
    }

    /// <summary>Boton plano con puntas redondeadas.</summary>
    internal sealed class FlatButton : Button
    {
        private bool hot;
        public bool Strong;
        public bool Selected;

        public FlatButton(string text, bool strong)
        {
            Text = text;
            Strong = strong;
            Font = Look.Bold;
            ForeColor = Look.Ink;
            FlatStyle = FlatStyle.Flat;
            FlatAppearance.BorderSize = 0;
            AutoSize = true;
            AutoSizeMode = AutoSizeMode.GrowAndShrink;
            Padding = new Padding(10, 5, 10, 5);
            Margin = new Padding(0, 3, 8, 3);
            Cursor = Cursors.Hand;
            SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer, true);
        }

        protected override void OnMouseEnter(EventArgs e) { hot = true; Invalidate(); base.OnMouseEnter(e); }
        protected override void OnMouseLeave(EventArgs e) { hot = false; Invalidate(); base.OnMouseLeave(e); }

        protected override void OnPaint(PaintEventArgs e)
        {
            Graphics g = e.Graphics;
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.Clear(Parent == null ? Look.Back : Parent.BackColor);
            Color fill = Strong ? hot ? Look.GreenHot : Look.Green : Selected ? Color.FromArgb(48, 60, 52) : hot ? Color.FromArgb(58, 68, 78) : Color.FromArgb(46, 54, 63);
            if (!Enabled) fill = Color.FromArgb(40, 46, 52);
            var r = new Rectangle(0, 0, Width - 1, Height - 1);
            using (GraphicsPath path = Round(r, 6))
            using (var brush = new SolidBrush(fill))
            {
                g.FillPath(brush, path);
                if (Focused && ShowFocusCues) using (var pen = new Pen(Look.Ink)) g.DrawPath(pen, path);
            }
            if (Selected) using (var brush = new SolidBrush(Look.Green)) g.FillRectangle(brush, 0, 6, 3, Height - 13);
            TextFormatFlags align = TextAlign == ContentAlignment.MiddleLeft ? TextFormatFlags.Left : TextFormatFlags.HorizontalCenter;
            Rectangle inside = TextAlign == ContentAlignment.MiddleLeft ? new Rectangle(14, 0, Width - 16, Height) : ClientRectangle;
            TextRenderer.DrawText(g, Text, Font, inside, Enabled ? Strong ? Color.White : Look.Ink : Look.Soft, align | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix);
        }

        public static GraphicsPath Round(Rectangle r, int radius)
        {
            var path = new GraphicsPath();
            int d = radius * 2;
            path.AddArc(r.X, r.Y, d, d, 180, 90);
            path.AddArc(r.Right - d, r.Y, d, d, 270, 90);
            path.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
            path.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
            path.CloseFigure();
            return path;
        }
    }

    /// <summary>La lista desplegable de Windows, con la flecha y el borde oscuros.</summary>
    internal sealed class DarkCombo : ComboBox
    {
        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            // De entrada Windows deja el texto marcado en azul.
            if (DropDownStyle == ComboBoxStyle.DropDown) BeginInvoke(new Action(() => { if (!IsDisposed && !Focused) SelectionLength = 0; }));
        }

        protected override void OnResize(EventArgs e)
        {
            base.OnResize(e);
            if (DropDownStyle == ComboBoxStyle.DropDown && !Focused && IsHandleCreated) SelectionLength = 0;
        }

        protected override void WndProc(ref Message m)
        {
            base.WndProc(ref m);
            if (m.Msg != 0x000F) return;
            using (Graphics g = Graphics.FromHwnd(Handle))
            using (var fill = new SolidBrush(Look.Field))
            using (var ink = new SolidBrush(Look.Soft))
            using (var line = new Pen(Look.Border))
            {
                int w = SystemInformation.VerticalScrollBarWidth + 2;
                g.FillRectangle(fill, Width - w, 1, w - 1, Height - 2);
                g.DrawRectangle(line, 0, 0, Width - 1, Height - 1);
                g.SmoothingMode = SmoothingMode.AntiAlias;
                float x = Width - w / 2f - 1, y = Height / 2f, r = w / 5f;
                g.FillPolygon(ink, new[] { new PointF(x - r, y - r / 2), new PointF(x + r, y - r / 2), new PointF(x, y + r / 2 + 1) });
            }
        }
    }

    /// <summary>Un recuadro con titulo adentro de una pagina.</summary>
    internal sealed class Card : TableLayoutPanel
    {
        public Card(string title)
        {
            BackColor = Look.Card;
            AutoSize = true;
            AutoSizeMode = AutoSizeMode.GrowAndShrink;
            ColumnCount = 1;
            Padding = new Padding(18, 14, 18, 14);
            Margin = new Padding(0, 0, 0, 14);
            ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            if (title != null) Controls.Add(new Label { Text = title, Font = Look.Head, ForeColor = Look.Ink, AutoSize = true, Margin = new Padding(0, 0, 0, 8), UseMnemonic = false });
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            using (var pen = new Pen(Look.Border)) e.Graphics.DrawRectangle(pen, 0, 0, Width - 1, Height - 1);
        }
    }

    public sealed class MainWindow : Form
    {
        [DllImport("dwmapi.dll")] private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr SendMessage(IntPtr window, int message, IntPtr wide, string text);
        [DllImport("uxtheme.dll", CharSet = CharSet.Unicode)] private static extern int SetWindowTheme(IntPtr window, string app, string list);

        private readonly List<FlatButton> tabs = new List<FlatButton>();
        private readonly Panel body = new Panel { Dock = DockStyle.Fill, AutoScroll = true, BackColor = Look.Back, Padding = new Padding(26, 22, 26, 10) };
        private readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer { Interval = 700 };
        private readonly NotifyIcon tray = new NotifyIcon();
        private readonly float scale;
        private int page;
        private Action refresh = () => { };
        private bool quitting, told;
        private bool waitingToPrepare;

        public MainWindow()
        {
            using (Graphics g = CreateGraphics()) scale = g.DpiX / 96f;
            Text = (Settings.TestCopy ? "[COPIA DE PRUEBA] " : "") + "Rocco: " + Tr.T("voz e IA");
            Font = Look.Normal;
            BackColor = Look.Back;
            ForeColor = Look.Ink;
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            ClientSize = new Size(S(860), S(640));
            MinimumSize = new Size(S(760), S(520));
            StartPosition = FormStartPosition.CenterScreen;
            body.HandleCreated += (s, e) => SetWindowTheme(body.Handle, "DarkMode_Explorer", null);
            Controls.Add(body);
            Controls.Add(SidePanel());
            timer.Tick += (s, e) => Tick();
            timer.Start();
            App.Changed += () => Later(() => refresh());
            App.ShowRequested += () => Later(() => { Bring(); Open(1); });
            tray.Icon = Icon;
            tray.Text = "Rocco: " + Tr.T("voz e IA");
            tray.Visible = true;
            tray.DoubleClick += (s, e) => Bring();
            tray.ContextMenu = new ContextMenu(new[] { new MenuItem(Tr.T("Abrir"), (s, e) => Bring()), new MenuItem(Tr.T("Salir"), (s, e) => { quitting = true; Close(); }) });
            Open(0);
        }

        private int S(float v) { return (int)Math.Round(v * scale); }
        private void Later(Action a) { if (IsHandleCreated && !IsDisposed) try { BeginInvoke(a); } catch (InvalidOperationException) { } }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            int on = 1;
            try { DwmSetWindowAttribute(Handle, 20, ref on, 4); } catch (DllNotFoundException) { }
        }

        private void Bring()
        {
            Show();
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Activate();
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            // Con el juego conectado, la cruz la manda al lado del reloj: si se cerrara, Rocco se quedaria mudo.
            if (!quitting && e.CloseReason == CloseReason.UserClosing && App.Connected)
            {
                e.Cancel = true;
                Hide();
                if (!told) tray.ShowBalloonTip(4000, "Rocco", Tr.T("Sigo acá abajo, al lado del reloj, mientras jugás."), ToolTipIcon.None);
                told = true;
                return;
            }
            tray.Visible = false;
            base.OnFormClosing(e);
        }

        // ------------------------------------------------------------ piezas

        private Control SidePanel()
        {
            var side = new Panel { Dock = DockStyle.Left, Width = S(196), BackColor = Look.Side };
            var flow = new FlowLayoutPanel { Dock = DockStyle.Fill, FlowDirection = FlowDirection.TopDown, WrapContents = false, Padding = new Padding(S(14), S(18), S(10), 0), BackColor = Look.Side };
            var picture = new PictureBox { Size = new Size(S(92), S(92)), SizeMode = PictureBoxSizeMode.Zoom, Margin = new Padding(S(34), 0, 0, S(10)) };
            using (Stream stream = typeof(MainWindow).Assembly.GetManifestResourceStream("rocco.png")) if (stream != null) picture.Image = Image.FromStream(stream);
            flow.Controls.Add(picture);
            string[] names = { Tr.T("Inicio"), Tr.T("Cerebro"), Tr.T("Voz"), Tr.T("Micrófono") };
            for (int i = 0; i < names.Length; i++)
            {
                int n = i;
                var b = new FlatButton(names[i], false) { AutoSize = false, Size = new Size(S(168), S(38)), TextAlign = ContentAlignment.MiddleLeft, Margin = new Padding(0, 0, 0, S(6)) };
                b.Click += (s, e) => Open(n);
                tabs.Add(b);
                flow.Controls.Add(b);
            }
            side.Controls.Add(flow);
            side.Controls.Add(new Label { Text = "v" + App.Version + "  ·  CristoRee", ForeColor = Look.Soft, Font = Look.Small, Dock = DockStyle.Bottom, Height = S(28), TextAlign = ContentAlignment.MiddleCenter });
            return side;
        }

        private FlowLayoutPanel column;

        private void Open(int n)
        {
            page = n;
            for (int i = 0; i < tabs.Count; i++) { tabs[i].Selected = i == n; tabs[i].Invalidate(); }
            refresh = () => { };
            body.SuspendLayout();
            foreach (Control c in body.Controls.Cast<Control>().ToArray()) { body.Controls.Remove(c); c.Dispose(); }
            column = new FlowLayoutPanel { Dock = DockStyle.Top, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, FlowDirection = FlowDirection.TopDown, WrapContents = false, BackColor = Look.Back };
            column.SizeChanged += (s, e) => Stretch();
            if (n == 0) HomePage();
            else if (n == 1) BrainPage();
            else if (n == 2) VoicePage();
            else MicPage();
            body.Controls.Add(column);
            body.ResumeLayout();
            Stretch();
            refresh();
        }

        protected override void OnResize(EventArgs e) { base.OnResize(e); Stretch(); }

        private void Stretch()
        {
            if (column == null) return;
            int width = body.ClientSize.Width - body.Padding.Horizontal;
            foreach (Control c in column.Controls)
            {
                if (c.Width == width) continue;
                c.MinimumSize = new Size(width, 0);
                c.MaximumSize = new Size(width, 0);
            }
        }

        private static Label Say(string text, Color color, Font font = null, int top = 0, int bottom = 6)
        {
            return new Label { Text = text, ForeColor = color, Font = font ?? Look.Normal, AutoSize = true, Margin = new Padding(0, top, 0, bottom), UseMnemonic = false };
        }

        private void Heading(string title, string text)
        {
            if (Settings.TestCopy) column.Controls.Add(Say("COPIA DE PRUEBA: no pongas tus claves acá. Es para desarrollar, con servicios falsos.", Look.Red, Look.Head, 0, 6));
            column.Controls.Add(Say(title, Look.Ink, Look.Title, 0, 2));
            column.Controls.Add(Say(text, Look.Soft, null, 0, 16));
        }

        private static FlowLayoutPanel Row(params Control[] controls)
        {
            var row = new FlowLayoutPanel { AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Margin = new Padding(0, 0, 0, 4), WrapContents = true };
            row.Controls.AddRange(controls);
            return row;
        }

        private static LinkLabel Link(string text, string url)
        {
            var link = new LinkLabel { Text = text, AutoSize = true, LinkColor = Look.GreenHot, ActiveLinkColor = Look.Ink, Font = Look.Normal, Margin = new Padding(0, 8, 12, 4), LinkBehavior = LinkBehavior.HoverUnderline };
            link.LinkClicked += (s, e) => Process.Start(url);
            return link;
        }

        private TableLayoutPanel Fields()
        {
            var grid = new TableLayoutPanel { ColumnCount = 2, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Dock = DockStyle.Top, Margin = new Padding(0, 0, 0, 6) };
            grid.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, S(130)));
            grid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            return grid;
        }

        private static void Add(TableLayoutPanel grid, string name, Control control)
        {
            grid.Controls.Add(new Label { Text = name, AutoSize = true, ForeColor = Look.Soft, Margin = new Padding(0, 9, 8, 4), UseMnemonic = false });
            control.Margin = new Padding(0, 5, 0, 5);
            control.Anchor = AnchorStyles.Left | AnchorStyles.Right;
            grid.Controls.Add(control);
        }

        private TextBox Box(string setting, string hint = "")
        {
            var box = new TextBox { Text = Settings.Get(setting), BackColor = Look.Field, ForeColor = Look.Ink, BorderStyle = BorderStyle.FixedSingle, UseSystemPasswordChar = Settings.IsSecret(setting) };
            if (hint != "") box.HandleCreated += (s, e) => SendMessage(box.Handle, 0x1501, (IntPtr)1, hint);
            var wait = new System.Windows.Forms.Timer { Interval = 700 };
            wait.Tick += (s, e) => { wait.Stop(); Settings.Set(setting, box.Text); };
            box.TextChanged += (s, e) => { wait.Stop(); wait.Start(); };
            box.Leave += (s, e) => { wait.Stop(); Settings.Set(setting, box.Text); };
            box.Disposed += (s, e) => { if (wait.Enabled) Settings.Set(setting, box.Text); wait.Dispose(); };
            return box;
        }

        /// <summary>Una lista para elegir; con 'free' tambien se puede escribir.</summary>
        private ComboBox Pick(string setting, IList<KeyValuePair<string, string>> options, bool free)
        {
            var box = new DarkCombo { DropDownStyle = free ? ComboBoxStyle.DropDown : ComboBoxStyle.DropDownList, BackColor = Look.Field, ForeColor = Look.Ink, FlatStyle = FlatStyle.Flat };
            foreach (var o in options) box.Items.Add(o.Value);
            string now = Settings.Get(setting);
            int at = options.ToList().FindIndex(o => o.Key == now);
            if (at >= 0) box.SelectedIndex = at;
            else if (free) box.Text = now;
            else if (options.Count > 0) box.SelectedIndex = 0;
            Func<string> value = () =>
            {
                int i = box.SelectedIndex;
                if (i >= 0 && i < options.Count) return options[i].Key;
                return box.Text.Trim();
            };
            box.SelectedIndexChanged += (s, e) => Settings.Set(setting, value());
            if (free) box.Leave += (s, e) => Settings.Set(setting, value());
            // La rueda del mouse no tiene que cambiar el modelo al bajar por la pagina.
            box.MouseWheel += (s, e) => ((HandledMouseEventArgs)e).Handled = true;
            return box;
        }

        private static List<KeyValuePair<string, string>> Options(params string[] pairs)
        {
            var list = new List<KeyValuePair<string, string>>();
            for (int i = 0; i + 1 < pairs.Length; i += 2) list.Add(new KeyValuePair<string, string>(pairs[i], pairs[i + 1]));
            return list;
        }

        private static CheckBox Check(string text, string setting)
        {
            var box = new CheckBox { Text = text, AutoSize = true, Checked = Settings.On(setting), Margin = new Padding(0, 4, 0, 6), UseMnemonic = false };
            box.CheckedChanged += (s, e) => Settings.Set(setting, box.Checked ? "si" : "no");
            return box;
        }

        private void Tick()
        {
            if (waitingToPrepare && !Game.Running())
            {
                waitingToPrepare = false;
                GameOptions.Enable();
            }
            if (Visible && page == 0) refresh();
        }

        // ------------------------------------------------------------ inicio

        private void HomePage()
        {
            Heading(Tr.T("Rocco te escucha"), Tr.T("Esta app le da a Rocco su cerebro, su voz y sus oídos en Minecraft Bedrock. Dejala abierta mientras jugás."));

            var status = new Card(Tr.T("Cómo anda"));
            var lines = new Label[4];
            for (int i = 0; i < 4; i++) { lines[i] = Say("", Look.Ink, null, 0, 5); status.Controls.Add(lines[i]); }
            column.Controls.Add(status);

            var connect = new Card(Tr.T("Conectarse a Minecraft"));
            Label first = Say("", Look.Ink, null, 0, 2);
            connect.Controls.Add(first);
            var prepare = new FlatButton(Tr.T("Preparar Minecraft"), true);
            prepare.Click += (s, e) =>
            {
                if (!GameOptions.Enable()) waitingToPrepare = true;
                refresh();
            };
            connect.Controls.Add(Row(prepare));
            connect.Controls.Add(Say("2.  " + Tr.T("Entrá a tu mundo, abrí el chat (T) y escribí esto:"), Look.Ink, null, 8, 4));
            var command = new TextBox { Text = App.ConnectCommand, ReadOnly = true, Font = Look.Mono, BackColor = Look.Field, ForeColor = Look.GreenHot, BorderStyle = BorderStyle.FixedSingle, Width = S(300), TextAlign = HorizontalAlignment.Center, Margin = new Padding(0, 5, 10, 5) };
            var copy = new FlatButton(Tr.T("Copiar"), false);
            copy.Click += (s, e) => { try { Clipboard.SetText(App.ConnectCommand); copy.Text = Tr.T("Copiado"); } catch (ExternalException) { } };
            connect.Controls.Add(Row(command, copy));
            connect.Controls.Add(Say("3.  " + Tr.T("Minecraft te pregunta si confiás: elegí \"Confío en este servidor\". Es esta app, en tu propia PC."), Look.Ink, null, 8, 4));
            connect.Controls.Add(Say(Tr.T("Los pasos 2 y 3 son cada vez que entrás a un mundo: Minecraft no deja que sea automático."), Look.Soft, Look.Small, 4, 0));
            column.Controls.Add(connect);

            var more = new Card(Tr.T("Más"));
            var import = new FlatButton(Tr.T("Traer mis claves del mod de Java..."), false);
            Label imported = Say("", Look.Soft, Look.Small, 8, 0);
            import.Click += (s, e) => imported.Text = JavaKeys.Ask(this);
            more.Controls.Add(Row(import, imported));
            var grid = Fields();
            ComboBox language = Pick("idioma", Options("", Tr.T("El de Windows"), "es", "Español", "en", "English", "pt", "Português"), false);
            language.SelectedIndexChanged += (s, e) => MessageBox.Show(this, Tr.T("Cerrá y abrí la app para ver el idioma nuevo."), "Rocco");
            Add(grid, Tr.T("Idioma"), language);
            more.Controls.Add(grid);
            more.Controls.Add(Say(Tr.T("Tus claves se guardan cifradas en esta PC y solo se usan para hablar con cada servicio. Nunca pasan por el juego, ni por un servidor."), Look.Soft, Look.Small, 4, 0));
            column.Controls.Add(more);

            refresh = () =>
            {
                Set(lines[0], App.Connected, App.PortError != "" ? App.PortError : App.Connected ? Tr.T("Minecraft: conectado ({0})", App.Player)
                    : App.WrongWorld ? Tr.T("Minecraft: conectado, pero en ese mundo no está el complemento de Rocco") : Tr.T("Minecraft: sin conectar (seguí los pasos de abajo)"));
                List<Provider> brains = Brain.Candidates();
                Set(lines[1], brains.Count > 0, Tr.T("Cerebro") + ": " + (brains.Count > 0 ? string.Join(", ", brains.Select(b => b.Label)) : Tr.T("falta una clave (contesta con sus frases propias)")), Brain.LastError);
                Set(lines[2], Voice.Ready, Tr.T("Voz") + ": " + (Voice.Ready ? Voice.Fish ? "Fish Audio" : Settings.Get("vozpropia.modelo") : !Settings.On("voz.activa") ? Tr.T("apagada") : Tr.T("falta la clave o la voz")), Voice.LastError);
                Set(lines[3], Ears.Ready, Tr.T("Micrófono") + ": " + (Ears.Ready ? Tr.T("{0}, con la tecla {1}", Ears.Deepgram ? "Deepgram" : Settings.Get("micpropio.modelo"), App.KeyName) : !Settings.On("mic.activo") ? Tr.T("apagado") : Tr.T("falta la clave")), Ears.LastError);
                bool? ready = GameOptions.Enabled();
                prepare.Visible = ready == false;
                prepare.Enabled = !waitingToPrepare;
                first.Text = "1.  " + (ready == true ? Tr.T("Minecraft ya está preparado.") : ready == null ? Tr.T("No encontré Minecraft Bedrock en esta PC. En el juego: Ajustes > General > prendé los WebSockets.")
                    : waitingToPrepare ? Tr.T("Cerrá Minecraft y lo preparo solo...") : Tr.T("Una sola vez: hay que prender una opción de Minecraft (los WebSockets) para que se puedan hablar."));
                first.ForeColor = ready == true ? Look.Soft : Look.Ink;
            };
        }

        private static void Set(Label label, bool ok, string text, string error = "")
        {
            label.Text = (ok ? "●  " : "○  ") + text + (error != "" ? "\n     " + error : "");
            label.ForeColor = error != "" ? Look.Yellow : ok ? Look.GreenHot : Look.Soft;
        }

        // ------------------------------------------------------------ cerebro

        private void BrainPage()
        {
            Heading(Tr.T("Cerebro"), Tr.T("Con una sola clave alcanza, y hay gratis. Si ponés más de una, cuando una tarda o se queda sin cupo usa la otra."));
            column.Controls.Add(ProviderCard("gemini", Tr.T("Gratis y con mucho cupo. La recomendada para empezar."), "gemma-4-26b-a4b-it", "auto"));
            column.Controls.Add(ProviderCard("groq", Tr.T("Gratis y la más rápida."), "auto"));
            column.Controls.Add(ProviderCard("openrouter", Tr.T("Muchos modelos, varios gratis."), "openrouter/free", "auto"));

            var own = new Card(Tr.T("Otra IA (compatible con OpenAI)"));
            var grid = Fields();
            Add(grid, Tr.T("Dirección"), Box("propio.url", "https://api.openai.com/v1"));
            Add(grid, Tr.T("Clave"), Box("propio.clave"));
            Add(grid, Tr.T("Modelo"), ModelBox("propio", "auto"));
            own.Controls.Add(grid);
            own.Controls.Add(Check(Tr.T("Usar Ollama, una IA en tu propia PC"), "ollama.activa"));
            column.Controls.Add(own);

            var test = new Card(Tr.T("Probar"));
            var button = new FlatButton(Tr.T("Decirle hola"), true);
            Label result = Say("", Look.Soft, null, 6, 0);
            button.Click += async (s, e) =>
            {
                button.Enabled = false;
                result.ForeColor = Look.Soft;
                result.Text = Tr.T("Pensando...");
                DateTime from = DateTime.Now;
                ChatReply reply = await Task.Run(() => Brain.Ask(new ChatAsk { System = "You are Rocco, a cocky but lovable plant companion in Minecraft. Answer in the player's language, one short sentence.", Question = Tr.T("Hola Rocco, ¿estás ahí?") }));
                if (button.IsDisposed) return;
                button.Enabled = true;
                result.ForeColor = reply.Ok ? Look.GreenHot : Look.Yellow;
                result.Text = reply.Ok ? reply.Text + "\n(" + Brain.LastUsed + ", " + (DateTime.Now - from).TotalSeconds.ToString("0.0") + " s)" : reply.Error;
                body.ScrollControlIntoView(result);
            };
            test.Controls.Add(Row(button));
            test.Controls.Add(result);
            column.Controls.Add(test);
        }

        private ComboBox ModelBox(string id, params string[] known)
        {
            List<KeyValuePair<string, string>> options = known.Select(m => new KeyValuePair<string, string>(m, m)).ToList();
            ComboBox box = Pick(id + ".modelo", options, true);
            bool asked = false;
            // Al abrir la lista, los modelos que ofrece hoy esa cuenta.
            box.DropDown += async (s, e) =>
            {
                if (asked || !Provider.Of(id).Configured) return;
                asked = true;
                try
                {
                    List<string> models = await Task.Run(() => Brain.ChatModels(Provider.Of(id)));
                    if (box.IsDisposed) return;
                    foreach (string m in models.Where(m => options.All(o => o.Key != m)))
                    {
                        options.Add(new KeyValuePair<string, string>(m, m));
                        box.Items.Add(m);
                    }
                }
                catch (Exception) { asked = false; }
            };
            return box;
        }

        private Card ProviderCard(string id, string about, params string[] models)
        {
            Provider p = Provider.Of(id);
            var card = new Card(p.Label);
            card.Controls.Add(Say(about, Look.Soft, null, 0, 4));
            var grid = Fields();
            Add(grid, Tr.T("Clave"), Box(id + ".clave", Tr.T("pegá acá tu clave")));
            Add(grid, Tr.T("Modelo"), ModelBox(id, models));
            card.Controls.Add(grid);
            card.Controls.Add(Link(Tr.T("Conseguir una clave gratis"), p.Signup));
            return card;
        }

        // ------------------------------------------------------------ voz

        private void VoicePage()
        {
            Heading(Tr.T("Voz"), Tr.T("Rocco dice en voz alta todo lo que escribe. Se escucha más fuerte cuanto más cerca lo tenés, y del lado en que está."));
            bool fish = Voice.Fish;
            var main = new Card(null);
            main.Controls.Add(Check(Tr.T("Que hable en voz alta"), "voz.activa"));
            var grid = Fields();
            ComboBox who = Pick("voz.con", Options("fish", "Fish Audio", "propia", Tr.T("Otro servicio (compatible con OpenAI)")), false);
            who.SelectedIndexChanged += (s, e) => Later(() => Open(2));
            Add(grid, Tr.T("Con qué habla"), who);
            if (fish)
            {
                Add(grid, Tr.T("Clave"), Box("fish.clave", Tr.T("pegá acá tu clave")));
                Add(grid, Tr.T("ID de la voz"), Box("fish.voz", Tr.T("el código largo de la voz, en Fish Audio")));
                Add(grid, Tr.T("Modelo"), Pick("fish.modelo", Options(Voice.FreeModel, Voice.FreeModel + "  (" + Tr.T("gratis") + ")", "s2.1-pro", "s2.1-pro", "s2-pro", "s2-pro", "s1", "s1"), true));
            }
            else
            {
                Add(grid, Tr.T("Dirección"), Box("vozpropia.url"));
                Add(grid, Tr.T("Clave"), Box("vozpropia.clave"));
                Add(grid, Tr.T("Modelo"), Box("vozpropia.modelo"));
                Add(grid, Tr.T("Voz"), Box("vozpropia.voz"));
            }
            main.Controls.Add(grid);
            if (fish) main.Controls.Add(Row(Link(Tr.T("Conseguir la clave"), "https://fish.audio/app/api-keys/"), Link(Tr.T("Elegir una voz"), "https://fish.audio/discovery/")));
            column.Controls.Add(main);

            var sound = new Card(Tr.T("Sonido"));
            var tune = Fields();
            Add(tune, Tr.T("Volumen"), Slider("voz.volumen", 0, 200, 1, "{0:0} %"));
            Add(tune, Tr.T("Velocidad"), Slider("voz.velocidad", 5, 20, 10, "{0:0.0}x"));
            Add(tune, Tr.T("Parlantes"), Pick("voz.salida", DeviceList(Devices.Outputs()), false));
            sound.Controls.Add(tune);
            var test = new FlatButton(Tr.T("Probar la voz"), true);
            Label result = Say("", Look.Soft, null, 6, 0);
            Action<string> failed = error => Later(() => { if (!result.IsDisposed) { result.ForeColor = Look.Yellow; result.Text = error; } });
            Action<Voice.Line> started = line => Later(() => { if (!result.IsDisposed) { result.ForeColor = Look.GreenHot; result.Text = Tr.T("Hablando..."); } });
            Action<Voice.Line> ended = line => Later(() => { if (!result.IsDisposed) result.Text = ""; });
            Voice.Failed += failed;
            Voice.Started += started;
            Voice.Ended += ended;
            result.Disposed += (s, e) => { Voice.Failed -= failed; Voice.Started -= started; Voice.Ended -= ended; };
            test.Click += (s, e) =>
            {
                body.Focus();
                result.ForeColor = Look.Soft;
                if (!Voice.Ready) { result.Text = Settings.On("voz.activa") ? Tr.T("Falta la clave o la voz.") : Tr.T("La voz está apagada."); return; }
                result.Text = Tr.T("Preparando la voz...");
                if (!App.Connected) Voice.Place(1, 0);
                Voice.Retry();
                Voice.Say("prueba", "{proud} ¡Hola! Soy Rocco, un milagro de la naturaleza. {playful} ¿Se escucha bien?");
            };
            sound.Controls.Add(Row(test));
            sound.Controls.Add(result);
            column.Controls.Add(sound);
        }

        private static List<KeyValuePair<string, string>> DeviceList(List<string> names)
        {
            var options = Options("", Tr.T("El de Windows"));
            options.AddRange(names.Distinct().Select(n => new KeyValuePair<string, string>(n, n)));
            return options;
        }

        private Control Slider(string setting, int min, int max, double per, string format)
        {
            var row = new TableLayoutPanel { ColumnCount = 2, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink };
            row.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            row.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, S(60)));
            var bar = new TrackBar { Minimum = min, Maximum = max, TickStyle = TickStyle.None, Dock = DockStyle.Fill, Value = (int)Math.Max(min, Math.Min(max, Math.Round(Settings.Number(setting) * per))), AutoSize = false, Height = S(26) };
            var label = new Label { AutoSize = true, ForeColor = Look.Ink, Margin = new Padding(4, 5, 0, 0) };
            Action show = () => label.Text = string.Format(format, bar.Value / per);
            show();
            bar.ValueChanged += (s, e) => { show(); Settings.Set(setting, (bar.Value / per).ToString(System.Globalization.CultureInfo.InvariantCulture)); };
            row.Controls.Add(bar);
            row.Controls.Add(label);
            return row;
        }

        // ------------------------------------------------------------ microfono

        private void MicPage()
        {
            Heading(Tr.T("Micrófono"), Tr.T("Adentro de Minecraft, mantené apretada la tecla, hablá y soltala. Rocco te contesta."));
            bool deepgram = Ears.Deepgram;
            var main = new Card(null);
            main.Controls.Add(Check(Tr.T("Que me escuche"), "mic.activo"));
            var grid = Fields();
            ComboBox who = Pick("mic.con", Options("deepgram", "Deepgram", "propio", Tr.T("Otro servicio (compatible con OpenAI)")), false);
            who.SelectedIndexChanged += (s, e) => Later(() => Open(3));
            Add(grid, Tr.T("Con qué te entiende"), who);
            if (deepgram) Add(grid, Tr.T("Clave"), Box("deepgram.clave", Tr.T("pegá acá tu clave")));
            else
            {
                Add(grid, Tr.T("Dirección"), Box("micpropio.url"));
                Add(grid, Tr.T("Clave"), Box("micpropio.clave", Tr.T("sirve la misma de Groq")));
                Add(grid, Tr.T("Modelo"), Box("micpropio.modelo"));
            }
            Add(grid, Tr.T("Idioma"), Pick("mic.idioma", Options("es", "Español", "en", "English", "pt", "Português", "multi", Tr.T("Varios mezclados")), true));
            main.Controls.Add(grid);
            if (deepgram) main.Controls.Add(Link(Tr.T("Conseguir la clave (trae crédito gratis)"), "https://console.deepgram.com/signup"));
            column.Controls.Add(main);

            var use = new Card(Tr.T("Cómo se usa"));
            var how = Fields();
            var key = new FlatButton(App.KeyName, false) { AutoSize = false, Height = S(30) };
            KeyEventHandler grab = null;
            grab = (s, e) =>
            {
                e.Handled = e.SuppressKeyPress = true;
                key.KeyDown -= grab;
                if (e.KeyCode != Keys.Escape) Settings.Set("mic.tecla", ((int)e.KeyCode).ToString());
                key.Text = App.KeyName;
            };
            key.Click += (s, e) => { key.KeyDown -= grab; key.KeyDown += grab; key.Text = Tr.T("Apretá una tecla..."); key.Focus(); };
            key.PreviewKeyDown += (s, e) => e.IsInputKey = true;
            Add(how, Tr.T("Tecla"), key);
            Add(how, Tr.T("Modo"), Pick("mic.modo", Options("mantener", Tr.T("Mantener apretada para hablar"), "manoslibres", Tr.T("Manos libres: la tecla prende y apaga")), false));
            Add(how, Tr.T("Equipo"), Pick("mic.equipo", DeviceList(Devices.Inputs()), false));
            Add(how, Tr.T("Sensibilidad"), Slider("mic.ganancia", 5, 40, 10, "{0:0.0}x"));
            use.Controls.Add(how);
            var test = new FlatButton(Tr.T("Probar: grabar 4 segundos"), true);
            Label result = Say("", Look.Soft, null, 6, 0);
            test.Click += async (s, e) =>
            {
                test.Enabled = false;
                body.Focus();
                result.ForeColor = Look.Soft;
                Action<string> show = text => Later(() => { if (!result.IsDisposed) result.Text = text; });
                string heard = null, error = null;
                await Task.Run(async () =>
                {
                    try
                    {
                        var audio = new MemoryStream();
                        using (var mic = new Microphone())
                            for (int i = 0; i < 4000 / Microphone.BlockMs; i++)
                            {
                                byte[] frame = mic.Read();
                                if (frame == null) break;
                                audio.Write(frame, 0, frame.Length);
                                int bars = (int)Math.Min(24, Microphone.Level(frame) / 180);
                                show(Tr.T("Hablá ahora...") + "  " + new string('▮', bars));
                            }
                        show(Tr.T("Pasando a texto..."));
                        if (!Ears.Ready) error = Tr.T("El micrófono graba bien, pero falta la clave para entenderte.");
                        else heard = await Ears.ToText(Wav.Write(audio.ToArray(), Microphone.Rate)).ConfigureAwait(false);
                    }
                    catch (Exception x) { error = x is InvalidOperationException || x is Ears.ServiceException ? x.Message : Web.Why(x, Ears.Deepgram ? "Deepgram" : Tr.T("tu servicio de micrófono")); }
                });
                if (test.IsDisposed) return;
                test.Enabled = true;
                result.ForeColor = error == null ? Look.GreenHot : Look.Yellow;
                result.Text = error ?? (heard.Trim() == "" ? Tr.T("No escuché nada. Fijate qué micrófono está elegido.") : Tr.T("Te escuché: \"{0}\"", heard.Trim()));
            };
            use.Controls.Add(Row(test));
            use.Controls.Add(result);
            column.Controls.Add(use);
        }
    }

    /// <summary>Trae las claves del mod de Java (rocco-common.toml), si el jugador lo pide.</summary>
    internal static class JavaKeys
    {
        private static readonly Dictionary<string, string> Map = new Dictionary<string, string>
        {
            { "ai.geminiApiKey", "gemini.clave" }, { "ai.geminiModel", "gemini.modelo" }, { "providers.groqApiKey", "groq.clave" }, { "providers.groqModel", "groq.modelo" },
            { "providers.openrouterApiKey", "openrouter.clave" }, { "providers.openrouterModel", "openrouter.modelo" }, { "providers.customUrl", "propio.url" },
            { "providers.customApiKey", "propio.clave" }, { "providers.customModel", "propio.modelo" }, { "voice.fishApiKey", "fish.clave" }, { "voice.voiceId", "fish.voz" },
            { "voice.fishModel", "fish.modelo" }, { "voice.customApiKey", "vozpropia.clave" }, { "voice.customUrl", "vozpropia.url" }, { "voice.customModel", "vozpropia.modelo" },
            { "voice.customVoice", "vozpropia.voz" }, { "stt.deepgramApiKey", "deepgram.clave" }, { "stt.deepgramModel", "deepgram.modelo" }, { "stt.language", "mic.idioma" },
            { "stt.customApiKey", "micpropio.clave" }, { "stt.customUrl", "micpropio.url" }, { "stt.customModel", "micpropio.modelo" },
        };

        public static string Ask(IWin32Window owner)
        {
            string usual = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), ".minecraft", "config");
            using (var dialog = new OpenFileDialog { Title = Tr.T("Elegí el archivo rocco-common.toml (en la carpeta config de Minecraft Java)"), Filter = "rocco-common.toml|rocco-common.toml|*.toml|*.toml", InitialDirectory = Directory.Exists(usual) ? usual : "" })
            {
                if (dialog.ShowDialog(owner) != DialogResult.OK) return "";
                int n = Read(File.ReadAllText(dialog.FileName, Encoding.UTF8));
                return n == 0 ? Tr.T("Ese archivo no tiene claves de Rocco.") : Tr.T("Listo: traje {0} ajustes.", n);
            }
        }

        public static int Read(string toml)
        {
            string section = "";
            int n = 0;
            foreach (string raw in toml.Split('\n'))
            {
                string line = raw.Trim();
                Match head = Regex.Match(line, @"^\[([\w.]+)\]$");
                if (head.Success) { section = head.Groups[1].Value; continue; }
                Match pair = Regex.Match(line, "^(\\w+)\\s*=\\s*\"((?:[^\"\\\\]|\\\\.)*)\"$");
                string name;
                if (!pair.Success || pair.Groups[2].Value == "" || !Map.TryGetValue(section + "." + pair.Groups[1].Value, out name)) continue;
                Settings.Set(name, Regex.Unescape(pair.Groups[2].Value));
                n++;
            }
            return n;
        }
    }

    internal static class Program
    {
        [DllImport("user32.dll")] private static extern bool SetProcessDPIAware();

        [STAThread]
        private static void Main(string[] arguments)
        {
            bool first;
            using (new Mutex(true, "RoccoVozEIA" + (Environment.GetEnvironmentVariable("ROCCO_APP_DATOS") ?? "").GetHashCode(), out first))
            {
                SetProcessDPIAware();
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Settings.Load();
                Tr.Load();
                if (!first)
                {
                    MessageBox.Show(Tr.T("La app ya está abierta: fijate al lado del reloj."), "Rocco");
                    return;
                }
                Application.ThreadException += (s, e) => Log.Info("Ventana: " + e.Exception);
                AppDomain.CurrentDomain.UnhandledException += (s, e) => Log.Info("Se rompio: " + e.ExceptionObject);
                App.Start();
                Application.Run(new MainWindow());
            }
        }
    }
}
