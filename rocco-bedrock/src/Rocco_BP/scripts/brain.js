// El cerebro de Rocco con IA (RoccoBrain de Java): arma el pedido (personalidad, lo que esta pasando, lo que
// recuerda y la charla), entiende la respuesta (cara, emociones de la voz, la #accion y lo que hay que recordar)
// y la cumple. Quien habla con internet es otro: la app de voz e IA (bridge.js) o, en un servidor, el paquete
// Rocco IA. Las claves viven ahi y nunca pasan por el juego.
import { system, world } from "@minecraft/server";
import { PROMPTS, IMPRESSIONS, ABOUT_SELF, SPONT_NOTE, SPONT_IDEAS } from "./gen/brain.js";
import { cutAnim, data, displayName, rt, say, setFace } from "./rocco.js";
import { normalize, now, randInt, readJson, safe, dist2 } from "./util.js";
import { linked, onBridge, sendTo } from "./bridge.js";
import { activityOf, inDanger, rightNow } from "./context.js";
import { addTrust, bond } from "./mood.js";
import { reply as offlineReply } from "./offline.js";

const GIVE_UP = 20 * 45;
const HISTORY = 12; // vueltas de charla que recuerda
const FULL = 2; // de esas, cuantas van enteras
const MAX_REPLY = 300;
const DEED_TICKS = 1200 * 15;

// ---------------------------------------------------------------- quien le presta el cerebro y la voz

const apps = new Map(); // jugador -> lo ultimo que dijo su app
let pack = { until: 0, error: "" };
const waiting = new Map(); // pedido -> que hacer con la respuesta
let nextAsk = 1;

export const appOf = (player) => (player && linked(player) ? apps.get(player.id) ?? {} : undefined);
const packHere = () => now() < pack.until;
export const aiReady = (player) => !!appOf(player)?.ia || packHere();
export const voiceReady = (player) => !!appOf(player)?.voz;
export const packStatus = () => (packHere() ? pack.error : null);

/** Manda el pedido por la app de ese jugador o por el paquete del servidor. */
function dispatch(player, message) {
  const app = appOf(player);
  if (app?.ia) {
    app.known ??= new Set();
    const { blocks, ...rest } = message;
    // Lo fijo (la personalidad) viaja una sola vez.
    for (const [key, text] of Object.entries(blocks)) {
      if (app.known.has(key)) continue;
      sendTo(player, { t: "bloque", k: key, d: text });
      app.known.add(key);
    }
    return sendTo(player, rest);
  }
  if (!packHere()) return false;
  // Los eventos entre paquetes llevan hasta 2048 letras: va en pedazos.
  const text = JSON.stringify(message);
  const parts = Math.ceil(text.length / 900);
  for (let i = 0; i < parts; i++) {
    system.sendScriptEvent("rocco:ia_pedido", JSON.stringify({ id: message.id, i, n: parts, d: text.slice(i * 900, (i + 1) * 900) }));
  }
  return true;
}

function answered(message) {
  const done = waiting.get(message.id);
  if (!done) return;
  waiting.delete(message.id);
  done(message);
}

/** Lo que llega del paquete Rocco IA (eventos de script). */
export function onPack(id, message) {
  if (id === "rocco:ia_hola") pack = { until: now() + 20 * 90, error: message.startsWith("error:") ? message.slice(6) : "" };
  else if (id === "rocco:ia_respuesta") safe("IA", () => answered(JSON.parse(message)));
}

// ---------------------------------------------------------------- la cabeza de cada Rocco

