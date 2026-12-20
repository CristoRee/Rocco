// Rocco te acompaña cuando no vas caminando (RoccoTravel de Java): vuela a tu derecha si planeas con elytra
// o volas en creativo, flota con su patito, bucea con antiparras, rema en su propio barquito, se sube con
// vos al caballo y se monta en tu lobo si le diste permiso.
//
// Mientras dura no manda el juego sino este modulo: un grupo de componentes le saca las metas y la gravedad
// (data_gen.py, rocco:travel_*) y cada tick se le da el envion justo. Con envion y no con teletransporte,
// porque el cliente suaviza el movimiento de una criatura pero no un teletransporte.
import { ANIMS } from "./gen/anims.js";
import { hold, json, magicPuff, play, rt, say, setFace, setJson, sound, state, data, owner, cutAnim } from "./rocco.js";
import { hasLines, line } from "./offline.js";
import { clearTask, stopAll } from "./activities.js";
import { stopShare } from "./share.js";
import { restoreGoals, spotNear } from "./walk.js";
import { moveTo } from "./cross.js";
import { chance, dist2, now, passable, safe, standable } from "./util.js";

const FLY = { side: 1.5, back: 1, snap: 24 };
const SWIM = { side: 1.2, back: 0.8, snap: 20, near: 1.4, far: 3.2, rest: 2.2, gap: 1.1, still: 0.03 };
const BOAT = { side: 1.6, snap: 12 };
const SURFACE_RANGE = 24;
const SURFACE_MAX_STEP = 0.4;
const RANGE = 64; // para empezar; ya en viaje, si queda lejos aparece a tu lado
const FLOAT_DEPTH = 4.9 / 16; // el agua le queda a la altura del flotador
const SHORE = { reach: 4, climb: 1.55, speed: 0.16, rise: 0.25, near: 1.3, ticks: 80 };
const HORSES = ["minecraft:horse", "minecraft:donkey", "minecraft:mule", "minecraft:skeleton_horse", "minecraft:zombie_horse"];
const WOLF = { range: 6, asked: 16, far: 8, lost: 32, up: 0.844, back: 0.094 };
const TILTS = ["fly_glide", "fly_dive", "fly_boost", "fly_boost_end"];

const KINDS = { fly: "air", float: "surface", swim: "under", boat: "boat", ride: "ride" };
const kindOf = (name) => KINDS[name.split("_")[0]];
// Las de una sola vez y cuantos ticks duran; el resto son bucles.
const ONCE = {
  fly_takeoff: 18, fly_boost_end: 20, fly_land: 15, float_start: 14, float_end: 20, swim_dive: 22, swim_surface: 20,
  boat_enter: 18, boat_exit: 16, ride_horse_mount: 19, ride_horse_jump: 20, ride_horse_dismount: 19, ride_wolf_mount: 18, ride_wolf_dismount: 18,
};
// Los sonidos y las caras de cada animacion, por tick (las de bucle, por vuelta).
const SOUNDS = {
  ride_horse_mount: { 3: ["rocco.step", 0.2], 12: ["rocco.sit_plop", 0.5] }, ride_wolf_mount: { 3: ["rocco.step", 0.2], 12: ["rocco.sit_plop", 0.5] },
  ride_horse_dismount: { 13: ["rocco.step", 0.2] }, ride_wolf_dismount: { 13: ["rocco.step", 0.2] },
  fly_takeoff: { 4: ["rocco.leaf_fwip", 0.7], 8: ["rocco.leaf_grow", 0.7], 10: ["rocco.leaf_flap", 0.5], 13: ["rocco.leaf_flap", 0.5] },
  fly_glide: { loop: 80, 22: ["rocco.leaf_flap", 0.25], 58: ["rocco.leaf_flap", 0.25] },
  fly_land: { 2: ["rocco.leaf_flap", 0.5], 10: ["rocco.leaf_fwip", 0.5] },
  float_start: { 0: ["random.splash", 0.5], 4: ["rocco.duck_squeak", 0.6] }, float_swim: { loop: 8, 0: ["random.swim", 0.3] },
  float_end: { 5: ["rocco.duck_pop", 0.6] }, swim_dive: { 5: ["rocco.duck_pop", 0.6], 17: ["random.splash", 0.4] },
  swim_under: { loop: 50, 20: ["bubble.pop", 0.3] }, swim_under_idle: { loop: 60, 30: ["bubble.pop", 0.3] },
  swim_surface: { 5: ["random.splash", 0.4], 10: ["rocco.duck_pop", 0.5], 12: ["rocco.duck_squeak", 0.6] },
  boat_enter: { 3: ["rocco.duck_pop", 0.6], 4: ["random.splash", 0.4] }, boat_row: { loop: 28, 2: ["random.swim", 0.5], 16: ["random.swim", 0.5] },
  boat_exit: { 8: ["random.splash", 0.4], 12: ["rocco.duck_pop", 0.6] },
};
const UP = { 0: "focus", 7: "cheer", 15: "happy" };
const DOWN = { 0: "happy", 6: "cheer", 16: "happy" };
const LOOKS = {
  ride_horse_mount: UP, ride_wolf_mount: UP, ride_horse_dismount: DOWN, ride_wolf_dismount: DOWN,
  ride_horse_gallop: { loop: 80, 0: "windy", 50: "cheer", 72: "windy" }, ride_horse_jump: { 0: "wow", 15: "cheer" },
  ride_wolf_idle: { loop: 80, 0: "happy", 30: "bliss", 50: "happy" }, ride_wolf_run: { 0: "windy" },
  fly_boost: { loop: 80, 0: "windy" }, fly_boost_end: { 0: "windy", 11: "happy" }, float_start: { 0: "scared", 6: "happy" },
  float_end: { 0: "happy", 8: "dizzy", 18: "happy" }, swim_dive: { 0: "happy", 3: "smug" },
};

