// Lo que Rocco hace por su cuenta o cuando se lo pedis: mate (solo o cebandote), Roco Cola,
// bailar, aplaudir, festejar, saludar, sentarse y dormir. Los tiempos y los sonidos son los de
// RoccoEntity y MateShare de Java.
import { system, ItemStack } from "@minecraft/server";
import { rt, play, say, setFace, sound, owner, particle, magicPuff, cutAnim, setData, data } from "./rocco.js";
import { line } from "./offline.js";
import { closeLid } from "./lid.js";
import { stopShare } from "./share.js";
import { dropCooking } from "./cooking.js";
import { endTrip, hopOff } from "./travel.js";
import { now, chance, dist2, safe } from "./util.js";
import { giveToPlayer, countItem, roccoHolds, SHOWN_COLA } from "./items.js";

/** Sonidos en ticks de la animacion: si la animacion cambio en el medio, no suenan. */
function timed(rocco, anim, cues) {
  const r = rt(rocco);
  const startedAt = now();
  for (const [tick, id, volume] of cues) {
    system.runTimeout(() => {
      if (!rocco.isValid || r.animName !== anim || r.animUntil < startedAt + tick) return;
      sound(rocco, id, volume);
    }, tick);
  }
}

export function busy(rocco) {
  return !!rt(rocco).trip || occupied(rocco);
}

/** Haciendo algo, sin contar que te este acompañando por el agua o el aire. */
export function occupied(rocco) {
  const r = rt(rocco);
  return !!r.task || !!r.scene || !!r.lid || !!r.errand || r.pose !== "stand";
}

export function setTask(rocco, task, ticks) {
  const r = rt(rocco);
  r.task = task;
  r.taskUntil = now() + ticks;
  r.taskId = (r.taskId ?? 0) + 1;
  return r.taskId;
}

/** Si sigue siendo esa misma tarea (y no otra igual que empezo despues). */
const stillDoing = (rocco, id) => rocco.isValid && !!rt(rocco).task && rt(rocco).taskId === id;

export function clearTask(rocco) {
  const r = rt(rocco);
  if (r.holding) {
    r.holding = false;
    roccoHolds(rocco, undefined);
  }
  if (r.task === "mate") safe("mate", () => rocco.setProperty("rocco:mate", false));
  r.task = null;
  r.taskUntil = 0;
  r.taskData = null;
}

// ---------------------------------------------------------------- mate solo

export function drinkMate(rocco) {
  if (busy(rocco)) return false;
  const ticks = play(rocco, "mate");
  const id = setTask(rocco, "mate", ticks);
  safe("mate", () => rocco.setProperty("rocco:mate", true));
  timed(rocco, "mate", [
    [35, "rocco.leaves", 0.6], [64, "rocco.mate_pour", 0.9], [353, "rocco.mate_pour", 0.9],
    [130, "rocco.mate_sip", 0.85], [204, "rocco.mate_sip", 0.85], [278, "rocco.mate_sip", 0.85],
    [419, "rocco.mate_sip", 0.85], [493, "rocco.mate_sip", 0.85],
    [295, "rocco.mate_slurp", 0.9], [510, "rocco.mate_slurp", 0.9],
    [161, "rocco.mate_sigh", 0.8], [235, "rocco.mate_sigh", 0.8], [310, "rocco.mate_sigh", 0.8],
    [450, "rocco.mate_sigh", 0.8], [524, "rocco.mate_sigh", 0.8],
  ]);
  system.runTimeout(() => {
    if (stillDoing(rocco, id)) clearTask(rocco);
  }, ticks);
  return true;
}

// ---------------------------------------------------------------- mate compartido