const FRUSTRATED = /\b(odio|me rindo|no puedo|no me sale|no sale|mierda|carajo|basta|me harte|harto|que bronca|otra vez no|no otra vez|ya fue|me mori otra vez|ugh)\b/;
const HAPPY = /\b(jaja\w*|jsjs\w*|xd+|genial|increible|al fin|por fin|lo logre|lo logramos|vamos|que bueno|me encanta|diamantes?|siii+)\b/;
const SAD = /\b(triste|mal dia|me siento mal|deprimido|llore|llorando)\b/;
const BORED = /\b(aburrido|me aburro|que hago|no se que hacer)\b/;
const WANTS_DETAIL = /\b(explica|explicame|explicar|como se|como hago|como hacer|por que|porque|para que|contame|cuentame|que es|que son|receta|diferencia|how|why|explain|tell me|what is|como funciona|como anda)\b/;
const IMPRESSION = /\b(habla(me)? como|hablame como|imita(me)?|imitas|imitacion|imitar|hace de|has de|voz de|como si fueras|haceme a|hazme a|talk like|impression)\b/;
const SELF = new RegExp("\\b(mochila|backpack|muer|mori|murio|morir|morr|die|died|dead|death|tumba|grave|tumulo|enterr|reviv|resuc|vida|corazon|heart|health|cura|heal|herid"
  + "|armadura|armor|espada|sword|arma\\b|weapon|escudo|shield|equip|gear|ataca|attack|lobo|wolf|caballo|cavalo|horse|monta|ride|semilla|seed|semente|flor\\b|flower"
  + "|ender|pocion|potion|pocao|manzana|apple|capacidad|espacio|slot)");
const FACES = ["happy", "bored", "serious", "scared", "sad", "angry", "smug", "psycho", "dizzy", "mewing", "cheer", "wow"];
const EMOTIONS = new Set(["deadpan", "sarcastic", "calm", "relaxed", "whispering", "sighing", "laughing", "evil laugh", "teasing", "playful", "proud", "scared", "worried",
  "low voice", "shouting", "excited", "warm", "offended", "angry", "sad", "suspicious", "serious", "confused", "happy", "surprised", "nervous"]);

const minds = new Map();

function mindOf(rocco) {
  let m = minds.get(rocco.id);
  if (!m) {
    m = { history: [], deeds: [], replies: [], ideas: [], waiting: null, pending: null, stale: false, mood: undefined, last: { dark: -1e9, act: -1e9, jealous: -1e9 } };
    minds.set(rocco.id, m);
  }
  return m;
}

/** Algo que paso o que dijo: asi la IA no contradice lo que acaba de hacer. */
export function noteDeed(rocco, text) {
  const m = mindOf(rocco);
  const clean = String(text).replace(/\s+/g, " ").trim().slice(0, 220);
  if (!clean || m.deeds[m.deeds.length - 1]?.text === clean) return;
  m.deeds.push({ at: now(), text: clean });
  while (m.deeds.length > 14) m.deeds.shift();
}

function recentDeeds(m) {
  return m.deeds.filter((d) => now() - d.at < DEED_TICKS).map((d) => {
    const age = now() - d.at;
    return "[" + (age < 1200 ? Math.max(1, Math.floor(age / 20)) + " s ago" : Math.floor(age / 1200) + " min ago") + "] " + d.text;
  }).join("; ");
}

export function remember(rocco, playerText, roccoText, chat = roccoText) {
  const m = mindOf(rocco);
  m.history.push(["j", playerText], ["r", roccoText]);
  while (m.history.length > HISTORY * 2) m.history.shift();
  const words = normalize(chat).split(/[^a-z0-9]+/).filter(Boolean);
  if (words.length >= 2) m.replies.push(words);
  while (m.replies.length > 20) m.replies.shift();
}

/** Los grupos de tres palabras y los arranques que anda repitiendo (PhraseTracker de Java). */
function overused(m) {
  const grams = new Map();
  const starts = new Map();
  const add = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  for (const w of m.replies) {
    const seen = new Set();
    for (let i = 0; i + 2 < w.length; i++) {
      const g = w[i] + " " + w[i + 1] + " " + w[i + 2];
      if (g.length >= 11 && !seen.has(g)) add(grams, g);
      seen.add(g);
    }
    add(starts, w[0] + " " + w[1]);
  }
  const top = (map, min, n) => [...map].filter(([, c]) => c >= min).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k]) => '"' + k + '"');
  return [...top(grams, 2, 6), ...top(starts, 3, 2).map((s) => "starting with " + s)].join(", ");
}

