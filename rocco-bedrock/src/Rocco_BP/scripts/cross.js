// Cambiar de dimension. Mandar una criatura a otra dimension con teleport() a veces la hace desaparecer
// (comprobado en 1.26: se va y no llega). Asi que se guarda una copia de Rocco entero, se la pone del otro
// lado y recien cuando se comprueba que llego con sus cosas se saca al de aca. Nunca se lo puede perder.
import { StructureSaveMode, system, world } from "@minecraft/server";
import { ROCCO, ownerId, rt } from "./rocco.js";
import { letUnload, stayLoaded } from "./finder.js";
import { inventoryOf } from "./items.js";
import { safe } from "./util.js";

const PATIENCE = 400; // lo que puede tardar en cargar el otro lado
const floor = (at) => ({ x: Math.floor(at.x), y: Math.floor(at.y), z: Math.floor(at.z) });

/** El techo del Nether (y 128) esta fuera de lo que se puede copiar: se usa el bloque valido mas cercano. */
function inside(dimension, at) {
  const { min, max } = dimension.heightRange;
  const spot = floor(at);
  return { ...spot, y: Math.max(min, Math.min(max - 2, spot.y)) };
}

function carried(rocco) {
  const bag = inventoryOf(rocco);
  let total = 0;
  for (let i = 0; i < (bag?.size ?? 0); i++) total += bag.getItem(i)?.amount ?? 0;
  return total;
}

/**
 * Lo lleva a ese lugar, este en la dimension que este. 'at' puede ser una funcion (se mira
 * recien al llegar, por si te moviste). 'arrived' recibe al Rocco de alla (puede ser otro objeto).
 */
export function moveTo(rocco, dimension, at, arrived) {
  if (rocco.dimension.id === dimension.id) {
    safe("moverse", () => rocco.teleport(typeof at === "function" ? at() : at));
    arrived?.(rocco);
    return;
  }
  const r = rt(rocco);
  // Si ya estaba cruzando, vale el ultimo destino.
  const already = r.crossing;
  r.crossing = { dimension, at, arrived, waited: 0 };
  if (already) return;
  stayLoaded(rocco);
  const timer = system.runInterval(() => {
    const trip = r.crossing;
    trip.waited += 5;
    const gone = !rocco.isValid || trip.waited > PATIENCE;
    const spot = safe("destino", () => (typeof trip.at === "function" ? trip.at() : trip.at));
    if (!gone && !(spot && safe("cargado", () => trip.dimension.isChunkLoaded(spot)))) return;
    system.clearRun(timer);
    r.crossing = undefined;
    const there = gone ? undefined : safe("cruzar", () => copyOver(rocco, trip.dimension, spot));
    letUnload(rocco);
    if (there) rocco.remove();
    if (there) trip.arrived?.(there);
  }, 5);
}

function copyOver(rocco, dimension, at) {
  const id = "rocco:cruce_" + rocco.id.replace(/\D/g, "");
  const from = inside(rocco.dimension, rocco.location);
  const to = inside(dimension, at);
  const origin = { ...rocco.location };
  if (from.y !== Math.floor(origin.y)) rocco.teleport({ ...origin, y: from.y });
  const nearby = () => dimension.getEntities({ location: { x: to.x + 0.5, y: to.y, z: to.z + 0.5 }, maxDistance: 6 });
  const before = new Set(nearby().map((e) => e.id));
  world.structureManager.delete(id);
  world.structureManager.createFromWorld(id, rocco.dimension, from, { x: from.x, y: from.y + 1, z: from.z }, {
    includeBlocks: false, includeEntities: true, saveMode: StructureSaveMode.Memory,
  });
  world.structureManager.place(id, dimension, to, { includeBlocks: false, includeEntities: true });
  world.structureManager.delete(id);
  let copy;
  for (const e of nearby()) {
    if (before.has(e.id)) continue;
    // Si habia otra cosa parada en el mismo bloque, esa se queda de este lado.
    if (!copy && e.typeId === ROCCO && ownerId(e) === ownerId(rocco) && carried(e) === carried(rocco)) copy = e;
    else safe("de mas", () => e.remove());
  }
  if (!copy) {
    rocco.teleport(origin);
    console.warn("[Rocco] no pudo cruzar de dimension; se queda donde estaba");
    return undefined;
  }
  copy.teleport(at);
  return copy;
}