// ---------------------------------------------------------------- cuentas

const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const scale = (a, k) => ({ x: a.x * k, y: a.y * k, z: a.z * k });
const length = (a) => Math.hypot(a.x, a.y, a.z);
const flatLength = (a) => Math.hypot(a.x, a.z);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ZERO = { x: 0, y: 0, z: 0 };
const rad = Math.PI / 180;
const forward = (yaw) => ({ x: -Math.sin(yaw * rad), y: 0, z: Math.cos(yaw * rad) });
// Mirando al sur (+Z), la derecha es el oeste (-X).
const right = (yaw) => ({ x: -Math.cos(yaw * rad), y: 0, z: -Math.sin(yaw * rad) });
const yawOf = (v) => Math.atan2(-v.x, v.z) / rad;
const turn = (from, to, most) => from + clamp(((((to - from) % 360) + 540) % 360) - 180, -most, most);

function limit(step, most) {
  const l = length(step);
  return l > most ? scale(step, most / l) : step;
}

/** Le da el envion justo para moverse eso en este tick. */
function push(rocco, step) {
  safe("envion", () => {
    rocco.clearVelocity();
    if (length(step) > 0.0005) rocco.applyImpulse(step);
  });
}

function face(rocco, yaw, pitch = 0) {
  safe("girar", () => rocco.setRotation({ x: 0, y: yaw }));
  const tilt = Math.round(clamp(pitch, -60, 80));
  if (rt(rocco).tilt === tilt) return;
  rt(rocco).tilt = tilt;
  safe("inclinarse", () => rocco.setProperty("rocco:tilt", tilt));
}

/** Se suma lo que se movio quien lo lleva (asi no queda atras) y se corrige hacia su lugar. */
function glideTo(rocco, target, carried, catchUp, snap) {
  const here = rocco.location;
  const gap = sub(target, here);
  if (length(gap) > snap) {
    push(rocco, ZERO);
    safe("alcanzarte", () => rocco.teleport(target));
    return;
  }
  push(rocco, add(carried, scale(sub(gap, carried), catchUp)));
}

// ---------------------------------------------------------------- el agua

const blockAt = (dimension, x, y, z) => safe("bloque", () => dimension.getBlock({ x: Math.floor(x), y: Math.floor(y), z: Math.floor(z) }));
const isWater = (block) => !!block && (block.typeId === "minecraft:water" || block.typeId === "minecraft:flowing_water" || block.isWaterlogged);

function levelOf(block) {
  if (block.isWaterlogged) return 8 / 9;
  const depth = Number(safe("agua", () => block.permutation.getState("liquid_depth")) ?? 0);
  return depth >= 8 ? 1 : (8 - depth) / 9;
}

/** Hasta donde llega el agua en esa columna, empezando por ese punto. undefined si ahi no hay agua. */
function surfaceAbove(dimension, at, most = 24) {
  let block = blockAt(dimension, at.x, at.y, at.z);
  if (!isWater(block)) return undefined;
  for (let i = 0; i < most; i++) {
    const above = blockAt(dimension, at.x, at.y + i + 1, at.z);
    if (!isWater(above)) return block.y + levelOf(block);
    block = above;
  }
  return block.y + 1;
}

/** La altura del agua abierta en esa columna, cerca de la altura dada. */
function openWater(dimension, x, z, nearY) {
  const top = Math.floor(nearY) + 1;
  for (let y = top; y >= top - 3; y--) {
    const block = blockAt(dimension, x, y, z);
    if (!isWater(block)) continue;
    const above = blockAt(dimension, x, y + 1, z);
    return !isWater(above) && passable(above) ? y + levelOf(block) : undefined;
  }
  return undefined;
}

/** Cuanta agua tiene encima de los pies. */
function waterDepth(rocco) {
  const top = surfaceAbove(rocco.dimension, rocco.location, 3);
  return top === undefined ? 0 : Math.max(0, top - rocco.location.y);
}

/** Agua abierta al lado tuyo, para caer o aparecer flotando ahi. */
export function waterSpotNear(player) {
  const { x, y, z } = player.location;
  let best;
  let bestScore = Infinity;
  for (let dx = -3; dx <= 3; dx++) {
    for (let dz = -3; dz <= 3; dz++) {
      const score = dx * dx + dz * dz;
      if (score < 2 || score >= bestScore) continue;
      const at = { x: Math.floor(x) + dx + 0.5, z: Math.floor(z) + dz + 0.5 };
      const top = openWater(player.dimension, at.x, at.z, y + 1);
      if (top === undefined) continue;
      bestScore = score;
      best = { x: at.x, y: top - FLOAT_DEPTH, z: at.z };
    }
  }
  return best;
}

const headUnder = (player) => isWater(blockAt(player.dimension, player.getHeadLocation().x, player.getHeadLocation().y, player.getHeadLocation().z));

// ---------------------------------------------------------------- el viaje