// ---------------------------------------------------------------- lo que recuerda del jugador (RoccoMemory)

const WORLD_NOTES = "rocco:notes:";
const PERSON_NOTES = "rocco:person:";

const notesOf = (player, person) => readJson(world, (person ? PERSON_NOTES : WORLD_NOTES) + player.id, []);

function saveNotes(player, person, notes) {
  while (notes.length > (person ? 40 : 60)) notes.shift();
  safe("memoria", () => world.setDynamicProperty((person ? PERSON_NOTES : WORLD_NOTES) + player.id, JSON.stringify(notes)));
  // Lo tuyo como persona vale en todos los mundos: tambien lo guarda la app.
  if (person) sendTo(player, { t: "persona", notas: notes });
}

function addNote(player, text, person) {
  const clean = text.replace(/\s+/g, " ").trim().slice(0, 180);
  if (!clean) return;
  const notes = notesOf(player, person).filter((n) => normalize(n.x) !== normalize(clean));
  notes.push({ x: clean, t: person ? Date.now() : world.getAbsoluteTime() });
  saveNotes(player, person, notes);
}

function forgetNotes(player, text) {
  const words = normalize(text).split(/[^a-z0-9]+/).filter((w) => w.length >= 3);
  if (!words.length) return;
  for (const person of [false, true]) {
    const notes = notesOf(player, person);
    const left = notes.filter((n) => !words.every((w) => normalize(n.x).includes(w)));
    if (left.length !== notes.length) saveNotes(player, person, left);
  }
}

function ago(minutes, play) {
  if (minutes <= 1) return "just now";
  if (minutes < 60) return Math.floor(minutes) + (play ? " minutes of play ago" : " minutes ago");
  if (play) return Math.max(1, Math.floor(minutes / 20)) + " in-game days ago";
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? hours + " hours ago" : Math.floor(hours / 24) + " days ago";
}

function memories(player) {
  const parts = [];
  const person = notesOf(player, true).slice(-12).map((n) => n.x + " (" + ago((Date.now() - n.t) / 60000, false) + ")");
  const here = notesOf(player, false).slice(-18).map((n) => n.x + " (" + ago((world.getAbsoluteTime() - n.t) / 1200, true) + ")");
  if (person.length) parts.push("about them as a person: " + person.join("; "));
  if (here.length) parts.push("in this world: " + here.join("; "));
  return parts.join(" | ");
}

