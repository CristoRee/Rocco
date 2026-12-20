// Cuando lo derrotan (RoccoLife de Java): se cae, suelta lo que llevaba (salvo con el poder del cofre de
// ender), a los 15 segundos aparece enterradito cerca tuyo y lo desenterras con un toque. Si no, a los 5
// minutos su tumba se muda a tu punto de reaparicion.
import { system, world } from "@minecraft/server";
import {
  rt, play, say, setFace, owner, ownerId, roccoOf, state, setState, setData, data, sound, particle, cutAnim, displayName,
} from "./rocco.js";
import { line } from "./offline.js";
import { choice, dist2, now, passable, safe, standable } from "./util.js";
import { clearTask } from "./activities.js";
import { closeLid } from "./lid.js";
import { applyTargets, gear, takeOff, targetsOf } from "./combat.js";
import { drop, settle } from "./bag.js";
import { inventoryOf, listItems } from "./items.js";
import { endTrip } from "./travel.js";
import { comesAlong, findRocco, lastSeen, letUnload, stayLoaded } from "./finder.js";
import { moveTo } from "./cross.js";
import { spotNear } from "./walk.js";
import { ANIMS } from "./gen/anims.js";

const POSES = ["feet", "hand", "head"];
const DEATH_TICKS = Math.round(ANIMS.death.length * 20);
const REAPPEAR_TICKS = 300;
const MOVE_TICKS = 6000;
const AWAY = 100; // bloques: ningun monstruo persigue tan lejos
const AWAY_TICKS = 2;

const tellOwner = (rocco, message) => {
  const o = owner(rocco);
  if (o) safe("aviso", () => o.sendMessage(message));
};
const coords = (at) => Math.floor(at.x) + ", " + Math.floor(at.y) + ", " + Math.floor(at.z);
/** Le hablaste y esta enterradito: te dice donde, sin repetirlo a cada rato. */
export function tellWhere(rocco, player) {
  const r = rt(rocco);
  if (now() - (r.toldWhere ?? -999) < 400) return;
  r.toldWhere = now();
  player.sendMessage({ translate: "rocco.grave.message", with: [displayName(rocco), coords(rocco.location)] });
}
const isAlive = (player) => (player.getComponent("minecraft:health")?.currentValue ?? 1) > 0;

export function onDied(rocco) {
  if (state(rocco) !== "active") return;
  const r = rt(rocco);
  if (r.lid) closeLid(rocco, true);
  if (r.errand) r.errand.cancel("died");
  endTrip(rocco);
  clearTask(rocco);
  r.scene = null;
  r.pose = "stand";
  setState(rocco, "dying");
  safe("tumba", () => rocco.triggerEvent("rocco:died"));
  r.diedAt = now();
  r.vanished = false;
  stayLoaded(rocco);
  setFace(rocco, "hurt", 0);
  play(rocco, "death");
  r.animUntil = Number.MAX_SAFE_INTEGER;
  sound(rocco, "rocco.hurt", 1, 0.7);
  tellOwner(rocco, { translate: "rocco.death.message", with: [displayName(rocco)] });
}

/**
 * Muerto o enterrado no es un enemigo, pero el juego no lo sabe: al que lo mato le sigue quedando marcado, y le pega a
 * la nada o a su tumba. Un monstruo solo suelta a su presa si se le va lejos: Rocco sube un instante y vuelve.
 */
function slipAway(rocco) {
  const r = rt(rocco);
  if (r.away || state(rocco) === "active") return;
  const home = { ...rocco.location };
  const { min, max } = rocco.dimension.heightRange;
  const up = Math.min(home.y + AWAY, max - 2);
  const y = up - home.y >= 40 ? up : Math.max(min + 1, home.y - AWAY);
  const trip = { home };
  r.away = trip;
  safe("zafar", () => rocco.teleport({ ...home, y }));
  system.runTimeout(() => {
    if (r.away !== trip) return;
    r.away = undefined;
    if (rocco.isValid) safe("zafar", () => rocco.teleport(home));
  }, AWAY_TICKS);
}

