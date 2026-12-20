// Caminar hasta un lugar. Bedrock no deja mandar a una criatura a una coordenada, asi que Rocco "persigue"
// un marcador invisible (rocco:meta_N, ver data_gen.py) con el buscador de caminos del juego: abre puertas,
// sube escalones y rodea paredes. Si no hay camino, aparece al lado con su puff (es magico).
import { rt, allRoccos, data, state, sound, magicPuff } from "./rocco.js";
import { dist2, now, passable, safe, standable } from "./util.js";
import { blockAt } from "./storage.js";
import { targetsOf } from "./combat.js";

const SLOTS = 4;

/** Desde aca camina solo a donde le digamos: ni te sigue, ni pasea, ni sale a cazar. */
export function beginWalk(rocco) {
  const r = rt(rocco);
  if (r.walk === undefined) {
    const used = new Set(allRoccos().filter((o) => o.id !== rocco.id).map((o) => rt(o).walk));
    let n = 0;
    while (n < SLOTS - 1 && used.has(n)) n++;
    r.walk = n;
  }
  safe("caminar", () => rocco.triggerEvent("rocco:walk_" + r.walk));
}

export function endWalk(rocco) {
  const r = rt(rocco);
  if (r.walk === undefined) return;
  halt(rocco);
  r.walk = undefined;
  if (!rocco.isValid) return;
  restoreGoals(rocco);
}

/** Vuelve a lo suyo: seguirte o quedarse, y a quien puede atacar. */
export function restoreGoals(rocco) {
  safe("metas", () => {
    rocco.triggerEvent("rocco:walk_end");
    if (state(rocco) !== "active") return;
    rocco.triggerEvent("rocco:free");
    rocco.triggerEvent(data(rocco, "follow", true) ? "rocco:follow" : "rocco:stay");
    rocco.triggerEvent(targetsOf(rocco) & 1 ? "rocco:hunt_on" : "rocco:hunt_off");
  });
}

/** Se queda donde esta. */
export function halt(rocco) {
  const r = rt(rocco);
  if (r.marker?.isValid) safe("marcador", () => r.marker.remove());
  r.marker = undefined;
}

function chase(rocco, at) {
  const r = rt(rocco);
  if (r.marker?.isValid) {
    safe("marcador", () => r.marker.teleport(at));
    return;
  }
  r.marker = safe("marcador", () => rocco.dimension.spawnEntity("rocco:meta_" + (r.walk ?? 0), at));
}

function freeSpot(dimension, at) {
  return passable(blockAt(dimension, at)) && passable(blockAt(dimension, { x: at.x, y: at.y + 1, z: at.z }))
    && standable(blockAt(dimension, { x: at.x, y: at.y - 1, z: at.z }));
}

/** Donde pararse para trabajar en ese bloque: ahi mismo si se puede, o al lado (el mas cercano a Rocco). */
export function standSpot(rocco, target) {
  const base = { x: Math.floor(target.x), y: Math.floor(target.y), z: Math.floor(target.z) };
  if (freeSpot(rocco.dimension, base)) return { x: base.x + 0.5, y: base.y, z: base.z + 0.5 };
  let best;
  let bestScore = Infinity;
  for (let dy = 1; dy >= -2; dy--) {
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        if (!dx && !dz) continue;
        const at = { x: base.x + dx, y: base.y + dy, z: base.z + dz };
        const score = (Math.abs(dx) + Math.abs(dz) + Math.abs(dy)) * 6 + Math.sqrt(dist2(at, rocco.location));
        if (score >= bestScore || !freeSpot(rocco.dimension, at)) continue;
        bestScore = score;
        best = { x: at.x + 0.5, y: at.y, z: at.z + 0.5 };
      }
    }
  }
  return best;
}

const OFFSETS = [[2, 0], [0, 2], [-2, 0], [0, -2], [3, 2], [-3, 2], [3, -2], [-3, -2]];

/** Un lugar firme para aparecer al lado del jugador. undefined si no hay ninguno. */
export function firmSpotNear(player) {
  const base = player.location;
  for (const [dx, dz] of OFFSETS) {
    const x = Math.floor(base.x) + dx;
    const z = Math.floor(base.z) + dz;
    for (let dy = 2; dy >= -3; dy--) {
      const y = Math.floor(base.y) + dy;
      if (freeSpot(player.dimension, { x, y, z })) return { x: x + 0.5, y, z: z + 0.5 };
    }
  }
  return undefined;
}

/** Lo mismo, pero si no hay donde pararse, al lado igual. */
export function spotNear(player) {
  const { x, y, z } = player.location;
  return firmSpotNear(player) ?? { x: x + 1.5, y, z };
}

function near(rocco, at, range) {
  const l = rocco.location;
  return Math.hypot(l.x - at.x, l.z - at.z) <= range && Math.abs(l.y - at.y) <= 2.6;
}

export function puff(rocco) {
  magicPuff(rocco.dimension, rocco.location);
}

const STUCK_TICKS = 60;

/**
 * Paso a paso hasta 'target' (un bloque, o algo con .location que se puede mover). Devuelve true si llego.
 * Sin 'blink', si no hay camino se rinde.
 */
export function* goTo(rocco, target, range = 1.9, { blink = true, seconds = 25 } = {}) {
  const moving = target.location !== undefined;
  const aim = () => (moving ? target.location : { x: Math.floor(target.x) + 0.5, y: Math.floor(target.y), z: Math.floor(target.z) + 0.5 });
  const alive = () => !moving || target.isValid;
  if (!alive()) return false;
  if (near(rocco, aim(), range)) return true;
  let spot = moving ? undefined : standSpot(rocco, target);
  let best = Infinity;
  let progressAt = now();
  const deadline = now() + seconds * 20;
  try {
    for (let i = 0; ; i++) {
      if (!alive()) return false;
      const at = aim();
      if (near(rocco, at, range) || (spot && near(rocco, spot, 0.7))) return true;
      if (i % 10 === 0) chase(rocco, spot ?? at);
      const d = Math.sqrt(dist2(rocco.location, spot ?? at));
      if (d < best - 0.4) {
        best = d;
        progressAt = now();
      }
      if (now() - progressAt > STUCK_TICKS || now() > deadline) {
        if (!blink) return false;
        spot = standSpot(rocco, at);
        if (!spot) return false;
        puff(rocco);
        const to = spot;
        if (safe("aparecer", () => rocco.tryTeleport(to, { facingLocation: at })) !== true) return false;
        sound(rocco, "rocco.magic_burst", 0.4);
        puff(rocco);
        yield;
        return true;
      }
      yield;
    }
  } finally {
    halt(rocco);
  }
}

/** Se da vuelta para mirar ese punto. */
export function lookTo(rocco, at) {
  const l = rocco.location;
  const dx = at.x - l.x;
  const dz = at.z - l.z;
  if (Math.hypot(dx, dz) < 0.2) return;
  safe("mirar", () => rocco.setRotation({ x: 0, y: (Math.atan2(-dx, dz) * 180) / Math.PI }));
}