const riddenBy = (entity) => safe("montado", () => entity.getComponent("minecraft:riding")?.entityRidingOn);
const isFlying = (o, ridden) => o.isGliding || (o.isFlying && !o.isOnGround && !ridden);
export const hasTarget = (rocco) => !!rt(rocco).fight;

/** Va con vos si te esta siguiendo, esta libre y en tu mundo. */
function accompanies(rocco, o) {
  const r = rt(rocco);
  return !!o?.isValid && state(rocco) === "active" && data(rocco, "follow", true) && !r.lid && !r.scene && !r.errand && r.pose === "stand"
    && o.dimension.id === rocco.dimension.id && o.getGameMode?.() !== "Spectator" && (o.getComponent("minecraft:health")?.currentValue ?? 1) > 0;
}

const EVENTS = { fly: "rocco:travel_air", boat: "rocco:travel_air", float: "rocco:travel_water", swim: "rocco:travel_water" };
const eventOf = (name) => EVENTS[name.split("_")[0]] ?? (name.startsWith("ride_wolf") ? "rocco:travel_air" : "rocco:travel_horse");

/** Pasa a esa animacion (y a su forma de moverse). */
function go(rocco, name) {
  const r = rt(rocco);
  const before = r.trip;
  const kind = kindOf(name);
  // Lo que estuviera haciendo por su cuenta (un mate, un baile) queda para despues.
  if (!before && r.task) {
    if (r.task === "share") stopShare(rocco, true);
    clearTask(rocco);
  }
  if (!before || eventOf(before.name) !== eventOf(name)) safe("viaje", () => rocco.triggerEvent(eventOf(name)));
  r.trip = { ...before, name, kind, at: now() };
  if (ONCE[name]) play(rocco, name);
  else {
    r.animUntil = 0;
    hold(rocco, name);
  }
  if (!TILTS.includes(name)) face(rocco, rocco.getRotation().y, 0);
}

/** Vuelve a caminar ya mismo. */
export function endTrip(rocco) {
  const r = rt(rocco);
  if (!r.trip) return;
  const riding = r.trip.kind === "ride";
  r.trip = undefined;
  if (riding) unmount(rocco);
  push(rocco, ZERO);
  face(rocco, rocco.getRotation().y, 0);
  cutAnim(rocco);
  safe("viaje", () => rocco.triggerEvent("rocco:travel_end"));
  restoreGoals(rocco);
}

/** Al abrir el mundo no sabe que estaba de viaje: lo baja y lo deja caminando. */
export function forgetTrip(rocco) {
  unmount(rocco);
  safe("viaje", () => {
    rocco.triggerEvent("rocco:travel_end");
    rocco.setProperty("rocco:tilt", 0);
  });
}

/** Lo que se ve si no hay otra animacion: la del viaje, o el patito si esta en el agua por un trabajo. */
export function tripAnim(rocco) {
  const r = rt(rocco);
  if (r.trip) return r.trip.name;
  if (!r.wet) return undefined;
  const v = safe("velocidad", () => rocco.getVelocity()) ?? ZERO;
  return flatLength(v) > 0.03 ? "float_swim" : "float_idle";
}

/** Algunos comentarios, cada tanto (react de Java: 2 minutos entre uno y otro, y no siempre). */
function react(rocco, category) {
  const r = rt(rocco);
  r.reacted ??= {};
  if (now() - (r.reacted[category] ?? -9999) < 2400 || !chance(0.6) || !hasLines(category)) return;
  r.reacted[category] = now();
  say(rocco, line(category), category === "react_fly" || category === "react_boat" ? "cheer" : "happy");
}

export function tickTravel(rocco, t) {
  const r = rt(rocco);
  const o = owner(rocco);
  const last = r.ownerLast;
  r.ownerLast = o?.isValid ? { ...o.location } : undefined;
  // Lo que se movio el jugador desde el tick anterior. Un teletransporte no cuenta.
  let step = last && r.ownerLast ? sub(r.ownerLast, last) : ZERO;
  if (length(step) > 6) step = ZERO;

  if (!r.trip) {
    if (t % 4 === 0) {
      r.wet = rocco.isInWater && waterDepth(rocco) > 0.5;
      start(rocco, o, t);
    }
    return;
  }
  const trip = r.trip;
  const tick = t - trip.at;
  cues(rocco, trip.name, tick);
  // Un trabajo, una escena o una pelea se hacen con los pies en la tierra (o nadando como siempre).
  if (trip.kind !== "ride" && (r.errand || r.scene || (trip.kind === "surface" && hasTarget(rocco)))) {
    endTrip(rocco);
    return;
  }
  if (trip.kind === "air") air(rocco, o, step, trip, tick);
  else if (trip.kind === "surface") surface(rocco, o, step, trip, tick);
  else if (trip.kind === "under") under(rocco, o, step, trip, tick);
  else if (trip.kind === "boat") boat(rocco, o, trip, tick);
  else ride(rocco, o, trip, tick);
}

function cues(rocco, name, tick) {
  const heard = SOUNDS[name];
  const cue = heard?.[heard.loop ? tick % heard.loop : tick];
  if (cue) sound(rocco, cue[0], cue[1], 0.9 + Math.random() * 0.2);
  const looks = LOOKS[name];
  const look = looks?.[looks.loop ? tick % looks.loop : tick];
  if (look) setFace(rocco, look, 100);
}