/** Alguien le tiro un golpe: si ya estaba muerto, que se olvide de el. */
export function hitBy(rocco, mob) {
  if (!mob?.isValid || mob.typeId === "minecraft:player") return;
  // Mientras se esta cayendo se lo tiene que ver: recien cuando desaparece.
  if (state(rocco) !== "grave" && !(state(rocco) === "dying" && rt(rocco).vanished)) return;
  system.run(() => rocco.isValid && slipAway(rocco));
}

/** Suelta lo que lleva (la mochila no) y desaparece en una nubecita. */
function vanish(rocco) {
  const r = rt(rocco);
  r.vanished = true;
  if (!data(rocco, "ender", false)) dropEverything(rocco);
  const l = rocco.location;
  for (let i = 0; i < 8; i++) particle(rocco, "minecraft:basic_smoke_particle", { x: (Math.random() - 0.5), y: Math.random() * 0.6, z: (Math.random() - 0.5) });
  safe("nubecita", () => rocco.dimension.spawnParticle("minecraft:explosion_particle", { x: l.x, y: l.y + 0.3, z: l.z }));
  safe("irse", () => rocco.setProperty("rocco:gone", true));
  // Sin esto queda su sombra en el piso.
  safe("sombra", () => rocco.addEffect("invisibility", REAPPEAR_TICKS + 200, { showParticles: false }));
  slipAway(rocco);
}

function dropEverything(rocco) {
  setData(rocco, "saturation", 0);
  settle(rocco);
  const bag = inventoryOf(rocco);
  for (const { slot, stack } of listItems(bag)) {
    bag.setItem(slot, undefined);
    drop(rocco, stack);
  }
  for (const slot of Object.keys(gear(rocco))) {
    const stack = takeOff(rocco, slot);
    if (stack) drop(rocco, stack);
  }
}

function tickDying(rocco) {
  const r = rt(rocco);
  // Si el mundo se cerro en el medio, ya paso.
  const t = now() - (r.diedAt ?? -1e9);
  if (t === 8) setFace(rocco, "dizzy", 0);
  if (t >= DEATH_TICKS && !r.vanished) vanish(rocco);
  if (t < REAPPEAR_TICKS || t % 10) return;
  const o = owner(rocco);
  // Si estas muerto espera a que reaparezcas; si no estas, se entierra donde se murio.
  if (o && !isAlive(o)) return;
  bury(rocco, o ? o.dimension : rocco.dimension, o ? o.location : rocco.location, "rocco.grave.message");
}

const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const SOFT = /dirt|grass_block|podzol|mycelium|mud|moss|sand/;

/** A 2 o 3 bloques de ahi, en un bloque firme y entero, y mejor sobre tierra. */
function graveSpot(dimension, near) {
  const base = { x: Math.floor(near.x), y: Math.floor(near.y), z: Math.floor(near.z) };
  const at = (x, y, z) => safe("bloque", () => dimension.getBlock({ x, y, z }));
  let best;
  let bestScore = Infinity;
  for (const dy of [0, 1, -1, 2, -2]) {
    for (let dx = -4; dx <= 4; dx++) {
      for (let dz = -4; dz <= 4; dz++) {
        const flat = dx * dx + dz * dz;
        if (flat < 2) continue;
        const x = base.x + dx;
        const y = base.y + dy;
        const z = base.z + dz;
        const ground = at(x, y - 1, z);
        if (!standable(ground) || /slab|farmland|magma|stairs|leaves|snow_layer|path$/.test(ground.typeId)) continue;
        if (!passable(at(x, y, z)) || !passable(at(x, y + 1, z))) continue;
        let score = Math.abs(flat - 6) + Math.abs(dy) * 4 + (SOFT.test(ground.typeId) ? 0 : 2);
        if (score >= bestScore) continue;
        // El monticulo es mas grande que un bloque: que no quede medio metido en un escalon ni en el aire.
        for (const [ax, az] of AROUND) {
          if (!passable(at(x + ax, y, z + az)) || passable(at(x + ax, y - 1, z + az))) score += 3;
        }
        if (score < bestScore) {
          bestScore = score;
          best = { x: x + 0.5, y, z: z + 0.5 };
        }
      }
    }
  }
  return best;
}

