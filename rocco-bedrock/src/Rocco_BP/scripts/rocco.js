// El estado de cada Rocco y lo que se ve de el: la animacion principal, la cara y la boca.
//
// Lo que tiene que sobrevivir a cerrar el mundo va en propiedades dinamicas de la entidad
// (dueño, si te sigue, lugares, equipo, amistad). Lo del momento (que animacion esta haciendo,
// hasta cuando habla) vive en memoria: al volver a abrir el mundo arranca de cero, como en Java.
import { world, system } from "@minecraft/server";
import { ANIMS, FACES } from "./gen/anims.js";
import { now, playerById, readJson, writeJson, dist2, safe } from "./util.js";

export const ROCCO = "rocco:rocco";
const DIMENSIONS = ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"];

const runtime = new Map();

/** Lo que Rocco esta haciendo ahora (no se guarda). */
export function rt(rocco) {
  let r = runtime.get(rocco.id);
  if (!r) {
    r = {
      animName: null,
      animUntil: 0,
      // undefined: todavia no se sabe que animacion quedo puesta (si el mundo se cerro en plena partida
      // de truco o bailando, la propiedad sigue en esa y hold() la tiene que cambiar).
      baseAnim: undefined,
      faceUntil: 0,
      talkUntil: 0,
      thinkUntil: 0,
      task: null,
      taskUntil: 0,
      taskStep: 0,
      taskData: null,
      pose: "stand",
      lastSaid: 0,
      lastIdle: now(),
      lastCola: -1e9,
      lastColaGift: -1e9,
      lastLine: {},
      scene: null,
    };
    runtime.set(rocco.id, r);
  }
  return r;
}

export function forget(id) {
  runtime.delete(id);
}

export function isRocco(entity) {
  return !!entity && entity.typeId === ROCCO && entity.isValid;
}

export function allRoccos() {
  const out = [];
  for (const id of DIMENSIONS) {
    safe("buscar Roccos", () => {
      for (const e of world.getDimension(id).getEntities({ type: ROCCO })) out.push(e);
    });
  }
  return out;
}

// ---------------------------------------------------------------- datos guardados

export function data(rocco, key, fallback) {
  const v = rocco.getDynamicProperty("rocco:" + key);
  return v === undefined ? fallback : v;
}

export function setData(rocco, key, value) {
  safe("guardar " + key, () => rocco.setDynamicProperty("rocco:" + key, value));
}

export function json(rocco, key, fallback) {
  return readJson(rocco, "rocco:" + key, fallback);
}

export function setJson(rocco, key, value) {
  writeJson(rocco, "rocco:" + key, value);
}

export function state(rocco) {
  return data(rocco, "state", "plant");
}

export function setState(rocco, value) {
  setData(rocco, "state", value);
  safe("planta", () => rocco.setProperty("rocco:plant", value === "plant" || value === "awakening"));
  safe("sin daño", () => rocco.setProperty("rocco:safe", value !== "active"));
}

export function ownerId(rocco) {
  return data(rocco, "owner", undefined);
}

export function owner(rocco) {
  return playerById(ownerId(rocco));
}

export function ownerName(rocco) {
  return data(rocco, "owner_name", "");
}

export function roccoOf(player) {
  for (const r of allRoccos()) {
    if (ownerId(r) === player.id) return r;
  }
  return undefined;
}

export function displayName(rocco) {
  // El cartel de arriba lleva tambien los corazones (mood.js): el nombre va aparte.
  return data(rocco, "name", "Rocco");
}

// ---------------------------------------------------------------- animaciones

/** Pide una animacion de la tabla. Devuelve cuantos ticks dura. */
export function play(rocco, name) {
  const anim = ANIMS[name];
  if (!anim) {
    console.warn("[Rocco] no existe la animacion " + name);
    return 0;
  }
  const seq = ((rocco.getProperty("rocco:seq") ?? 0) + 1) % 1000;
  safe("animar", () => {
    rocco.setProperty("rocco:anim", anim.id);
    rocco.setProperty("rocco:seq", seq);
  });
  const ticks = Math.max(1, Math.round(anim.length * 20));
  const r = rt(rocco);
  r.animName = name;
  r.animUntil = now() + ticks;
  // Cuando termine, el proximo hold() tiene que volver a pedir lo suyo (aunque sea "nada").
  r.baseAnim = undefined;
  return ticks;
}

/** Un bucle que se sostiene (sentado, dormido, pensando...): solo se pide si cambio. */
export function hold(rocco, name) {
  const r = rt(rocco);
  if (r.baseAnim === name && r.animUntil <= now()) return;
  if (r.animUntil > now()) return;
  r.baseAnim = name;
  r.animName = name;
  if (name === null) {
    safe("animar", () => {
      if (rocco.getProperty("rocco:anim") !== 0) {
        rocco.setProperty("rocco:anim", 0);
        rocco.setProperty("rocco:seq", ((rocco.getProperty("rocco:seq") ?? 0) + 1) % 1000);
      }
    });
    return;
  }
  const anim = ANIMS[name];
  if (!anim) return;
  safe("animar", () => {
    if (rocco.getProperty("rocco:anim") !== anim.id) {
      rocco.setProperty("rocco:anim", anim.id);
      rocco.setProperty("rocco:seq", ((rocco.getProperty("rocco:seq") ?? 0) + 1) % 1000);
    }
  });
}

