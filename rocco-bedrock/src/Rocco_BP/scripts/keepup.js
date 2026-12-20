// Que no se quede atras (el "aparece al lado tuyo" de RoccoFollowGoal de Java). La meta de seguir del juego
// tambien sabe teletransportarse, pero en pleno cambio de dimension lo mandaba a cualquier lado y ahi se
// descargaba: por eso esta apagada y esto lo hace el script, mirando antes que haya donde pararse.
import { world } from "@minecraft/server";
import { owner, roccoOf, rt } from "./rocco.js";
import { busy, standUp } from "./activities.js";
import { comesAlong, findRocco, isSearching, lastSeen, noteWhere } from "./finder.js";
import { followOwner } from "./grave.js";
import { hasTarget, waterSpotNear } from "./travel.js";
import { dist2, now, safe } from "./util.js";
import { firmSpotNear } from "./walk.js";

const FAR = 32; // teleportDistance
const START = 6; // desde aca te empieza a seguir
const STUCK_TICKS = 60;
const EVERY = 5;
const JUMP = 20; // moverse mas que esto en 5 ticks no es caminar ni volar
const SETTLE = 60;

const leashed = (rocco) => safe("rienda", () => rocco.getComponent("minecraft:leashable")?.isLeashed) === true;

/** Cada tick, caminando: si quedo muy lejos o se trabo, aparece al lado tuyo. */
export function keepUp(rocco, t) {
  if (t % EVERY) return;
  const r = rt(rocco);
  const o = owner(rocco);
  const last = r.lastStep;
  r.lastStep = { ...rocco.location };
  // Al cruzar un portal (o con /tp) el juego te pone por un rato en un lugar que no es: hasta que no se
  // aquiete, no sale corriendo atras tuyo.
  const was = r.ownerAt;
  r.ownerAt = o && { ...o.location };
  if (was && o && dist2(was, o.location) > JUMP * JUMP) r.ownerJumped = t;
  if (t - (r.ownerJumped ?? -SETTLE) < SETTLE) return;
  if (!o || r.trip || r.crossing || !comesAlong(rocco) || leashed(rocco)) return;
  if (o.dimension.id !== rocco.dimension.id) {
    // Quedo del otro lado (cruzaste mientras hacia algo): va en cuanto puede.
    if (t % 100 === 0) followOwner(o);
    return;
  }
  const d2 = dist2(rocco.location, o.location);
  const tooFar = d2 > FAR * FAR;
  const still = last && Math.abs(last.x - r.lastStep.x) + Math.abs(last.z - r.lastStep.z) < 0.02 * EVERY;
  const waiting = r.pose !== "stand" || busy(rocco) || r.lid || hasTarget(rocco);
  r.stuckFor = still && !waiting && d2 > START * START ? (r.stuckFor ?? 0) + EVERY : 0;
  if (!tooFar && r.stuckFor <= (rocco.isInWater ? STUCK_TICKS / 2 : STUCK_TICKS)) return;
  // Si ahora no hay donde pararse (vas volando, nadando), prueba de nuevo en un rato.
  if (now() < (r.nextKeepUp ?? 0)) return;
  r.nextKeepUp = now() + 10;
  const spot = firmSpotNear(o) ?? (o.isInWater ? waterSpotNear(o) : undefined);
  if (!spot) return;
  r.stuckFor = 0;
  if (r.pose !== "stand") standUp(rocco);
  safe("alcanzarte", () => rocco.teleport(spot));
  noteWhere(rocco, spot);
  safe("alcanzarte", () => rocco.dimension.playSound("mob.shulker.teleport", spot, { volume: 0.4, pitch: 1.4 }));
}

// Te fuiste tan lejos de golpe que su zona se descargo: se lo va a buscar. Si tres veces no aparece, se
// deja de insistir hasta que se lo vuelva a ver (o lo llames).
const misses = new Map();

/** Cada tanto, por jugador. */
export function lookForLost() {
  for (const player of world.getPlayers()) {
    if (roccoOf(player)) {
      misses.delete(player.id);
      continue;
    }
    if (isSearching(player)) continue;
    const tries = misses.get(player.id) ?? 0;
    if (tries >= 3 || !lastSeen(player)?.f) continue;
    misses.set(player.id, tries + 1);
    findRocco(player, () => followOwner(player));
  }
}