const over = (trip, tick) => tick >= (ONCE[trip.name] ?? 0);

// ---------------------------------------------------------------- caminando: ve si tiene que salir de viaje

function start(rocco, o, t) {
  const r = rt(rocco);
  if (r.scene || r.errand || r.lid) return;
  const near = accompanies(rocco, o) && dist2(rocco.location, o.location) < RANGE * RANGE;
  if (near) {
    const ridden = riddenBy(o);
    if (mountHorse(rocco, o, ridden)) return;
    if (mountWolf(rocco, o)) return;
    if (isFlying(o, ridden)) {
      takeOff(rocco);
      return;
    }
    if (enterBoat(rocco, o, ridden)) return;
  }
  if (state(rocco) === "active" && r.wet && !hasTarget(rocco)) {
    // Cayo al agua tomando mate, bailando o sentado: deja eso y flota, como en Java.
    if (r.task || r.pose !== "stand") stopAll(rocco);
    go(rocco, "float_start");
    if (o?.isInWater) react(rocco, "react_float");
  }
}

function takeOff(rocco) {
  go(rocco, "fly_takeoff");
  react(rocco, "react_fly");
}

// ---------------------------------------------------------------- volando

function air(rocco, o, step, trip, tick) {
  if (trip.name === "fly_land") {
    land(rocco, trip, tick);
    return;
  }
  // Te fuiste a otro lado o le dijiste que espere: baja donde esta.
  if (!accompanies(rocco, o)) {
    endTrip(rocco);
    return;
  }
  const ridden = riddenBy(o);
  trip.down = isFlying(o, ridden) ? 0 : (trip.down ?? 0) + 1;
  if (trip.down >= 3 && (o.isOnGround || o.isInWater || ridden)) {
    const water = o.isInWater ? waterSpotNear(o) : undefined;
    if (water) {
      safe("caer al agua", () => rocco.teleport(water));
      go(rocco, "float_start");
      return;
    }
    go(rocco, "fly_land");
    rt(rocco).trip.landing = spotNear(o);
    return;
  }
  const taking = trip.name === "fly_takeoff";
  if (!taking || over(trip, tick)) {
    const next = flightStyle(o, step, trip, tick);
    if (next !== trip.name) go(rocco, next);
  }
  // A tu derecha y un poco atras, a tu altura, mirando para donde miras.
  const look = o.getRotation();
  const target = sub(add(o.location, scale(right(look.y), FLY.side)), scale(o.getViewDirection(), FLY.back));
  glideTo(rocco, target, step, taking ? 0.18 : 0.3, FLY.snap);
  face(rocco, look.y, TILTS.includes(rt(rocco).trip.name) ? look.x : 0);
}

/** Cohete, picada o planeo, con un poco de margen para que no titile entre una y otra. */
function flightStyle(o, step, trip, tick) {
  const rocket = (step.y > -0.3 && length(step) > 1.9) || (o.isGliding && !!safe("cohete", () =>
    o.dimension.getEntities({ type: "minecraft:fireworks_rocket", location: o.location, maxDistance: 2 })[0]));
  if (rocket) return "fly_boost";
  if (trip.name === "fly_boost") return "fly_boost_end";
  if (trip.name === "fly_boost_end" && !over(trip, tick)) return trip.name;
  const pitch = o.getRotation().x;
  const diving = trip.name === "fly_dive" ? step.y < -0.35 || pitch > 25 : step.y < -0.5 || pitch > 35;
  return diving ? "fly_dive" : "fly_glide";
}

/** Se endereza y baja hasta el lugar elegido en lo que dura la animacion. */
function land(rocco, trip, tick) {
  const left = ONCE.fly_land - tick;
  const gap = sub(trip.landing ?? rocco.location, rocco.location);
  if (left > 0 && length(gap) < 16) {
    push(rocco, scale(gap, 1 / left));
    return;
  }
  if (trip.landing) safe("aterrizar", () => rocco.teleport(trip.landing));
  endTrip(rocco);
}

// ---------------------------------------------------------------- flotando

/** Lo que tiene que subir o bajar para que el agua le quede en la cintura. */
function buoyancy(rocco) {
  if (!rocco.isInWater) return -0.12;
  return clamp((waterDepth(rocco) - FLOAT_DEPTH) * 0.25, -0.08, 0.08);
}