/** Rocco aparece a un bloque y medio adelante del jugador (con su puff), si esta a mas de 4. */
export function comeNear(rocco, player) {
  if (!player || !player.isValid) return;
  const same = player.dimension.id === rocco.dimension.id;
  if (same && dist2(player.location, rocco.location) <= 4 * 4) return;
  const v = player.getViewDirection();
  const len = Math.hypot(v.x, v.z) || 1;
  const at = { x: player.location.x + (v.x / len) * 1.5, y: player.location.y, z: player.location.z + (v.z / len) * 1.5 };
  magicPuff(rocco.dimension, rocco.location);
  safe("acercarse", () => rocco.teleport(at, { dimension: player.dimension, facingLocation: player.location }));
  magicPuff(rocco.dimension, rocco.location);
}

// ---------------------------------------------------------------- Roco Cola

const COLA_COOLDOWN = 20 * 60 * 10;

export function colaReady(rocco) {
  return now() - rt(rocco).lastColaGift > COLA_COOLDOWN;
}

/** Rocco se toma una (de su cuenta: no gasta las tuyas). */
export const colaTooSoon = (rocco) => now() - (rt(rocco).lastCola ?? -COLA_COOLDOWN) < COLA_COOLDOWN;

export function drinkCola(rocco) {
  if (busy(rocco)) return false;
  const ticks = play(rocco, "cola_drink");
  const id = setTask(rocco, "cola", ticks);
  rt(rocco).lastCola = now();
  timed(rocco, "cola_drink", [[10, "rocco.cola_open", 0.8], [30, "rocco.cola_drink_1", 0.8], [70, "rocco.cola_ahh_1", 0.8]]);
  system.runTimeout(() => {
    if (stillDoing(rocco, id)) clearTask(rocco);
  }, ticks);
  return true;
}

/** Te convida una Roco Cola (cada tanto, no es una fabrica). */
export function giveCola(rocco, player) {
  if (!colaReady(rocco)) {
    say(rocco, line("cola_cooldown"), "smug");
    return;
  }
  if (busy(rocco)) {
    say(rocco, line("cola_give_wait"), "bored");
    return;
  }
  const ticks = play(rocco, "give_cola");
  const id = setTask(rocco, "give", ticks);
  holdWhile(rocco, SHOWN_COLA);
  rt(rocco).lastColaGift = now();
  say(rocco, line("cola_give"), "cheer");
  system.runTimeout(() => {
    if (!rocco.isValid) return;
    giveToPlayer(player, new ItemStack("rocco:roco_cola", 1));
    sound(rocco, "rocco.cola_clink", 0.8);
    if (stillDoing(rocco, id)) clearTask(rocco);
  }, Math.max(1, Math.round(ticks * 0.6)));
}

// ---------------------------------------------------------------- gestos

function oneShot(rocco, anim, task, face) {
  if (busy(rocco)) return false;
  const ticks = play(rocco, anim);
  const id = setTask(rocco, task, ticks);
  if (face) setFace(rocco, face, ticks);
  system.runTimeout(() => {
    if (stillDoing(rocco, id)) clearTask(rocco);
  }, ticks);
  return true;
}

export function dance(rocco) {
  if (busy(rocco)) return false;
  const anim = chance(0.5) ? "dance_fiesta" : "dance_meneito";
  play(rocco, anim);
  const ticks = 20 * 12;
  rt(rocco).animUntil = now() + ticks;
  const id = setTask(rocco, "dance", ticks);
  setFace(rocco, "hum", ticks);
  sound(rocco, "rocco.hum", 0.7);
  system.runTimeout(() => {
    if (stillDoing(rocco, id)) {
      clearTask(rocco);
      cutAnim(rocco);
    }
  }, ticks);
  return true;
}

export function clap(rocco) {
  return oneShot(rocco, "clap", "clap", "cheer");
}

export function celebrate(rocco) {
  return oneShot(rocco, "celebrate", "celebrate", "cheer");
}

export function wave(rocco) {
  return oneShot(rocco, "wave", "wave", "happy");
}

export function eatFood(rocco, bad, typeId, anim = bad ? "food_eat_bad" : "food_eat") {
  const ok = oneShot(rocco, anim, "eat", bad ? "sad" : "bliss");
  if (ok && typeId) holdWhile(rocco, typeId);
  return ok;
}