function bury(rocco, dimension, near, message) {
  const fresh = state(rocco) !== "grave";
  const spot = graveSpot(dimension, near) ?? { x: near.x, y: near.y, z: near.z };
  if (fresh) {
    if (!rt(rocco).vanished) vanish(rocco);
    safe("pose", () => rocco.setDynamicProperty("rocco:grave_pose", choice(POSES)));
    setData(rocco, "grave_ticks", 0);
    setData(rocco, "grave_moved", undefined);
  }
  rt(rocco).away = undefined;
  moveTo(rocco, dimension, spot, (there) => lieDown(there, spot, message, fresh));
}

function lieDown(rocco, spot, message, fresh) {
  letUnload(rocco);
  setState(rocco, "grave");
  // Un instante despues: primero llega, despues se ve.
  system.runTimeout(() => {
    if (rocco.isValid && state(rocco) === "grave") restoreGrave(rocco);
  }, 3);
  safe("vida", () => rocco.getComponent("minecraft:health")?.resetToMaxValue());
  const text = [{ translate: message, with: [displayName(rocco), coords(spot)] }];
  if (fresh && !data(rocco, "graves", 0)) text.push({ text: " " }, { translate: "rocco.grave.hint" });
  if (fresh) setData(rocco, "graves", data(rocco, "graves", 0) + 1);
  tellOwner(rocco, { rawtext: text });
}

/** Deja el monticulo a la vista (al enterrarse y al volver a abrir el mundo). */
export function restoreGrave(rocco) {
  if (state(rocco) !== "grave") return;
  safe("volver", () => rocco.setProperty("rocco:gone", false));
  safe("sombra", () => rocco.removeEffect("invisibility"));
  play(rocco, "grave_" + (rocco.getDynamicProperty("rocco:grave_pose") || "feet"));
  rt(rocco).animUntil = Number.MAX_SAFE_INTEGER;
  setFace(rocco, "dizzy", 0);
}

/** Muriendo, enterrado o saliendo. false si esta activo. */
export function tickGrave(rocco, t) {
  const s = state(rocco);
  if (s === "dying") tickDying(rocco);
  else if (s === "grave") {
    // El monticulo se mueve de vez en cuando: Rocco se acomoda adentro.
    if (t % 60 === 11 || t % 60 === 38) sound(rocco, "rocco.grave_twitch", 0.35);
    if (t % 20 === 0) graveMoves(rocco);
  }
  return s !== "active";
}

function respawnOf(player) {
  const bed = safe("cama", () => player.getSpawnPoint());
  if (bed) return { key: bed.dimension.id + "|" + coords(bed), dimension: bed.dimension, at: bed };
  const at = world.getDefaultSpawnLocation();
  const dimension = world.getDimension("minecraft:overworld");
  const top = safe("punto de aparicion", () => dimension.getTopmostBlock({ x: at.x, z: at.z }));
  return { key: "spawn", dimension, at: top ? { x: at.x, y: top.location.y + 1, z: at.z } : undefined };
}

/** A los 5 minutos se muda a tu punto de reaparicion, y desde ahi lo sigue si lo cambias. */
function graveMoves(rocco) {
  const waited = data(rocco, "grave_ticks", 0) + 20;
  setData(rocco, "grave_ticks", waited);
  const o = owner(rocco);
  if (!o || waited < MOVE_TICKS) return;
  const to = respawnOf(o);
  if (data(rocco, "grave_moved", undefined) === to.key) return;
  // Ese lugar tiene que estar cargado para saber donde hay piso; si no, se muda cuando lo este.
  if (!to.at || !graveSpot(to.dimension, to.at)) return;
  setData(rocco, "grave_moved", to.key);
  bury(rocco, to.dimension, to.at, "rocco.grave.moved");
}