function surface(rocco, o, step, trip, tick) {
  // Con la tapa abierta se queda flotando en el lugar. Abrirla y cerrarla le cambia las metas: se las volvemos a sacar.
  if (rt(rocco).lid) {
    push(rocco, { x: 0, y: buoyancy(rocco), z: 0 });
    trip.opened = true;
    return;
  }
  if (trip.opened) {
    trip.opened = false;
    safe("viaje", () => rocco.triggerEvent(eventOf(trip.name)));
  }
  if (trip.name === "float_end") {
    // Se sacude el agua como un perrito, quieto en el lugar. Si salio en el aire, primero cae.
    push(rocco, { x: 0, y: rocco.isOnGround ? -0.02 : -0.2, z: 0 });
    if (over(trip, tick)) endTrip(rocco);
    return;
  }
  if (trip.shore) {
    climbOut(rocco, trip);
    return;
  }
  // Salio del agua (o hace pie): se desinfla el patito.
  const depth = waterDepth(rocco);
  trip.dry = !rocco.isInWater || (rocco.isOnGround && depth < 0.35) ? (trip.dry ?? 0) + 1 : 0;
  if (trip.dry >= 4) {
    if (trip.name === "float_start") endTrip(rocco);
    else go(rocco, "float_end");
    return;
  }
  if (trip.name === "float_start") {
    push(rocco, { x: 0, y: buoyancy(rocco), z: 0 });
    if (over(trip, tick)) go(rocco, "float_idle");
    return;
  }
  let move = ZERO;
  if (accompanies(rocco, o)) {
    const ridden = riddenBy(o);
    const d2 = dist2(rocco.location, o.location);
    if (d2 < RANGE * RANGE && isFlying(o, ridden)) {
      takeOff(rocco);
      return;
    }
    if (d2 < RANGE * RANGE && enterBoat(rocco, o, ridden)) return;
    if (o.isInWater && d2 < 16 * 16 && headUnder(o)) {
      go(rocco, "swim_dive");
      react(rocco, "react_dive");
      return;
    }
    if (d2 > SURFACE_RANGE * SURFACE_RANGE) {
      bring(rocco, o);
      return;
    }
    if (!o.isInWater && !ridden && tick % 5 === 0) {
      const shore = findShore(rocco, o.location);
      if (shore) {
        trip.shore = shore;
        trip.shoreAt = now();
        return;
      }
      // Ni orilla a mano ni te mojaste: nada hacia vos y, si hay para rato, aparece al lado.
      if (d2 > 12 * 12) {
        bring(rocco, o);
        return;
      }
    }
    move = o.isInWater && !ridden ? alongside(rocco, o, step) : o.isInWater || ridden ? ZERO : towards(rocco, o);
  }
  push(rocco, { x: move.x, y: buoyancy(rocco), z: move.z });
  const moving = flatLength(move) > 0.025;
  trip.calm = moving ? 8 : (trip.calm ?? 0) - 1;
  const wanted = trip.calm > 0 ? "float_swim" : "float_idle";
  if (wanted !== trip.name) go(rocco, wanted);
}

function towards(rocco, o) {
  const gap = sub(o.location, rocco.location);
  const d = flatLength(gap);
  if (d < 1.5) return ZERO;
  face(rocco, turn(rocco.getRotation().y, yawOf(gap), 12));
  return scale({ x: gap.x, y: 0, z: gap.z }, SHORE.speed / d);
}

/** Aparece a tu lado: flotando si estas en el agua, parado si no. */
function bring(rocco, o) {
  const at = (o.isInWater ? waterSpotNear(o) : undefined) ?? spotNear(o);
  magicPuff(rocco.dimension, rocco.location);
  moveTo(rocco, o.dimension, at, () => magicPuff(o.dimension, at));
}

/** Nadando con vos va a tu ritmo, a un costado; quieto, te deja lugar. */
function alongside(rocco, o, ownerStep) {
  const here = rocco.location;
  const flat = { x: ownerStep.x, y: 0, z: ownerStep.z };
  const from = { x: here.x - o.location.x, y: 0, z: here.z - o.location.z };
  const distance = length(from);
  const away = distance > 0.01 ? scale(from, 1 / distance) : right(o.getRotation().y);
  let step = ZERO;
  if (length(flat) > SWIM.still) {
    const yaw = yawOf(flat);
    const target = sub(add(o.location, scale(right(yaw), SWIM.side)), scale(forward(yaw), SWIM.back));
    step = add(flat, scale({ x: target.x - here.x - flat.x, y: 0, z: target.z - here.z - flat.z }, 0.15));
  } else if (distance < SWIM.near) step = scale(away, (SWIM.near - distance) * 0.2);
  else if (distance > SWIM.far) step = scale(away, -(distance - SWIM.rest) * 0.12);
  // Nunca se te mete encima.
  const after = { x: from.x + step.x - flat.x, y: 0, z: from.z + step.z - flat.z };
  const gap = length(after);
  if (gap < SWIM.gap) step = add(step, scale(gap > 0.01 ? scale(after, 1 / gap) : away, SWIM.gap - gap));
  step = limit(step, SURFACE_MAX_STEP);
  face(rocco, turn(rocco.getRotation().y, yawOf(length(step) > 0.05 ? step : scale(from, -1)), 12));
  return step;
}

// ---------------------------------------------------------------- saliendo del agua

const HARMFUL = /fire|magma|cactus|sweet_berry|campfire|lava/;

/** El mejor lugar de la orilla al alcance: firme, seguro y mas cerca tuyo que el agua donde esta. */
function findShore(rocco, goal) {
  const here = rocco.location;
  const now2 = dist2(here, goal);
  let best;
  let bestScore = Infinity;
  for (let dx = -SHORE.reach; dx <= SHORE.reach; dx++) {
    for (let dz = -SHORE.reach; dz <= SHORE.reach; dz++) {
      for (let dy = 1; dy >= -1; dy--) {
        const x = Math.floor(here.x) + dx;
        const y = Math.floor(here.y) + dy;
        const z = Math.floor(here.z) + dz;
        const ground = blockAt(rocco.dimension, x, y, z);
        if (!standable(ground) || HARMFUL.test(ground.typeId)) continue;
        const feet = blockAt(rocco.dimension, x, y + 1, z);
        if (!passable(feet) || isWater(feet) || HARMFUL.test(feet.typeId) || !passable(blockAt(rocco.dimension, x, y + 2, z))) continue;
        const spot = { x: x + 0.5, y: y + 1, z: z + 0.5 };
        const climb = spot.y - here.y;
        if (climb > SHORE.climb || climb < -0.6 || dist2(spot, goal) >= now2 - 0.25) continue;
        const score = (spot.x - here.x) ** 2 + (spot.z - here.z) ** 2 + Math.sqrt(dist2(spot, goal)) * 0.3;
        if (score < bestScore) {
          bestScore = score;
          best = spot;
        }
        break;
      }
    }
  }
  return best;
}