/** Corta lo que este haciendo (la proxima vuelta elige de nuevo). */
export function cutAnim(rocco) {
  const r = rt(rocco);
  r.animUntil = 0;
  r.animName = null;
  r.baseAnim = undefined;
}

export function animBusy(rocco) {
  return rt(rocco).animUntil > now();
}

// ---------------------------------------------------------------- cara y boca

export function faceIndex(face) {
  const i = FACES.indexOf(face);
  return i < 0 ? 0 : i;
}

/** La cara de fondo (la que queda) o una por un rato (ticks > 0). */
export function setFace(rocco, face, ticks = 0) {
  safe("cara", () => rocco.setProperty("rocco:face", faceIndex(face)));
  const r = rt(rocco);
  if (ticks > 0) r.faceUntil = now() + ticks;
  else {
    r.faceUntil = 0;
    setData(rocco, "face", face);
  }
}

export function calmFace(rocco) {
  return data(rocco, "face", "happy");
}

export function talkFor(rocco, ticks) {
  const r = rt(rocco);
  r.talkUntil = Math.max(r.talkUntil, now() + ticks);
  safe("boca", () => rocco.setProperty("rocco:talk", true));
}

let speakAloud = () => false;
let plainName = () => "";
/** speech.js: quien lo dice en voz alta y como se llaman las cosas en castellano (asi no se importan en circulo). */
export function useSpeech(aloud, names) {
  speakAloud = aloud;
  plainName = names;
}

/** El mensaje en pedazos, como texto corrido: para la voz y para la IA. */
const plainOf = (parts) => parts.map((p) => p.text ?? plainName(p.translate)).join("");

/**
 * Rocco dice algo: le llega al dueño y a los que estan cerca, como en el chat de Java. 'parts': la misma
 * frase en pedazos, si adentro lleva nombres de cosas que el juego traduce (errand.js tell).
 * @param {any} rocco
 * @param {string} text
 * @param {string} [face]
 * @param {any[]} [parts]
 * @param {{voice?: string, impression?: string}} [how] lo que dice la voz, si no es igual a lo escrito
 */
export function say(rocco, text, face, parts, how = {}) {
  if (!text) return;
  const r = rt(rocco);
  const plain = parts ? plainOf(parts) : text;
  // Arrancando una orden: lo que diga se junta y sale en una sola respuesta (brain.js).
  if (r.captured) {
    r.captured.push({ plain, parts, face });
    return;
  }
  r.lastSaid = now();
  const who = "<" + displayName(rocco) + "> ";
  const line = parts ? { rawtext: [{ text: who }, ...parts] } : who + text;
  const near = new Set();
  for (const p of world.getPlayers()) {
    if (p.dimension.id === rocco.dimension.id && dist2(p.location, rocco.location) < 48 * 48) near.add(p);
  }
  const o = owner(rocco);
  if (o) near.add(o);
  for (const p of near) safe("mensaje", () => p.sendMessage(line));
  // En voz alta, la boca se mueve con el audio; si no, un rato segun lo largo.
  if (!speakAloud(rocco, how.voice ?? plain, near)) talkFor(rocco, Math.min(160, Math.max(20, Math.round(plain.length * 1.2))));
  if (face) setFace(rocco, face, Math.min(300, Math.max(60, plain.length * 2)));
}

/** Un mensaje de estado (no es Rocco hablando): solo al dueño. */
export function notify(rocco, message) {
  const o = owner(rocco);
  if (o) safe("aviso", () => o.sendMessage(message));
}

export function sound(rocco, id, volume = 1, pitch = 1) {
  safe("sonido", () => rocco.dimension.playSound(id, rocco.location, { volume, pitch }));
}

export function particle(rocco, id, offset = { x: 0, y: 1, z: 0 }) {
  const l = rocco.location;
  safe("particula", () => rocco.dimension.spawnParticle(id, { x: l.x + offset.x, y: l.y + offset.y, z: l.z + offset.z }));
}

const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

/** Como sendParticles de Java: varias repartidas al azar alrededor del punto. */
export function burst(dimension, id, at, count, spread) {
  for (let i = 0; i < count; i++) {
    safe("particula", () => dimension.spawnParticle(id, { x: at.x + gauss() * spread[0], y: at.y + gauss() * spread[1], z: at.z + gauss() * spread[2] }));
  }
}

/** El puff de magia con el que aparece y desaparece. */
export function magicPuff(dimension, at) {
  // Lo llamaste desde muy lejos: alla no hay nadie para verla (y el juego se queja).
  if (!dimension.isChunkLoaded(at)) return;
  burst(dimension, "rocco:magic_burst_one", { x: at.x, y: at.y + 0.6, z: at.z }, 6, [0.25, 0.2, 0.25]);
}

/** Cada tick: la boca deja de moverse y la cara vuelve sola. */
export function tickLooks(rocco) {
  const r = rt(rocco);
  const t = now();
  if (r.talkUntil && r.talkUntil <= t) {
    r.talkUntil = 0;
    safe("boca", () => rocco.setProperty("rocco:talk", false));
  }
  if (r.faceUntil && r.faceUntil <= t) {
    r.faceUntil = 0;
    safe("cara", () => rocco.setProperty("rocco:face", faceIndex(calmFace(rocco))));
  }
}

export function inSameDimension(a, b) {
  return a.dimension.id === b.dimension.id;
}