/** Muestra el item en su mano hasta que termina la tarea (clearTask lo saca), como en Java. */
function holdWhile(rocco, typeId) {
  rt(rocco).holding = true;
  roccoHolds(rocco, typeId);
}

// ---------------------------------------------------------------- sentarse y dormir

export function sit(rocco) {
  const r = rt(rocco);
  if (r.pose === "sit") return;
  if (r.task || r.scene) return;
  r.pose = "sit";
  play(rocco, "sit_down");
  rocco.triggerEvent("rocco:busy");
}

export function sleep(rocco) {
  const r = rt(rocco);
  if (r.pose === "sleep") return;
  if (r.task || r.scene) return;
  r.pose = "sleep";
  play(rocco, "sleep_start");
  setFace(rocco, "sleep", 0);
  rocco.triggerEvent("rocco:busy");
}

export function standUp(rocco) {
  const r = rt(rocco);
  if (r.pose === "stand") return;
  const wasSleeping = r.pose === "sleep";
  r.pose = "stand";
  play(rocco, wasSleeping ? "wake_up" : "stand_up");
  if (wasSleeping) setFace(rocco, "happy", 0);
  rocco.triggerEvent("rocco:free");
}

/** Lo que se sostiene mientras no hay otra animacion: sentado, dormido o pensando. */
export function poseAnim(rocco) {
  const r = rt(rocco);
  if (r.pose === "sit") return "sit";
  if (r.pose === "sleep") return "sleep";
  if (r.thinkUntil > now()) return "think";
  return null;
}

/**
 * Una orden tuya interrumpe lo que estuviera haciendo por su cuenta (un mate solo, un baile), como en
 * Java. Jugando al truco no: avisa y devuelve false.
 */
export function makeRoom(rocco) {
  const r = rt(rocco);
  if (!comeDown(rocco)) return false;
  if (!interrupt(rocco)) {
    say(rocco, line("cook_already"), "bored");
    return false;
  }
  if (r.lid) closeLid(rocco, true);
  if (r.errand) r.errand.cancel("order");
  return true;
}

/** Acompañandote: de la montura se baja y del agua sale; volando, buceando o en el barquito no puede (lo dice). */
export function comeDown(rocco) {
  const trip = rt(rocco).trip;
  if (!trip) return true;
  if (trip.kind === "ride") hopOff(rocco);
  else if (trip.kind === "surface") endTrip(rocco);
  else {
    say(rocco, line("travel_busy"), "bored");
    return false;
  }
  return true;
}

/** Una orden nueva corta el mate, el asado, el baile... (interruptActivity de Java). Jugando al truco, no: false. */
export function interrupt(rocco) {
  const r = rt(rocco);
  if (r.scene && !dropCooking(rocco)) return false;
  if (r.task) {
    if (r.task === "share") stopShare(rocco, true);
    clearTask(rocco);
    cutAnim(rocco);
  }
  return true;
}

/** Un gesto corto (mostrar la mochila o el equipo nuevo) sin romper una escena ni la ronda de mate. */
export function showOff(rocco, anim) {
  const r = rt(rocco);
  if (r.scene || r.task === "share" || r.pose !== "stand") return false;
  makeRoom(rocco);
  play(rocco, anim);
  return true;
}

/** Rocco deja lo que estaba haciendo (sin tocar las escenas largas, que cierran solas). */
export function stopAll(rocco, { keepErrand = false, keepTrip = false } = {}) {
  const r = rt(rocco);
  if (r.lid) closeLid(rocco, true);
  // Un golpe en pleno vuelo no lo tira: sigue viajando con vos.
  if (r.trip && !keepTrip) endTrip(rocco);
  if (r.task === "share") stopShare(rocco, true);
  if (r.errand && !keepErrand) r.errand.cancel("stop");
  clearTask(rocco);
  cutAnim(rocco);
  standUp(rocco);
}

export { countItem, particle, setData, data };