/** Nada hasta el borde y ahi se trepa de un saltito. El patito se desinfla recien arriba. */
function climbOut(rocco, trip) {
  const here = rocco.location;
  const spot = trip.shore;
  const flat = Math.hypot(spot.x - here.x, spot.z - here.z);
  const late = now() - trip.shoreAt > SHORE.ticks;
  if (late || (flat < 0.35 && here.y >= spot.y - 0.1)) {
    trip.shore = undefined;
    if (late) safe("salir del agua", () => rocco.teleport(spot));
    push(rocco, ZERO);
    go(rocco, "float_end");
    return;
  }
  if (trip.name !== "float_swim") go(rocco, "float_swim");
  const speed = flat > 0.01 ? Math.min(SHORE.speed, flat) / flat : 0;
  const high = here.y >= spot.y + 0.02;
  const y = high ? -0.02 : flat < SHORE.near ? Math.min(SHORE.rise, spot.y + 0.06 - here.y) : buoyancy(rocco);
  // Hasta que no paso el borde no avanza del todo: si no, se queda empujando la pared.
  const ahead = high || flat >= SHORE.near ? 1 : 0.35;
  push(rocco, { x: (spot.x - here.x) * speed * ahead, y, z: (spot.z - here.z) * speed * ahead });
  if (flat > 0.1) face(rocco, turn(rocco.getRotation().y, yawOf(sub(spot, here)), 20));
}

// ---------------------------------------------------------------- buceando

function under(rocco, o, step, trip, tick) {
  if (trip.name === "swim_dive") {
    // Primero toma aire y se pone las antiparras; recien despues se sumerge.
    if (tick < 12 || !o?.isValid) push(rocco, { x: 0, y: buoyancy(rocco), z: 0 });
    else steerUnder(rocco, o, step, 0.1);
    if (over(trip, tick)) go(rocco, "swim_under_idle");
    return;
  }
  if (trip.name === "swim_surface") {
    const top = surfaceAbove(rocco.dimension, rocco.location);
    push(rocco, { x: 0, y: top === undefined ? 0 : clamp(top - FLOAT_DEPTH - rocco.location.y, -0.12, 0.12), z: 0 });
    if (over(trip, tick)) {
      if (rocco.isInWater) go(rocco, "float_idle");
      else endTrip(rocco);
    }
    return;
  }
  if (!rocco.isInWater) {
    endTrip(rocco);
    return;
  }
  // Saliste a respirar: sube con vos, sin apurarse por medio segundo.
  const diving = accompanies(rocco, o) && o.isInWater && headUnder(o);
  trip.up = diving ? 0 : (trip.up ?? 0) + 1;
  if (trip.up >= 10 || !o?.isValid) {
    go(rocco, "swim_surface");
    return;
  }
  const moving = flatLength(steerUnder(rocco, o, step, 0.15)) > 0.04;
  trip.calm = moving ? 8 : (trip.calm ?? 0) - 1;
  const wanted = trip.calm > 0 ? "swim_under" : "swim_under_idle";
  if (wanted !== trip.name) go(rocco, wanted);
}

function steerUnder(rocco, o, ownerStep, catchUp) {
  const yaw = o.getRotation().y;
  const target = sub(add(o.location, scale(right(yaw), SWIM.side)), scale(forward(yaw), SWIM.back));
  const gap = sub(target, rocco.location);
  let move = ZERO;
  if (length(gap) > SWIM.snap) safe("alcanzarte", () => rocco.tryTeleport(target, { checkForBlocks: true }));
  else {
    move = limit(add(ownerStep, scale(sub(gap, ownerStep), catchUp)), 0.45);
    // Aca choca con las paredes, a diferencia de cuando vuela.
    push(rocco, move);
  }
  face(rocco, yaw);
  return move;
}

// ---------------------------------------------------------------- en el barquito

const isBoat = (entity) => !!entity && /^minecraft:(chest_)?boat$/.test(entity.typeId);

/** Al costado de tu bote, en el agua: prueba la derecha, la izquierda y atras, sin cambiar a cada rato. */
function boatSpot(rocco, o, vessel) {
  const r = rt(rocco);
  const yaw = r.boatYaw ?? o.getRotation().y;
  const at = vessel.location;
  const options = [add(at, scale(right(yaw), BOAT.side)), sub(at, scale(right(yaw), BOAT.side)), sub(at, scale(forward(yaw), 2.4))];
  for (let i = 0; i < options.length; i++) {
    const index = ((r.boatSide ?? 0) + i) % options.length;
    const top = openWater(rocco.dimension, options[index].x, options[index].z, at.y);
    if (top === undefined) continue;
    r.boatSide = index;
    return { x: options[index].x, y: top, z: options[index].z };
  }
  return undefined;
}