/** Lo llamaste estando muerto o enterrado: su tumba aparece al lado tuyo (despues hay que desenterrarlo igual). */
export function callGrave(rocco, player) {
  if (state(rocco) !== "grave" && state(rocco) !== "dying") return false;
  bury(rocco, player.dimension, player.location, "rocco.grave.message");
  return true;
}

/** Te moriste: que no se descargue donde quedo Rocco, asi puede alcanzarte. */
export function onOwnerDied(player) {
  const rocco = roccoOf(player);
  if (rocco && comesAlong(rocco)) stayLoaded(rocco);
}

/** Reapareciste (o cruzaste un portal): viene con vos si te estaba siguiendo. */
export function followOwner(player) {
  const rocco = roccoOf(player);
  if (!rocco) {
    // Su zona ya se descargo: se la busca y, cuando aparece, viene.
    if (lastSeen(player)?.f) findRocco(player, () => followOwner(player));
    return;
  }
  if (comesAlong(rocco)
    && (rocco.dimension.id !== player.dimension.id || dist2(rocco.location, player.location) > 16 * 16)) {
    endTrip(rocco);
    moveTo(rocco, player.dimension, () => spotNear(player), letUnload);
    return;
  }
  if (state(rocco) !== "dying" && !rt(rocco).errand) letUnload(rocco);
}

const RISE_SOUNDS = { 14: ["rocco.cross_fall", 0.6], 23: ["rocco.step", 0.4], 36: ["rocco.shake_off", 0.6], 52: ["rocco.dust_pat", 0.5], 60: ["rocco.cheer", 0.6], 67: ["rocco.step", 0.15] };
const RISE_FACES = { 0: "dizzy", 9: "wow", 23: "dizzy", 36: "windy", 50: "happy", 60: "cheer" };

/** El dueño lo desentierra; otro jugador solo lo hace moverse. */
export function rise(rocco, player) {
  if (state(rocco) !== "grave") return;
  if (ownerId(rocco) && ownerId(rocco) !== player.id) {
    sound(rocco, "rocco.grave_twitch", 0.5);
    return;
  }
  const pose = rocco.getDynamicProperty("rocco:grave_pose") || "feet";
  setState(rocco, "rising");
  cutAnim(rocco);
  const l = rocco.location;
  safe("mirarte", () => rocco.setRotation({ x: 0, y: (Math.atan2(l.x - player.location.x, player.location.z - l.z) * 180) / Math.PI }));
  const ticks = play(rocco, "grave_rise_" + pose);
  const cue = (at, fn) => system.runTimeout(() => {
    if (rocco.isValid && state(rocco) === "rising") fn();
  }, at);
  cue(10, () => {
    sound(rocco, "rocco.grave_burst", 0.9);
    particle(rocco, "rocco:dirt_clod", { x: 0, y: 0.2, z: 0 });
  });
  for (const [at, [id, volume]] of Object.entries(RISE_SOUNDS)) cue(Number(at), () => sound(rocco, id, volume));
  for (const [at, face] of Object.entries(RISE_FACES)) cue(Number(at), () => setFace(rocco, face, 0));
  cue(ticks, () => {
    setState(rocco, "active");
    safe("vida", () => rocco.getComponent("minecraft:health")?.resetToMaxValue());
    rocco.triggerEvent("rocco:wake");
    setData(rocco, "follow", true);
    applyTargets(rocco, targetsOf(rocco));
    cutAnim(rocco);
    setFace(rocco, "happy", 0);
    say(rocco, line("grave_back"), "cheer");
  });
}
