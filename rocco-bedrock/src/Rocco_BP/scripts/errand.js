// Los trabajos de Rocco (los Errand de Java). Cada uno es una funcion generadora que avanza un tick por
// vez: "yield" es esperar al proximo. Si lo cancelan o le pegan, se corta prolijo.
import { rt, play, say, cutAnim, setData, state } from "./rocco.js";
import { line } from "./offline.js";
import { now, playerById, safe } from "./util.js";
import { makeRoom, standUp } from "./activities.js";
import { beginWalk, endWalk, halt, lookTo, restoreGoals } from "./walk.js";
import { showGear, showInHand } from "./combat.js";
import { settle } from "./bag.js";
import { letUnload, stayLoaded } from "./finder.js";

const FIGHT_PAUSE = 120;

/**
 * Empieza un trabajo. 'status' es la frase del menu (rocco.status.*); 'make' arma el generador.
 * @param {import("@minecraft/server").Entity} rocco
 * @param {any} player
 * @param {string} kind
 * @param {string} status
 * @param {(errand: any) => Generator} make
 */
export function startErrand(rocco, player, kind, status, make) {
  if (state(rocco) !== "active" || !makeRoom(rocco)) return false;
  const r = rt(rocco);
  if (r.pose !== "stand") standUp(rocco);
  settle(rocco);
  const errand = {
    kind,
    status,
    playerId: player?.id,
    pausedUntil: 0,
    paused: false,
    get player() {
      return playerById(this.playerId);
    },
    cancel(reason) {
      finish(rocco, errand, reason);
    },
  };
  errand.gen = make(errand);
  r.errand = errand;
  beginWalk(rocco);
  // Aunque te vayas lejos, sigue trabajando.
  stayLoaded(rocco, 2);
  return true;
}

function finish(rocco, errand, reason) {
  const r = rt(rocco);
  if (r.errand !== errand) return;
  r.errand = null;
  letUnload(rocco);
  safe("cortar", () => errand.gen.return(undefined));
  show(rocco, undefined);
  if (reason) {
    cutAnim(rocco);
    if (errand.kind === "home") setData(rocco, "home", undefined);
  }
  endWalk(rocco);
}

/** Le pegaron en pleno trabajo: lo deja un momento para defenderse y despues sigue. */
export function pauseErrand(rocco) {
  const errand = rt(rocco).errand;
  // Peleando por orden no lo deja: justamente le estan pegando.
  if (!errand || errand.fighting) return;
  errand.pausedUntil = now() + FIGHT_PAUSE;
  if (errand.paused) return;
  errand.paused = true;
  halt(rocco);
  show(rocco, undefined);
  restoreGoals(rocco);
}

export function tickErrand(rocco, t) {
  const r = rt(rocco);
  const errand = r.errand;
  if (!errand || t < errand.pausedUntil) return;
  if (errand.paused) {
    if (t - (r.lastHitAt ?? -999) < 60) return;
    errand.paused = false;
    beginWalk(rocco);
  }
  let done = true;
  try {
    done = !!errand.gen.next().done;
  } catch (e) {
    console.warn("[Rocco] trabajo " + errand.kind + ": " + e + "\n" + (e?.stack ?? ""));
  }
  if (done) finish(rocco, errand);
}

// ---------------------------------------------------------------- lo que usan todos

export function* rest(ticks) {
  for (let i = 0; i < ticks; i++) yield;
}

/** Lo que tiene en la mano mientras trabaja (su arma se guarda mientras tanto). */
export function show(rocco, typeId) {
  const r = rt(rocco);
  if ((r.showing ?? undefined) === typeId || !rocco.isValid) return;
  r.showing = typeId;
  if (typeId) showInHand(rocco, typeId);
  else showGear(rocco);
}

/** Animacion, ticks que dura y tick en que pasa (los de RoccoTask de Java). */
const GESTURES = { plant: [36, 11], harvest: [40, 22], interact: [18, 8], tool_swing: [12, 6] };

/** Hace un gesto mirando a 'at' y, en el tick justo, 'fn'. Devuelve lo que devuelva fn. */
export function* gesture(rocco, name, at, fn, held) {
  const [ticks, hit] = GESTURES[name] ?? [20, 10];
  if (at) lookTo(rocco, at.location ?? { x: at.x + 0.5, y: at.y, z: at.z + 0.5 });
  if (held) show(rocco, held);
  play(rocco, name);
  yield* rest(hit);
  const out = safe(name, fn);
  yield* rest(ticks - hit);
  if (held) show(rocco, undefined);
  return out;
}

/** Una de sus frases, con los nombres de las cosas en el idioma de cada jugador. */
export function tell(rocco, category, values = {}, face = "happy") {
  const template = line(category);
  if (!template) return;
  const parts = [];
  template.split(/\{(\w+)\}/).forEach((piece, i) => {
    if (i % 2 === 0) {
      if (piece) parts.push({ text: piece });
      return;
    }
    const value = values[piece];
    if (value && typeof value === "object") parts.push(...(value.rawtext ?? [value]));
    else parts.push({ text: value === undefined ? "" : String(value) });
  });
  say(rocco, template, face, parts);
}
