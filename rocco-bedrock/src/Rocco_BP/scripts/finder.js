// Encontrar a Rocco aunque este lejos (RoccoCompanionTracker de Java). El juego descarga lo que queda lejos
// de los jugadores y ahi Rocco "no existe" para un complemento: se anota donde se lo vio por ultima vez y,
// para traerlo, se pide un ratito que esa zona este cargada.
import { system, world } from "@minecraft/server";
import { data, json, ownerId, roccoOf, rt, state } from "./rocco.js";
import { dist2, readJson, safe, writeJson } from "./util.js";

const PATIENCE = 160; // si en 8 segundos no aparece, prueba en el lugar que sigue
const NETHER = "minecraft:nether";
const OVERWORLD = "minecraft:overworld";
const seen = new Map();
const searching = new Map(); // jugador -> los que esperan que aparezca

const key = (playerId) => "rocco:last:" + playerId;
const digits = (id) => String(id).replace(/\D/g, "").slice(-12) || "0";

// ---------------------------------------------------------------- dejar una zona cargada

const areaOf = (rocco) => "rocco" + digits(rocco.id);

// La altura da igual (se carga la columna entera), pero tiene que ser una que exista en las tres dimensiones.
function load(dimension, at, radius, name) {
  safe("zona", () => dimension.runCommand("tickingarea remove " + name));
  safe("zona", () => dimension.runCommand("tickingarea add circle " + Math.floor(at.x) + " 64 " + Math.floor(at.z) + " " + radius + " " + name));
}

/** Que no se descargue donde esta Rocco (trabajando lejos, o esperando para alcanzarte). */
export function stayLoaded(rocco, radius = 1) {
  const r = rt(rocco);
  const { x, z } = rocco.location;
  const before = r.area;
  const chunk = (v) => Math.floor(v / 16);
  if (before && before.dimension.id === rocco.dimension.id && before.radius >= radius && chunk(before.x) === chunk(x) && chunk(before.z) === chunk(z)) return;
  // Primero se pide la nueva y despues se suelta la vieja: si por un tick no hay ninguna, se descarga.
  const name = areaOf(rocco) + (before?.name.endsWith("a") ? "b" : "a");
  load(rocco.dimension, rocco.location, radius, name);
  r.area = { dimension: rocco.dimension, name, radius, x, z };
  if (before) release(before);
}

const release = (area) => safe("zona", () => area.dimension.runCommand("tickingarea remove " + area.name));

export function letUnload(rocco) {
  const r = rt(rocco);
  if (!r.area) return;
  release(r.area);
  r.area = undefined;
}

/** Al volver a abrir el mundo: suelta la zona que hubiera quedado pedida de antes. */
export function forgetArea(rocco) {
  for (const end of ["a", "b"]) release({ dimension: rocco.dimension, name: areaOf(rocco) + end });
}

// ---------------------------------------------------------------- donde quedo

/** true si vendria con vos: te sigue y no esta en ningun trabajo. */
export function comesAlong(rocco) {
  const r = rt(rocco);
  return state(rocco) === "active" && data(rocco, "follow", true) && !r.errand && !r.scene;
}

/** Cada segundo: anota donde esta (en el mundo, porque a Rocco despues no se lo puede leer). */
export function noteWhere(rocco, at = rocco.location) {
  const id = ownerId(rocco);
  if (!id) return;
  const { x, y, z } = at;
  const spot = { x: Math.floor(x), y: Math.floor(y), z: Math.floor(z), d: rocco.dimension.id, f: comesAlong(rocco), h: !!json(rocco, "home", undefined) };
  const before = seen.get(id);
  if (before && before.d === spot.d && before.f === spot.f && before.h === spot.h && dist2(before, spot) < 64) return;
  seen.set(id, spot);
  writeJson(world, key(id), spot);
}

export const lastSeen = (player) => seen.get(player.id) ?? readJson(world, key(player.id), undefined);

/**
 * Donde puede estar. Si no quedo donde se lo vio, es que el juego lo paso de dimension por su cuenta junto
 * con vos (a las mascotas que te siguen las pasa asi): lo deja en el portal que haya a menos de 128 bloques
 * de su lugar convertido. Cruzando un portal es el mismo por donde saliste; con /tp hay que ir a buscarlo.
 */
function places(last, player) {
  const steps = [[{ d: last.d, x: last.x, z: last.z, radius: 1 }]];
  const to = player.dimension.id;
  const scale = last.d === NETHER && to === OVERWORLD ? 8 : last.d === OVERWORLD && to === NETHER ? 1 / 8 : 0;
  if (!scale) return steps;
  const x = last.x * scale;
  const z = last.z * scale;
  const near = (dx, dz) => ({ d: to, x: x + dx, z: z + dz, radius: 4 });
  steps.push([near(0, 0)], [near(-80, -80), near(80, -80), near(-80, 80), near(80, 80)]);
  return steps;
}

/** Lo busca donde quedo y, cuando aparece, hace 'arrived' (o 'lost' si no estaba). false si no se sabe donde esta. */
export function findRocco(player, arrived, lost) {
  const rocco = roccoOf(player);
  if (rocco) {
    arrived(rocco);
    return true;
  }
  const last = lastSeen(player);
  if (!last || !safe("dimension", () => world.getDimension(last.d))) return false;
  const waiting = searching.get(player.id);
  if (waiting) {
    waiting.push({ arrived, lost });
    return true;
  }
  const all = [{ arrived, lost }];
  searching.set(player.id, all);
  const steps = places(last, player);
  let areas = [];
  let waited = PATIENCE;
  const next = () => {
    const before = areas;
    areas = (steps.shift() ?? []).map((spot, i) => {
      const area = { dimension: world.getDimension(spot.d), name: "busca" + digits(player.id) + "abcde"[i] };
      load(area.dimension, spot, spot.radius, area.name);
      return area;
    });
    for (const old of before) if (!areas.some((a) => a.name === old.name && a.dimension.id === old.dimension.id)) release(old);
    waited = 0;
    return areas.length > 0;
  };
  const timer = system.runInterval(() => {
    waited += 4;
    const found = player.isValid ? roccoOf(player) : undefined;
    if (!found && player.isValid && (waited < PATIENCE || next())) return;
    system.clearRun(timer);
    searching.delete(player.id);
    for (const one of all) {
      if (found) safe("encontrado", () => one.arrived(found));
      else if (player.isValid) safe("perdido", () => one.lost?.());
    }
    areas.forEach(release);
  }, 4);
  return true;
}

export const isSearching = (player) => searching.has(player.id);