const MEMORY_LINE = /[*`]*#(recordar_siempre|recordar|olvidar)\s*:\s*([^\n#]+?)\s*[*`]*\s*(?=#|\n|$)/gi;

function applyMemory(player, answer) {
  return answer.replace(MEMORY_LINE, (_, kind, text) => {
    if (kind.toLowerCase() === "olvidar") forgetNotes(player, text);
    else addNote(player, text, kind.toLowerCase() === "recordar_siempre");
    return "";
  }).trim();
}

// ---------------------------------------------------------------- el pedido

const ATTITUDE = {
  chill: ["warm and friendly: light, gentle teasing only", "warm and friendly: light, gentle teasing only",
    "warm and playful: you tease them like a close friend, always kindly", "warm and playful: you tease them like a close friend, always kindly"],
  sin_filtro: ["careful: you just met, light teasing only and no insults yet", "growing bolder: tease them now and then, mild jabs",
    "bold: friendly insults and roasts are fine when earned", "fully bold: you roast them like a lifelong friend"],
};
const STAGES = ["stranger", "acquaintance", "friend", "best_friend"];

/** Los momentos raros los decide un dado, no la IA (Moments de Java). */
function permissions(m, mode, stage, danger) {
  const friend = stage >= 2;
  const spiky = mode === "sin_filtro";
  const t = now();
  return {
    dark: spiky && friend && t - m.last.dark > 20 * 1200 && Math.random() < 0.12,
    act: friend && !danger && t - m.last.act > 25 * 1200 && Math.random() < 0.1,
    jealous: spiky && friend && t - m.last.jealous > 15 * 1200 && Math.random() < 0.25,
  };
}

function lengthHint(question, spontaneous) {
  if (spontaneous) return "- Reply length now: one or two short sentences.\n";
  const text = normalize(question);
  if (!text || WANTS_DETAIL.test(text)) return "";
  const words = text.split(" ").length;
  if (words <= 6) {
    return "- Reply length now: the player wrote only " + words + (words === 1 ? " word" : " words")
      + ". Answer like a friend would: one short sentence (two at most, under 25 words). No speeches, no lists of complaints.\n";
  }
  return words <= 15 ? "- Reply length now: a short message. One or two sentences.\n" : "";
}

function playerMood(m, player, danger) {
  const h = player.getComponent("minecraft:health");
  if (h && h.currentValue <= h.effectiveMax * 0.3) return "in danger, very low health";
  if (m.mood && now() - m.mood.at < 6000) return m.mood.text;
  return danger ? "in a tense moment, hostile mobs close" : undefined;
}

const REMINDER = "\nREMINDER: if the player asks you to do something (move, stay, sit, get up, work...), the LAST line of your reply must be "
  + '"#accion: <verb> <argument>". Without that line you don\'t really do it.\n';

function prepare(rocco, player, question, spontaneous) {
  const m = mindOf(rocco);
  const mode = data(rocco, "mode", "chill") === "sin_filtro" ? "sin_filtro" : "chill";
  const stage = Math.max(0, STAGES.indexOf(bond(rocco).stage));
  const danger = inDanger(player);
  const may = permissions(m, mode, stage, danger);
  const asked = !spontaneous && IMPRESSION.test(normalize(question));
  const acts = asked || m.impression || may.act ? "full" : "compact";
  const lines = [
    rightNow(rocco, player, recentDeeds(m)),
    "- The player's name: " + player.name,
    "- Your name: " + displayName(rocco),
    "- Mode: " + (mode === "chill" ? "Chill" : "Sin filtro"),
    "- Relationship stage: " + STAGES[stage].replace("_", " "),
    "- Attitude level: " + ATTITUDE[mode][stage],
    "- What you remember about this player: " + (memories(player) || "nothing yet"),
  ];
  const mood = playerMood(m, player, danger);
  if (mood) lines.push("- The player's mood: " + mood);
  if (mode === "sin_filtro") lines.push("- Dark side: " + (may.dark ? "allowed now" : "not now"), "- Jealousy: " + (may.jealous ? "allowed now" : "not now"));
  lines.push("- Spontaneous impression: " + (may.act ? "allowed now" : "not now"));
  if (m.impression) lines.push("- You are doing an impression of " + m.impression + " (reply " + (m.impressionCount + 1) + " of about 5; keep the @voz tag until it ends)");
  const others = world.getPlayers().filter((p) => p.id !== player.id && p.dimension.id === rocco.dimension.id && dist2(p.location, rocco.location) < 24 * 24);
  if (others.length) lines.push("- Who is around: other players: " + others.map((p) => p.name).join(", "));
  const worn = overused(m);
  if (worn) lines.push("- Phrases you've been overusing lately (avoid them and their structure for now): " + worn);
  if (m.lastMode && m.lastMode !== mode) lines.push("- One-time note: your mode just changed. You may react to it in character in one short line, without naming modes or settings.");
  m.lastMode = mode;
  const right = lines.join("\n") + "\n" + REMINDER + (!spontaneous && SELF.test(normalize(question)) ? ABOUT_SELF + "\n" : "") + lengthHint(question, spontaneous);
  const base = mode + (appOf(player)?.emociones ? "_voz" : "_mudo");
  const keep = m.history.length - FULL * 2;
  return {
    may, asked, mode,
    message: {
      t: "pensar", sistema: base, con: { impressions: "@" + acts, right_now: right },
      charla: m.history.map(([who, text], i) => [who, i >= keep || text.length <= 140 ? text : text.slice(0, 140) + "..."]),
      pregunta: question, apuro: !spontaneous,
      blocks: { [base]: PROMPTS[base], [acts]: IMPRESSIONS[acts] },
    },
  };
}

/** Le pregunta a la IA. false si no habia a quien. 'turn': { question, prompt, spontaneous, greeting, started }. */
function request(rocco, player, turn) {
  const m = mindOf(rocco);
  const ready = prepare(rocco, player, turn.question, turn.spontaneous);
  const id = nextAsk++;
  ready.message.id = id;
  ready.message.pregunta = turn.prompt ?? turn.question;
  if (!dispatch(player, ready.message)) return false;
  m.waiting = id;
  const timer = system.runTimeout(() => answered({ id, ok: false, tipo: "Network", error: "" }), GIVE_UP);
  if (!turn.spontaneous && !turn.started) {
    rt(rocco).thinkUntil = now() + GIVE_UP;
    setFace(rocco, "think", GIVE_UP);
  }
  waiting.set(id, (message) => {
    system.clearRun(timer);
    if (m.waiting === id) m.waiting = null;
    if (!rocco.isValid || !player.isValid) return;
    const r = rt(rocco);
    if (r.thinkUntil) {
      r.thinkUntil = 0;
      r.faceUntil = now();
    }
    const next = m.pending;
    m.pending = null;
    if (m.stale) {
      // Mientras pensaba le diste una orden y ya la hizo: esta respuesta quedo vieja.
      m.stale = false;
      if (turn.started) sayStarted(rocco, turn.started);
      if (next) next();
      return;
    }
    if (message.ok) deliver(rocco, player, turn, String(message.texto ?? ""), ready);
    else failed(rocco, player, turn, message);
    if (next && m.waiting) m.pending = next;
    else if (next) next();
  });
  return true;
}

// ---------------------------------------------------------------- las ordenes: primero se hace, despues se dice una sola cosa

let runVerb = () => {};
/** chat.js pasa su doVerb (asi no se importan en circulo). */
export const useVerbs = (fn) => { runVerb = fn; };

/** Arranca la orden juntando lo que Rocco diria al empezar ("me falta madera"), en vez de mandarlo al chat. */
function start(rocco, player, verb, arg, ack) {
  const r = rt(rocco);
  const before = r.captured;
  const said = [];
  r.captured = said;
  try {
    runVerb(rocco, player, verb, arg ?? "");
  } catch (e) {
    console.warn("[Rocco] orden " + verb + ": " + e + "\n" + (e?.stack ?? ""));
  }
  r.captured = before;
  noteDeed(rocco, 'you started the order "' + (verb + " " + (arg ?? "")).trim() + '"' + (said.length ? " and said: " + said.map((s) => s.plain).join(" ") : ""));
  return { verb, arg: arg ?? "", said, ack: ack ?? "" };
}

/** Lo que paso al arrancar (con los nombres en el idioma de cada uno), o su frase de "dale". Devuelve el texto. */
function sayStarted(rocco, started, face) {
  if (!started.said.length) {
    if (started.ack) say(rocco, started.ack, face);
    return started.ack;
  }
  const parts = [];
  started.said.forEach((s, i) => parts.push(...(i ? [{ text: " " }] : []), ...(s.parts ?? [{ text: s.plain }])));
  const plain = started.said.map((s) => s.plain).join(" ");
  say(rocco, plain, started.said[0].face ?? face, parts);
  return plain;
}

/** Una orden clara: se hace ya, sin gastar IA, y queda en la charla. */
export function obey(rocco, player, question, order) {
  const m = mindOf(rocco);
  if (m.waiting) {
    m.pending = null;
    m.stale = true;
  }
  if (order.face) setFace(rocco, order.face, 100);
  const text = sayStarted(rocco, start(rocco, player, order.verb, order.arg, order.text), order.face);
  if (text) remember(rocco, question, text);
}

// ---------------------------------------------------------------- hablarle

/** Lo que le dijo el jugador y no es una orden clara. Devuelve false si no hay IA (contesta con sus frases). */
export function ask(rocco, player, question) {
  const m = mindOf(rocco);
  const text = normalize(question);
  const mood = FRUSTRATED.test(text) ? "frustrated" : SAD.test(text) ? "sad or down" : BORED.test(text) ? "bored, looking for something to do"
    : HAPPY.test(text) ? "happy, joking around" : undefined;
  if (mood) m.mood = { text: mood, at: now() };
  m.heardAt = now();
  if (!aiReady(player)) return false;
  if (rt(rocco).task === "dance") cutAnim(rocco);
  if (m.waiting) {
    m.pending = () => rocco.isValid && player.isValid && ask(rocco, player, question);
    return true;
  }
  return request(rocco, player, { question });
}

/** Le hablaron hace poco o esta pensando: que no se ponga a bailar ni a tomar mate solo. */
export function busyTalking(rocco) {
  const m = minds.get(rocco.id);
  return !!m && (!!m.waiting || now() - (m.heardAt ?? -9999) < 300);
}

/** Al brotar, con IA se presenta como quiere. */
export function greet(rocco, player) {
  return aiReady(player) && request(rocco, player, {
    question: "[FIRST MEETING: you just sprouted from the soil and you see the player for the first time. Introduce yourself in one or two short sentences, true to your story.]",
    greeting: true,
  });
}

/** Un comentario por su cuenta. false si no hay IA. */
export function chatter(rocco, player, quietMinutes) {
  const m = mindOf(rocco);
  if (!aiReady(player) || m.waiting) return false;
  const knows = !!memories(player);
  const pool = [];
  for (const key of Object.keys(SPONT_IDEAS)) {
    if (m.ideas.includes(key) || ((key === "memory" || key === "promise") && !knows)) continue;
    const weight = { memory: 3, promise: 3, fact: 1, question: 1, world: 1 }[key] ?? 2;
    for (let i = 0; i < weight; i++) pool.push(key);
  }
  const idea = pool[randInt(0, pool.length - 1)] ?? "surroundings";
  m.ideas.push(idea);
  while (m.ideas.length > 4) m.ideas.shift();
  const note = SPONT_NOTE.replace("{{minutes}}", String(Math.max(1, quietMinutes))).replace("{{idea}}", SPONT_IDEAS[idea]).replace("{{activity}}", activityOf(player));
  return request(rocco, player, { question: note, spontaneous: true });
}

// ---------------------------------------------------------------- la respuesta

const ACTION = /^\s*#acci[oó]n\s*:\s*(.+?)\s*$/im;
const LOOSE = /[#[*`]+\s*acci[oó]n\s*[:=]\s*([^\n\]*`]+)[\]*`]*/i;
const ANY_FACE = /(?:@|\[)(happy|bored|serious|scared|sad|angry|smug|psycho|dizzy|mewing|cheer|wow)\]?(?=\W|$)/gi;
const VOZ = /@voz\s*:\s*(?:([^|@[\]\n]+?)\s*\|\s*(es|pt)\b|([^\s|@[\]]+))/i;
const TAG = /\[([a-zA-Z ]{2,24})\]/g;
const MOVES = new Set(["parar", "esperar", "seguir", "sentarse", "dormir", "levantarse"]);
const KNOWN = new Set(["plantar", "sembrar", "cosechar", "arar", "cuidar_huerta", "cuidar", "cuidar_animales", "cuidar_casa", "cuidar_todo", "cofre_cosecha", "craftear", "fabricar",
  "buscar", "receta", "cocinar", "agarrar", "sacar", "traer", "guardar", "dar", "tirar", "soltar", "juntar", "poner", "colocar", "iluminar", "romper", "talar", "conseguir", "encantar",
  "mate", "cebar_mate", "aplaudir", "festejar", "bailar", "saludar", "recordar_lugar", "olvidar_lugar", "ir_a", "llevar", "criar", "alimentar", "alimentar_animales", "esquilar",
  "pescar", "ordenar", "teletransportarse", "venir", "aparecer", "abrir", "comer", "tragar", "seguir", "esperar", "quedarse", "sentarse", "dormir", "levantarse", "parar",
  "tomar_roco_cola", "equipar", "desequipar", "comer_cofre_ender", "tomar_pocion", "beber", "atacar", "pelear", "disparar", "dar_cola", "quitar_mochila", "montar_lobo", "bajar",
  "asado", "tortas_fritas", "parar_cocina", "jugar_truco", "truco", "dejar_truco", "comprar", "vender"]);
const ALIAS = { tomar_mate: "mate", compartir_mate: "cebar_mate", hacer_asado: "asado", cancelar: "parar", despertarse: "levantarse", roco_cola: "tomar_roco_cola" };

/** "@smug [sarcastic] Que te crees?\n#accion: bailar" -> cara, texto del chat, texto de la voz y orden. */
export function parse(answer, emotions) {
  let text = answer;
  let verb;
  let arg = "";
  const found = ACTION.exec(text) ?? LOOSE.exec(text);
  if (found) {
    text = text.slice(0, found.index) + text.slice(found.index + found[0].length);
    const [first, ...rest] = found[1].trim().split(/\s+/);
    verb = normalize(first).replace(/[^a-z_]/g, "");
    verb = ALIAS[verb] ?? verb;
    arg = rest.join(" ").trim();
  }
  const voz = VOZ.exec(text);
  const impression = voz ? (voz[1] ?? voz[3]).trim() : undefined;
  text = text.replace(new RegExp(VOZ.source, "gi"), " ");
  const lead = /^\s*[*_]*[@[]([a-z_]+)\]?/i.exec(text);
  const face = lead && FACES.includes(lead[1].toLowerCase()) ? lead[1].toLowerCase() : undefined;
  text = text.replace(ANY_FACE, " ");
  const history = (face ? "@" + face + " " : "") + (impression ? "@voz:" + impression + "|es " : "") + text.replace(/\s+/g, " ").trim();
  const chat = text.replace(TAG, " ").replace(/\s+/g, " ").trim();
  const voice = text.replace(TAG, (_, tag) => {
    const name = tag.toLowerCase().trim();
    return emotions && EMOTIONS.has(name) ? " {" + name + "} " : " ";
  }).replace(/\s+/g, " ").trim();
  return { face, verb, arg, chat: tidy(chat), voice, history, impression };
}

/** Una sola linea, sin restos de etiquetas, cortada en una frase entera y con mayuscula. */
function tidy(text) {
  let out = text.replace(/[*`]*#(?:recordar_siempre|recordar|olvidar|acci[oó]n)\s*:[^\n#]*/gi, " ").replace(/[*`]{1,3}/g, "").replace(/\s+/g, " ").trim();
  if (out.length > MAX_REPLY) {
    const head = out.slice(0, MAX_REPLY);
    const end = Math.max(head.lastIndexOf(". "), head.lastIndexOf("! "), head.lastIndexOf("? "));
    out = end >= MAX_REPLY / 2 ? head.slice(0, end + 1) : head.slice(0, head.lastIndexOf(" ")) + "...";
  }
  return out.charAt(0).toUpperCase() + out.slice(1);
}

function deliver(rocco, player, turn, raw, ready) {
  const m = mindOf(rocco);
  const p = parse(applyMemory(player, raw), !!appOf(player)?.emociones);
  let face = p.face ?? "happy";
  if (face === "psycho" && !ready.may.dark) face = "smug";
  if (face === "psycho") m.last.dark = now();
  if (face === "angry" && ready.may.jealous) m.last.jealous = now();
  if (p.impression) {
    if (!ready.asked && !m.impression) m.last.act = now();
    m.impressionCount = p.impression === m.impression ? m.impressionCount + 1 : 1;
    face = "mewing";
  }
  m.impression = p.impression;
  if (!turn.spontaneous) addTrust(rocco, 2);
  const speak = () => {
    if (!p.chat) return false;
    remember(rocco, turn.spontaneous ? "[SPONTANEOUS MOMENT]" : turn.question, p.history, p.chat);
    say(rocco, p.chat, face, undefined, { voice: p.voice, impression: p.impression });
    return true;
  };
  // Por su cuenta no se pone a trabajar, y una orden que ya se hizo no se vuelve a hacer.
  if (turn.spontaneous || turn.started) {
    if (!speak() && turn.started) sayStarted(rocco, turn.started, face);
    return;
  }
  let { verb, arg } = p;
  // Las IAs a veces contestan "dale, me quedo" y se olvidan la linea de la orden: si lo que pidio es claro, se hace igual.
  if (verb && !KNOWN.has(verb)) verb = undefined;
  const own = turn.greeting ? undefined : offlineReply(rocco, turn.question);
  if (own?.verb && (!verb || (MOVES.has(verb) && MOVES.has(own.verb)))) ({ verb, arg } = own);
  if (!verb) {
    speak();
    return;
  }
  const started = start(rocco, player, verb, arg, p.chat);
  if (!started.said.length) {
    speak();
    return;
  }
  // Surgio algo al arrancar (le falta madera, no se puede): lo cuenta en una sola respuesta, en personaje.
  const told = started.said.map((s) => s.plain).join(" ");
  const prompt = turn.question + '\n\n[RESULT OF WHAT YOU JUST STARTED ("' + (verb + " " + (arg ?? "")).trim() + '"): right away this happened: ' + told
    + " Answer the player above in ONE short reply that tells them this, in character, without contradicting it. If something is missing, say exactly what. Do not add an #accion line.]";
  if (!request(rocco, player, { question: turn.question, prompt, started })) sayStarted(rocco, started, face);
}

function failed(rocco, player, turn, message) {
  if (turn.spontaneous) return;
  if (turn.started) {
    sayStarted(rocco, turn.started);
    return;
  }
  const own = offlineReply(rocco, turn.question);
  if (own.verb && !turn.greeting) obey(rocco, player, turn.question, own);
  else say(rocco, own.text, own.face);
  // Que el filtro de un proveedor no quiera contestar una frase no es un problema para avisar.
  if (message.tipo !== "Blocked") problem(player, "ia", message.error);
}

/** Una vez por problema, en amarillo y con que hacer. El estado completo, en /rocco:ia. */
export function problem(player, kind, error) {
  if (!error) return;
  const app = apps.get(player.id) ?? {};
  app.told ??= {};
  apps.set(player.id, app);
  if (app.told[kind] === error) return;
  app.told[kind] = error;
  player.sendMessage({ rawtext: [{ text: "§e[Rocco] " }, { translate: "rocco.problem." + kind }, { text: " " + error + " " }, { translate: "rocco.problem.where" }] });
}

// ---------------------------------------------------------------- lo que llega de la app

const listeners = {};
/** chat.js: que hacer con lo que escucho, cuando empieza o termina de hablar en voz alta y desde donde se oye. */
export const onApp = (l) => Object.assign(listeners, l);

onBridge({
  hello(player) {
    apps.set(player.id, { told: apps.get(player.id)?.told });
    sendTo(player, { t: "hola", jugador: player.name, version: 1 });
  },
  place: (player) => listeners.place?.(player) ?? [1, 0],
  message(player, m) {
    const app = apps.get(player.id) ?? {};
    apps.set(player.id, app);
    switch (m.t) {
      case "estado": {
        const first = app.ia === undefined;
        Object.assign(app, { ia: m.ia, voz: m.voz, emociones: m.emociones, mic: m.mic, tecla: m.tecla, detalle: m.detalle });
        // Cambio una clave: si vuelve a fallar, que lo diga de nuevo.
        if (m.nuevo) app.told = {};
        if (first) listeners.connected?.(player, app);
        return undefined;
      }
      case "persona": {
        // Lo que sabia de vos en otros mundos.
        const here = notesOf(player, true);
        const all = [...(m.notas ?? []).filter((n) => !here.some((h) => h.x === n.x)), ...here].sort((a, b) => a.t - b.t);
        if (all.length !== here.length) saveNotes(player, true, all);
        return undefined;
      }
      case "respuesta": return answered(m);
      case "oido": return listeners.heard?.(player, String(m.texto ?? ""), m.por);
      case "escucha": return listeners.listening?.(player, m);
      case "voz": return listeners.talking?.(player, m.on);
      case "problema": return problem(player, m.de, m.texto);
      default: return undefined;
    }
  },
});
