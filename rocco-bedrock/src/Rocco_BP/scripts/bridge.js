// El puente con la app de voz e IA (rocco-bedrock/app). Un complemento no puede salir del juego: la app se
// conecta con /connect, pregunta varias veces por segundo con el comando rocco:puente, y en el resultado va lo que
// Rocco le manda. En cada vuelta viaja un pedazo de cada lado; "|" separa los mensajes. Los de la app van cortos: con
// un comando de casi 500 letras el juego echa al jugador.
import { system } from "@minecraft/server";
import { now, safe } from "./util.js";

const OUT_CHUNK = 16000;
const ALIVE_TICKS = 100;
const links = new Map(); // jugador -> { session, seq, last, out, in, seen }
const handlers = { message: undefined, hello: undefined, place: undefined };

/** @param {{message: (player: any, msg: any) => void, hello: (player: any) => void, place: (player: any) => [number, number]}} h */
export function onBridge(h) {
  Object.assign(handlers, h);
}

const SAFE = /[A-Za-z0-9\-_.,:]/;

export function encode(text) {
  let out = "";
  for (const c of text) {
    if (SAFE.test(c)) out += c;
    else if (c === " ") out += "+";
    else if (c.charCodeAt(0) < 128) out += "~" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0");
    else out += encodeURIComponent(c).replace(/%/g, "~");
  }
  return out;
}

export function decode(text) {
  return decodeURIComponent(text.replace(/\+/g, " ").replace(/~/g, "%"));
}

/** Una vuelta: la app manda su pedazo y se lleva el nuestro. Se llama desde el comando (no puede tocar el mundo). */
export function exchange(player, session, seq, chunk) {
  let link = links.get(player.id);
  if (!link || link.session !== session) {
    link = { session, seq: 0, last: "", out: "", in: "", seen: now() };
    links.set(player.id, link);
    system.run(() => safe("puente", () => handlers.hello?.(player)));
  }
  link.seen = now();
  // La misma vuelta otra vez (no le llego la respuesta): se le contesta lo mismo.
  if (seq === link.seq) return link.last;
  link.seq = seq;
  if (chunk !== "-") {
    link.in += chunk;
    const parts = link.in.split("|");
    link.in = parts.pop();
    for (const part of parts) system.run(() => safe("puente", () => handlers.message?.(player, JSON.parse(decode(part)))));
  }
  const piece = link.out.slice(0, OUT_CHUNK);
  link.out = link.out.slice(OUT_CHUNK);
  const [volume, side] = safe("lugar", () => handlers.place?.(player)) ?? [1, 0];
  link.last = "R1;" + Math.round(volume * 100) + ";" + Math.round(side * 100) + ";" + (link.out ? 1 : 0) + ";" + piece;
  return link.last;
}

/** Ese jugador tiene la app conectada ahora. */
export function linked(player) {
  const link = player && links.get(player.id);
  return !!link && now() - link.seen < ALIVE_TICKS;
}

export function sendTo(player, message) {
  if (!linked(player)) return false;
  links.get(player.id).out += encode(JSON.stringify(message)) + "|";
  return true;
}

export function forgetLink(playerId) {
  links.delete(playerId);
}