function enterBoat(rocco, o, vessel) {
  if (!isBoat(vessel)) return false;
  rt(rocco).boatYaw = undefined;
  const spot = boatSpot(rocco, o, vessel);
  if (!spot) return false;
  go(rocco, "boat_enter");
  rt(rocco).trip.boatLast = { ...vessel.location };
  // El barquito aparece de golpe debajo suyo: si estaba en la orilla, salta directo a el.
  safe("subir al barquito", () => rocco.teleport(spot));
  react(rocco, "react_boat");
  return true;
}

function boat(rocco, o, trip, tick) {
  const r = rt(rocco);
  if (trip.name === "boat_exit") {
    push(rocco, ZERO);
    if (over(trip, tick)) endTrip(rocco);
    return;
  }
  const vessel = accompanies(rocco, o) ? riddenBy(o) : undefined;
  if (!isBoat(vessel)) {
    go(rocco, "boat_exit");
    return;
  }
  const moved = sub(vessel.location, trip.boatLast ?? vessel.location);
  trip.boatLast = { ...vessel.location };
  // Para donde va el bote: si avanza, para donde avanza; parado, como venia.
  if (flatLength(moved) > 0.05) r.boatYaw = r.boatYaw === undefined ? yawOf(moved) : turn(r.boatYaw, yawOf(moved), 12);
  const spot = boatSpot(rocco, o, vessel);
  if (!spot) {
    // El bote salio del agua (lo arrastras por tierra o hielo): se baja.
    trip.lost = (trip.lost ?? 0) + 1;
    push(rocco, ZERO);
    if (trip.lost >= 10) go(rocco, "boat_exit");
    return;
  }
  trip.lost = 0;
  glideTo(rocco, spot, moved, 0.35, BOAT.snap);
  face(rocco, r.boatYaw ?? o.getRotation().y);
  if (trip.name === "boat_enter" && !over(trip, tick)) return;
  trip.calm = flatLength(moved) > 0.04 ? 8 : (trip.calm ?? 0) - 1;
  const wanted = trip.calm > 0 ? "boat_row" : "boat_idle";
  if (wanted !== trip.name) go(rocco, wanted);
}

// ---------------------------------------------------------------- a caballo y en el lobo

// El caballo tiene un solo asiento (el tuyo). Los hombros del jugador tienen dos, para los loros: Rocco va en
// uno y el modelo se corre hasta el lomo (client_gen.py, rocco:mount). El lobo tiene el de los zombis bebe.
function climb(rocco, vehicle, name, mount) {
  go(rocco, name);
  const r = rt(rocco);
  r.trip.vehicleId = vehicle.id;
  r.trip.last = undefined;
  safe("montar", () => rocco.setProperty("rocco:mount", mount));
}

function seated(rocco, seat) {
  if (riddenBy(rocco)?.id === seat.id) return true;
  // Recien al tick siguiente del cambio de grupo el juego lo acepta como pasajero.
  return safe("montar", () => seat.getComponent("minecraft:rideable")?.addRider(rocco)) === true;
}

function unmount(rocco) {
  safe("bajarse", () => {
    const seat = riddenBy(rocco);
    if (seat) seat.getComponent("minecraft:rideable")?.ejectRider(rocco);
    rocco.setProperty("rocco:mount", 0);
  });
}

function mountHorse(rocco, o, ridden) {
  const r = rt(rocco);
  if (!ridden || !HORSES.includes(ridden.typeId) || !ridden.getComponent("minecraft:is_saddled")) {
    r.horseWait = 0;
    r.offHorse = false;
    return false;
  }
  if (r.offHorse) return false;
  // Lo normal es que te alcance caminando; si te vas al galope, a los 3 segundos salta igual.
  r.horseWait = (r.horseWait ?? 0) + 4;
  if (dist2(rocco.location, ridden.location) > 2.5 * 2.5 && r.horseWait < 60) return false;
  r.horseWait = 0;
  climb(rocco, ridden, "ride_horse_mount", 1);
  return true;
}

const wolvesOf = (rocco) => json(rocco, "wolves", []);

/** Le das (o le sacas) permiso para subirse a ese lobo tuyo. */
export function toggleWolf(rocco, wolf) {
  const list = wolvesOf(rocco);
  const had = list.includes(wolf.id);
  setJson(rocco, "wolves", had ? list.filter((id) => id !== wolf.id) : [...list, wolf.id].slice(-20));
  return !had;
}

function nearestWolf(rocco, range) {
  const allowed = wolvesOf(rocco);
  if (!allowed.length) return undefined;
  // A un complemento no se le dice si el lobo esta sentado: se da cuenta cuando no arranca.
  const lazy = rt(rocco).lazyWolf;
  const found = safe("lobos", () => rocco.dimension.getEntities({ type: "minecraft:wolf", location: rocco.location, maxDistance: range, closest: 20 })) ?? [];
  return found.find((w) => allowed.includes(w.id) && !(lazy?.id === w.id && now() < lazy.until) && wolfFree(w) && !safe("lobo", () => w.getComponent("minecraft:rideable")?.getRiders().length));
}

const wolfFree = (w) => w.isValid && !w.getComponent("minecraft:is_baby") && !w.isInWater && !safe("lobo", () => w.target);

