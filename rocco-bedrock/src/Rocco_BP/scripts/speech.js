// La app de voz e IA vista desde el juego: lo que Rocco dice en voz alta (y desde donde se oye), lo que te
// escucha por el microfono, y su pantalla "Voz e IA" en el menu.
import { world } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { displayName, play, roccoOf, rt, say, useSpeech } from "./rocco.js";
import { appOf, onApp, packStatus, voiceReady } from "./brain.js";
import { sendTo } from "./bridge.js";
import { heardByVoice, heardInChat } from "./chat.js";
import { plainNameOf } from "./names.js";
import { now, safe } from "./util.js";
import { lookTo } from "./walk.js";
import { busy } from "./activities.js";

export const CONNECT = "/connect localhost:19141";
const HEARD_FROM = 32; // bloques
const CLOSE = 4;
const speakers = new Map(); // jugador -> que Rocco le esta hablando

useSpeech((rocco, text, near) => {
  let aloud = false;
  for (const p of near) {
    if (!voiceReady(p)) continue;
    speakers.set(p.id, rocco.id);
    aloud = sendTo(p, { t: "decir", texto: text }) || aloud;
  }
  return aloud;
}, plainNameOf);

const speakerOf = (player) => (speakers.has(player.id) ? safe("voz", () => world.getEntity(speakers.get(player.id))) : undefined);

/** [volumen, lado]: mas bajo cuanto mas lejos, y del lado en que esta. */
function place(player) {
  const rocco = speakerOf(player);
  if (!rocco?.isValid) return [1, 0];
  if (rocco.dimension.id !== player.dimension.id) return [0, 0];
  const dx = rocco.location.x - player.location.x;
  const dz = rocco.location.z - player.location.z;
  const d = Math.hypot(dx, rocco.location.y - player.location.y, dz);
  const volume = Math.max(0, Math.min(1, 1 - (d - CLOSE) / (HEARD_FROM - CLOSE)));
  const flat = Math.hypot(dx, dz);
  const v = player.getViewDirection();
  const len = Math.hypot(v.x, v.z) || 1;
  // A la derecha del jugador es positivo. Pegado a vos casi no tiene lado.
  const side = flat < 0.5 ? 0 : ((-v.z * dx + v.x * dz) / (flat * len)) * Math.min(1, flat / 3);
  return [volume * volume, side * 0.8];
}

const bar = (player, key) => safe("aviso", () => player.onScreenDisplay.setActionBar({ translate: key }));
const told = new Map();

onApp({
  place,
  heard(player, text, how) {
    if (how === "mic") heardByVoice(player, text);
    else heardInChat(player, text);
  },
  listening(player, m) {
    if (m.como === "falta") {
      if (now() - (told.get(player.id) ?? -999) < 400) return;
      told.set(player.id, now());
      player.sendMessage({ translate: "rocco.mic.missing" });
      return;
    }
    if (m.como) {
      bar(player, "rocco.mic." + m.como);
      return;
    }
    bar(player, m.on ? "rocco.mic.listening" : "rocco.mic.thinking");
    const rocco = m.on ? roccoOf(player) : undefined;
    if (rocco && rocco.dimension.id === player.dimension.id && !busy(rocco)) lookTo(rocco, player.location);
  },
  talking(player, on) {
    const rocco = speakerOf(player);
    if (!rocco?.isValid) return;
    const r = rt(rocco);
    r.talkUntil = on ? now() + 20 * 60 : now();
    r.lastSaid = now();
    if (on) safe("boca", () => rocco.setProperty("rocco:talk", true));
  },
  connected(player, app) {
    player.sendMessage({ rawtext: [{ translate: "rocco.app.connected" }, { text: "\n" }, ...statusLines(app)] });
    const rocco = roccoOf(player);
    if (rocco && !busy(rocco)) play(rocco, "wave");
  },
});

const row = (key, on, detail) => [{ text: on ? "§a✔ " : "§7✘ " }, { translate: key }, { text: "§r" + (detail ? " §7" + detail : "") + "\n" }];

