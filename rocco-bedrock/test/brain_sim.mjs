// La app de voz e IA, imitada: se conecta por el comando rocco:puente como la de verdad y contesta lo que le digamos.
// Prueba el puente, el pedido a la IA, las ordenes, la memoria, la voz y devolver el mate.
export default async function brain({ p, rocco, overworld, run, inv, check, log, world, ItemStack, lastRocco, commands, touch }) {
  const { encode, decode } = await import("./bridge.js");
  const { rt } = await import("./rocco.js");
  const { stopAll } = await import("./activities.js");
  const got = [];
  let seq = 0;
  let session = "s1";
  let buffer = "";
  let toSend = "";
  let lastHead = "";
  const poll = () => {
    for (let i = 0; i < 50; i++) {
      const chunk = toSend.slice(0, 1800);
      toSend = toSend.slice(1800);
      const res = commands["rocco:puente"]({ sourceEntity: p }, session, ++seq, chunk || "-");
      const [tag, vol, side, more, ...rest] = res.message.split(";");
      if (tag !== "R1") throw new Error("puente: " + res.message);
      if (/[^A-Za-z0-9~+\-_.,:|;]/.test(res.message)) throw new Error("el puente mando algo raro: " + res.message.match(/[^A-Za-z0-9~+\-_.,:|;]/));
      lastHead = vol + ";" + side;
      buffer += rest.join(";");
      const parts = buffer.split("|");
      buffer = parts.pop();
      for (const m of parts) got.push(JSON.parse(decode(m)));
      if (more === "0" && !toSend) return;
    }
  };
  const send = (m) => { toSend += encode(JSON.stringify(m)) + "|"; poll(); };
  const chat = async (text) => { send({ t: "oido", texto: text, por: "chat" }); await run(3); poll(); };
  const takeAll = (t) => { poll(); const out = got.filter((m) => m.t === t); got.length = 0; return out; };
  const reply = async (id, texto) => { send({ t: "respuesta", id, ok: true, texto }); await run(3); poll(); };

  stopAll(rocco);
  p.location = { x: rocco.location.x + 2, y: rocco.location.y, z: rocco.location.z };
  await run(60);
  check("puente: ida y vuelta con tildes y emojis", decode(encode("ñandú ¿qué? 🧉 100% ~+|;\"\\")) === "ñandú ¿qué? 🧉 100% ~+|;\"\\");
  poll();
  await run(2);
  check("la app recibe el saludo", takeAll("hola")[0]?.jugador === p.name);
  // Sin claves en la app: contesta con sus frases.
  send({ t: "estado", ia: false, voz: false, mic: false, emociones: false, tecla: "V", detalle: {} });
  await run(3);
  await chat("hola rocco, todo bien?");
  check("sin IA contesta con sus frases", lastRocco().length > 10 && !takeAll("pensar").length);

  send({ t: "estado", ia: true, voz: true, mic: true, emociones: true, tecla: "V", detalle: {}, nuevo: true });
  await run(3);
  await chat("che rocco, que opinas de los aldeanos?");
  poll();
  const blocks = got.filter((m) => m.t === "bloque");
  let [ask] = takeAll("pensar");
  check("le pregunta a la IA", !!ask && ask.pregunta.includes("aldeanos") && ask.apuro === true);
  check("manda su personalidad una vez", blocks.length === 2 && blocks.some((b) => b.k === ask.sistema && b.d.includes("{{right_now}}")));
  check("le cuenta lo que pasa", /Player health: /.test(ask.con.right_now) && /REMINDER/.test(ask.con.right_now) && /Your inventory/.test(ask.con.right_now));
  check("piensa", rt(rocco).thinkUntil > 0);
  await reply(ask.id, "@smug [sarcastic] Narigones. [laughing] Pero pagan bien.\n#recordar: opina de los aldeanos");
  check("contesta lo de la IA, sin etiquetas", lastRocco().endsWith("Narigones. Pero pagan bien."));
  check("la voz lleva las emociones", takeAll("decir").some((m) => m.texto === "{sarcastic} Narigones. {laughing} Pero pagan bien."));
  check("recuerda lo que dijo la IA", String(world.getDynamicProperty("rocco:notes:" + p.id)).includes("opina de los aldeanos"));

  send({ t: "voz", on: true });
  await run(3);
  check("mueve la boca con el audio", rocco.getProperty("rocco:talk") === true);
  send({ t: "voz", on: false });
  await run(3);
  check("y la cierra al terminar", rocco.getProperty("rocco:talk") === false);

  await chat("y que mas me podes contar de vos?");
  [ask] = takeAll("pensar");
  check("la segunda vez no repite la personalidad", !!ask && ask.charla.length >= 2 && ask.con.right_now.includes("opina de los aldeanos"));
  await reply(ask.id, "@happy Mira como bailo.\n#accion: bailar");
  await run(2);
  check("la orden de la IA se cumple", rt(rocco).task === "dance" && lastRocco().includes("Mira como bailo."));

  // Una orden clara no gasta IA y corta el baile.
  got.length = 0;
  await chat("rocco sentate");
  check("una orden clara la hace solo", rt(rocco).pose === "sit" && !takeAll("pensar").length);
  await chat("seguime");
  check("y la siguiente tambien", rt(rocco).pose === "stand");

  // La orden falla al arrancar: la IA lo cuenta en una sola respuesta.
  await chat("y como se hace esa cosa rara que vi ayer?");
  [ask] = takeAll("pensar");
  const before = log.messages.length;
  await reply(ask.id, "Dale, ya te lo traigo.\n#accion: receta minecraft:zzz");
  const [second] = takeAll("pensar");
  check("si algo falla, lo cuenta en una sola respuesta", !!second && second.pregunta.includes("RESULT OF WHAT YOU JUST STARTED") && !log.messages.slice(before).some((m) => m.includes("ya te lo traigo")));
  await reply(second.id, "@think No conozco eso.");
  check("y la dice", lastRocco().includes("No conozco eso."));

  // La IA falla: frase propia y un solo aviso.
  for (let i = 0; i < 2; i++) {
    await chat("contame algo del universo amigo " + i);
    [ask] = takeAll("pensar");
    send({ t: "respuesta", id: ask.id, ok: false, tipo: "Auth", error: "La clave de Gemini no es válida." });
    await run(3);
  }
  check("si la IA falla avisa una sola vez", log.messages.filter((m) => m.includes("rocco.problem.ia")).length === 1);
  check("y contesta igual", lastRocco().length > 10);

  // De donde se oye: al lado fuerte, lejos bajito, a la derecha del lado derecho.
  got.length = 0;
  await chat("rocco veni");
  const at = { ...rocco.location };
  p.location = { x: at.x + 1, y: at.y, z: at.z };
  poll();
  const close = lastHead.split(";").map(Number);
  p.location = { x: at.x + 20, y: at.y, z: at.z };
  poll();
  const far = lastHead.split(";").map(Number);
  check("se oye segun donde esta (" + close + " / " + far + ")", close[0] === 100 && far[0] < 50 && far[0] > 0 && far[1] > 40);
  p.location = { x: at.x + 2, y: at.y, z: at.z };

  // ---------- con la tapa abierta igual obedece
  const { openLid } = await import("./lid.js");
  stopAll(rocco);
  await run(40);
  for (const e of overworld.getEntities({ families: ["monster"] })) e.remove();
  openLid(rocco, p);
  await chat("cebame un mate");
  check("con la tapa abierta igual te ceba", rt(rocco).task === "share" && !rt(rocco).lid);
  stopAll(rocco);
  await run(40);

  // ---------- un mate huerfano se puede devolver
  const { lentMate, setHeldItem, heldItem } = await import("./items.js");
  setHeldItem(p, lentMate());
  const opened = touch(rocco);
  await run(3);
  check("el mate que quedo suelto se lo devolves (no abre el cofre)", !opened && !heldItem(p));
  stopAll(rocco);
  await run(60);

  // ---------- creepers
  const { noteOwnerFight } = await import("./fight.js");
  const creeper = overworld.spawnEntity("minecraft:creeper", { x: rocco.location.x + 4, y: rocco.location.y, z: rocco.location.z });
  creeper.components["minecraft:health"] = { currentValue: 20, effectiveMax: 20, setCurrentValue(v) { this.currentValue = v; } };
  noteOwnerFight(rocco, creeper, false);
  await run(200);
  check("le pegas a un creeper y va a ayudarte", creeper.components["minecraft:health"].currentValue < 20);
  creeper.remove();
  await run(120);

  // Se desconecta: vuelve a sus frases.
  await run(200);
  got.length = 0;
  const { aiReady } = await import("./brain.js");
  check("sin la app, sin IA", !aiReady(p));

  // ---------- el paquete Rocco IA (servidores): el mismo cerebro, por otra puerta
  const requests = [];
  globalThis.fakeHttp = async (r) => {
    requests.push(r);
    if (r.uri.endsWith("/models")) return { status: 200, body: JSON.stringify({ data: [{ id: "whisper-1" }, { id: "llama-3.3-70b-versatile" }] }) };
    return { status: 200, body: JSON.stringify({ choices: [{ message: { content: "@happy [warm] Desde el server tambien charlo." } }] }) };
  };
  await import("./ia.js");
  await run(3);
  check("el paquete del servidor avisa que esta", aiReady(p));
  world.beforeEvents.chatSend.fire({ sender: p, message: "rocco, que se siente vivir en un server?" });
  for (let i = 0; i < 20; i++) await run(1);
  const sent = JSON.parse(requests.at(-1).body);
  check("le llega el pedido entero", sent.messages[0].content.length > 20000 && !sent.messages[0].content.includes("{{") && sent.messages.at(-1).content.includes("vivir en un server"));
  check("y Rocco contesta", lastRocco().includes("Desde el server tambien charlo.") && !lastRocco().includes("[warm]"));

  // Cortada por el tope de tokens: pide de nuevo con mas; si se corta siempre, solo las frases enteras.
  const full = "@happy Primera frase entera. Segunda frase que se corta en la mitad.";
  let cutAlways = false;
  globalThis.fakeHttp = async (r) => {
    requests.push(r);
    if (r.uri.endsWith("/models")) return { status: 200, body: JSON.stringify({ data: [{ id: "llama-3.3-70b-versatile" }] }) };
    const cut = cutAlways || JSON.parse(r.body).max_tokens < 1000;
    return { status: 200, body: JSON.stringify({ choices: [{ message: { content: cut ? full.slice(0, 50) : full }, finish_reason: cut ? "length" : "stop" }] }) };
  };
  await run(20 * 10);
  let asked = requests.length;
  world.beforeEvents.chatSend.fire({ sender: p, message: "rocco, contame algo largo" });
  for (let i = 0; i < 20; i++) await run(1);
  check("cortada: reintenta con mas tokens", requests.length - asked === 2 && JSON.parse(requests.at(-1).body).max_tokens === 1600);
  check("y dice la respuesta entera", lastRocco().endsWith("Segunda frase que se corta en la mitad."));
  cutAlways = true;
  await run(20 * 10);
  world.beforeEvents.chatSend.fire({ sender: p, message: "rocco, y algo mas?" });
  for (let i = 0; i < 20; i++) await run(1);
  check("cortada siempre: solo las frases enteras", lastRocco().endsWith("Primera frase entera."));
  await run(20 * 95);
  inv(p).setItem(0, new ItemStack("minecraft:stick", 1));
}