/** Se sube si te alejaste, o si se lo pediste. */
function mountWolf(rocco, o) {
  const r = rt(rocco);
  if (!r.wolfAsked && (now() % 12 || dist2(rocco.location, o.location) < WOLF.far * WOLF.far)) return false;
  const wolf = nearestWolf(rocco, r.wolfAsked ? WOLF.asked : WOLF.range);
  r.wolfAsked = false;
  if (!wolf) return false;
  climb(rocco, wolf, "ride_wolf_mount", 2);
  return true;
}

/** "Subite al lobo". false si no hay ninguno con permiso cerca. */
export function askForWolf(rocco) {
  rt(rocco).lazyWolf = undefined;
  if (!nearestWolf(rocco, WOLF.asked)) return false;
  rt(rocco).wolfAsked = true;
  return true;
}

/** "Bajate". false si no esta montado en nada. */
export function askDown(rocco) {
  const r = rt(rocco);
  if (r.trip?.kind !== "ride") return false;
  r.trip.down = true;
  return true;
}

/** Le pediste algo que se hace en el piso: se baja ya mismo (y no se vuelve a subir solo). */
export function hopOff(rocco) {
  const r = rt(rocco);
  if (r.trip?.kind !== "ride") return;
  stepOff(rocco, r.trip.name.startsWith("ride_wolf"));
}

function stepOff(rocco, onWolf) {
  const o = owner(rocco);
  const from = { ...rocco.location };
  if (!onWolf) rt(rocco).offHorse = true;
  endTrip(rocco);
  const at = !onWolf && o?.isValid ? spotNear(o) : undefined;
  safe("bajarse", () => rocco.teleport(at ?? from));
}

function ride(rocco, o, trip, tick) {
  const onWolf = trip.name.startsWith("ride_wolf");
  const vehicle = safe("monta", () => (onWolf ? nearById(rocco, trip.vehicleId) : riddenBy(o)));
  if (trip.name.endsWith("_dismount")) {
    if (over(trip, tick) || !vehicle?.isValid) stepOff(rocco, onWolf);
    return;
  }
  const keeps = vehicle?.isValid && vehicle.id === trip.vehicleId && accompanies(rocco, o)
    && (!onWolf || (wolfFree(vehicle) && dist2(vehicle.location, o.location) < WOLF.lost * WOLF.lost));
  if (!vehicle?.isValid || !keeps || trip.down) {
    if (trip.down) rt(rocco).offHorse = !onWolf;
    if (vehicle?.isValid && vehicle.id === trip.vehicleId) go(rocco, onWolf ? "ride_wolf_dismount" : "ride_horse_dismount");
    else stepOff(rocco, onWolf);
    return;
  }
  if (tick >= 1 && !onWolf && !seated(rocco, o)) {
    trip.refused = (trip.refused ?? 0) + 1;
    if (trip.refused > 20) stepOff(rocco, onWolf);
    return;
  }
  trip.refused = 0;
  // Para donde va la montura: el dibujo se corre hasta el lomo con su propio giro.
  face(rocco, vehicle.getRotation().y);
  // La velocidad sale de cuanto se movio la montura.
  const moved = sub(vehicle.location, trip.last ?? vehicle.location);
  trip.last = { ...vehicle.location };
  if (onWolf) {
    // El juego le saca el asiento al lobo cuando lo domas: va pegado al lomo, como cuando vuela.
    glideTo(rocco, onBack(vehicle), moved, 0.5, 1.2);
    const left = flatLength(moved) < 0.02 && dist2(vehicle.location, o.location) > WOLF.far * WOLF.far;
    trip.still = left ? (trip.still ?? 0) + 1 : 0;
    if (trip.still > 100) {
      rt(rocco).lazyWolf = { id: vehicle.id, until: now() + 1200 };
      trip.down = true;
    }
  }
  if (ONCE[trip.name] && !over(trip, tick)) return;
  const speed = flatLength(moved);
  let next;
  if (onWolf) next = speed > 0.12 ? "ride_wolf_run" : speed > 0.02 ? "ride_wolf_walk" : "ride_wolf_idle";
  else if (moved.y > 0.25) next = "ride_horse_jump";
  else next = speed > 0.15 ? "ride_horse_gallop" : speed > 0.02 ? "ride_horse_walk" : "ride_horse_idle";
  // Con un poco de margen, para que no titile entre una y otra.
  trip.change = next === trip.name ? 0 : (trip.change ?? 0) + 1;
  if (next !== trip.name && (trip.change >= 5 || ONCE[trip.name] || next === "ride_horse_jump")) {
    trip.change = 0;
    go(rocco, next);
  }
}

/** El lomo del lobo, donde lo sienta Java. */
function onBack(wolf) {
  const yaw = wolf.getRotation().y * Math.PI / 180;
  const at = wolf.location;
  return { x: at.x + Math.sin(yaw) * WOLF.back, y: at.y + WOLF.up, z: at.z - Math.cos(yaw) * WOLF.back };
}

function nearById(rocco, id) {
  return rocco.dimension.getEntities({ type: "minecraft:wolf", location: rocco.location, maxDistance: 16 }).find((w) => w.id === id);
}

// Que no falte ninguna en el paquete: se nota al cargar y no en pleno vuelo.
for (const name of [...Object.keys(ONCE), "fly_glide", "fly_dive", "fly_boost", "float_idle", "float_swim", "swim_under", "swim_under_idle", "boat_row"]) {
  if (!ANIMS[name]) console.warn("[Rocco] falta la animacion " + name);
}