/** Cerebro, voz y microfono: si andan, con que y el ultimo error. */
function statusLines(app) {
  const d = app.detalle ?? {};
  const line = (key, on, part) => [...row(key, on, part?.con), ...(part?.error ? [{ text: "   §e" + part.error + "\n" }] : [])];
  return [...line("rocco.app.brain", app.ia, d.ia), ...line("rocco.app.voice", app.voz, d.voz), ...line("rocco.app.mic", app.mic, d.mic)];
}

/** /rocco:ia */
export function aiStatusMessage(player) {
  const app = appOf(player);
  if (app) return { rawtext: [{ translate: "rocco.app.title" }, { text: "\n" }, ...statusLines(app)] };
  const error = packStatus();
  if (error === null) return { rawtext: [{ translate: "rocco.app.off" }, { text: "\n§f" + CONNECT }] };
  return error ? { rawtext: [{ translate: "rocco.ia.error" }, { text: " " + error }] } : { translate: "rocco.menu.status.ai_on" };
}

/** La pantalla "Voz e IA" del menu. Las claves se ponen en la app, en tu PC: por el juego no pasan nunca. */
export function appForm(rocco, player, back) {
  const app = appOf(player);
  const form = new ActionFormData().title({ translate: "rocco.app.title" });
  if (!app) {
    form.body({ rawtext: [{ translate: "rocco.app.how" }, { text: "\n\n§b" + CONNECT + "\n" }] })
      .button({ translate: "rocco.gear.back" });
    form.show(player).then((res) => { if (res.selection === 0 && rocco.isValid) back(); });
    return;
  }
  const buttons = [["open", "rocco.app.open", "textures/ui/icon_setting"], ["voice", app.detalle?.voz?.apagada ? "rocco.app.voice_on" : "rocco.app.voice_off", "textures/ui/rocco/parlante"],
    ["mic", app.detalle?.mic?.apagado ? "rocco.app.mic_on" : "rocco.app.mic_off", "textures/ui/rocco/microfono"], ["louder", "rocco.app.louder", "textures/ui/up_arrow"], ["softer", "rocco.app.softer", "textures/ui/down_arrow"],
    ["test", "rocco.app.test", "textures/ui/chat_send"], ["back", "rocco.gear.back", undefined]];
  form.body({ rawtext: [...statusLines(app), { translate: "rocco.app.volume", with: [String(app.detalle?.voz?.volumen ?? 100)] }, { text: "\n" }, { translate: app.libres ? "rocco.app.talk_free" : "rocco.app.talk_key", with: [String(app.tecla ?? "V")] }] });
  for (const [, key, icon] of buttons) form.button({ translate: key }, icon);
  form.show(player).then((res) => {
    if (res.canceled || res.selection === undefined || !rocco.isValid) return;
    const [id] = buttons[res.selection];
    const volume = Number(app.detalle?.voz?.volumen ?? 100);
    if (id === "back") back();
    else if (id === "open") {
      sendTo(player, { t: "abrir" });
      bar(player, "rocco.app.opened");
    } else if (id === "test") say(rocco, "Hola! Se escucha bien? Soy " + displayName(rocco) + ", tu compañero de aventuras.", "cheer");
    else {
      const change = { voice: ["voz.activa", app.detalle?.voz?.apagada ? "si" : "no"], mic: ["mic.activo", app.detalle?.mic?.apagado ? "si" : "no"],
        louder: ["voz.volumen", String(Math.min(200, volume + 20))], softer: ["voz.volumen", String(Math.max(0, volume - 20))] }[id];
      sendTo(player, { t: "ajuste", k: change[0], v: change[1] });
      const part = id === "mic" ? "mic" : "voz";
      app.detalle ??= {};
      app.detalle[part] = { ...app.detalle[part], ...(id === "voice" ? { apagada: change[1] === "no" } : id === "mic" ? { apagado: change[1] === "no" } : { volumen: Number(change[1]) }) };
      if (id === "voice") app.voz = change[1] === "si";
      else if (id === "mic") app.mic = change[1] === "si";
      appForm(rocco, player, back);
    }
  });
}
