// La tierra: cosechar, plantar, arar y talar (FarmErrand, PlantErrand, TillErrand y ChopErrand de Java).
import { ItemStack } from "@minecraft/server";
import { json } from "./rocco.js";
import { dist2, safe } from "./util.js";
import { goTo } from "./walk.js";
import { gesture, show, tell } from "./errand.js";
import { carried, count, freeSlots, keep, take } from "./bag.js";
import { blockAt, findBlocks, openStorage } from "./storage.js";
import { inventoryOf } from "./items.js";
import { deposit, fetchFrom, toolRank } from "./chores_items.js";
import { AIR, SIDES, bestTool, crumbs, keyOf, lootOf, mineBlock, noise, up, wear } from "./dig.js";
import { itemText } from "./names.js";

// bloque: [estado que crece, desde cuanto esta maduro, semilla]
const CROPS = {
  "minecraft:wheat": ["growth", 7, "minecraft:wheat_seeds"], "minecraft:carrots": ["growth", 7, "minecraft:carrot"],
  "minecraft:potatoes": ["growth", 7, "minecraft:potato"], "minecraft:beetroot": ["growth", 7, "minecraft:beetroot_seeds"],
  "minecraft:nether_wart": ["age", 3, "minecraft:nether_wart"], "minecraft:cocoa": ["age", 2, "minecraft:cocoa_beans"],
  "minecraft:sweet_berry_bush": ["growth", 2, "minecraft:sweet_berries"],
};
const STEMS = { "minecraft:melon_stem": "minecraft:melon_seeds", "minecraft:pumpkin_stem": "minecraft:pumpkin_seeds" };
const RIPE_TYPES = [...Object.keys(CROPS), "minecraft:melon_block", "minecraft:pumpkin", "minecraft:reeds"];
/** Lo que se siembra: item -> [bloque, suelo]. */
const PLANTS = {
  "minecraft:wheat_seeds": ["minecraft:wheat", "farmland"], "minecraft:carrot": ["minecraft:carrots", "farmland"],
  "minecraft:potato": ["minecraft:potatoes", "farmland"], "minecraft:beetroot_seeds": ["minecraft:beetroot", "farmland"],
  "minecraft:melon_seeds": ["minecraft:melon_stem", "farmland"], "minecraft:pumpkin_seeds": ["minecraft:pumpkin_stem", "farmland"],
  "minecraft:torchflower_seeds": ["minecraft:torchflower_crop", "farmland"], "minecraft:nether_wart": ["minecraft:nether_wart", "soul_sand"],
};
const FRUIT_SEED = {
  "minecraft:wheat": "minecraft:wheat_seeds", "minecraft:beetroot": "minecraft:beetroot_seeds", "minecraft:melon_slice": "minecraft:melon_seeds",
  "minecraft:melon_block": "minecraft:melon_seeds", "minecraft:pumpkin": "minecraft:pumpkin_seeds",
};
const FARM_RADIUS = 8;

// ---------------------------------------------------------------- cosechar

function stemNear(dimension, at, fruit) {
  const stem = fruit === "minecraft:pumpkin" ? "minecraft:pumpkin_stem" : "minecraft:melon_stem";
  // facing_direction de la planta: 2 norte, 3 sur, 4 oeste, 5 este (hacia donde esta la fruta).
  return [[0, 1, 2], [0, -1, 3], [1, 0, 4], [-1, 0, 5]].some(([dx, dz, facing]) => {
    const side = blockAt(dimension, { x: at.x + dx, y: at.y, z: at.z + dz });
    return side?.typeId === stem && side.permutation.getState("facing_direction") === facing;
  });
}

function isRipe(dimension, at) {
  const block = blockAt(dimension, at);
  if (!block) return false;
  const crop = CROPS[block.typeId];
  if (crop) return Number(block.permutation.getState(crop[0])) >= crop[1];
  if (block.typeId === "minecraft:melon_block" || block.typeId === "minecraft:pumpkin") return stemNear(dimension, at, block.typeId);
  // La caña se corta dejando la de abajo, asi vuelve a crecer.
  return block.typeId === "minecraft:reeds" && blockAt(dimension, up(at, -1))?.typeId === "minecraft:reeds"
    && blockAt(dimension, up(at, -2))?.typeId !== "minecraft:reeds";
}

function harvestOne(rocco, at) {
  const dim = rocco.dimension;
  if (!isRipe(dim, at)) return [];
  const block = blockAt(dim, at);
  const id = block.typeId;
  noise(rocco, "dig.grass", at);
  crumbs(rocco, at);
  if (id === "minecraft:reeds") {
    let top = at;
    while (blockAt(dim, up(top))?.typeId === id) top = up(top);
    for (let y = top.y; y >= at.y; y--) blockAt(dim, { x: at.x, y, z: at.z })?.setType(AIR);
    return [new ItemStack("minecraft:sugar_cane", top.y - at.y + 1)];
  }
  if (id === "minecraft:sweet_berry_bush") {
    const grown = Number(block.permutation.getState("growth"));
    block.setPermutation(block.permutation.withState("growth", 1));
    return [new ItemStack("minecraft:sweet_berries", 1 + Math.floor(Math.random() * 2) + (grown >= 3 ? 1 : 0))];
  }
  const crop = CROPS[id];
  const drops = lootOf(block, crop ? undefined : bestTool(rocco, block)?.stack);
  if (!crop) {
    block.setType(AIR);
    return drops;
  }
  // Replanta con una semilla de las que solto (o de las suyas).
  const seed = drops.find((s) => s.typeId === crop[2]);
  let replant = !!seed;
  if (seed) {
    if (seed.amount > 1) seed.amount -= 1;
    else drops.splice(drops.indexOf(seed), 1);
  } else replant = take(inventoryOf(rocco), (s) => s.typeId === crop[2], 1).length > 0;
  if (replant) block.setPermutation(block.permutation.withState(/** @type {any} */ (crop[0]), 0));
  else block.setType(AIR);
  return drops;
}

function seedsAround(dimension, center) {
  const seeds = new Map();
  for (const at of findBlocks(dimension, center, [...Object.keys(CROPS), ...Object.keys(STEMS)], FARM_RADIUS, 3)) {
    const id = blockAt(dimension, at)?.typeId ?? "";
    const seed = CROPS[id]?.[2] ?? STEMS[id];
    if (seed) seeds.set(seed, (seeds.get(seed) ?? 0) + 1);
  }
  return seeds;
}

const byDistance = (rocco) => (a, b) => dist2(a, rocco.location) - dist2(b, rocco.location);

/**
 * Una vuelta por la huerta: cosecha, replanta y (si 'tend') rellena lo vacio. Guarda la cosecha en el cofre
 * marcado o en uno que ya tenga eso. Devuelve cuanto cosecho.
 */
export function* farm(rocco, errand, center, { tend = false, keepAlso = {} } = {}) {
  const dim = rocco.dimension;
  const types = new Set();
  let harvested = 0;
  for (let round = 0; round < 12 && freeSlots(rocco) > 0; round++) {
    const ripe = findBlocks(dim, center, RIPE_TYPES, FARM_RADIUS, 3).filter((at) => isRipe(dim, at)).slice(0, 16);
    let any = false;
    while (ripe.length) {
      ripe.sort(byDistance(rocco));
      const at = ripe.shift();
      if (!(yield* goTo(rocco, at, 1.6))) continue;
      for (const stack of (yield* gesture(rocco, "harvest", at, () => harvestOne(rocco, at))) ?? []) {
        any = true;
        types.add(stack.typeId);
        harvested += stack.amount;
        keep(rocco, stack);
      }
    }
    if (!any) break;
  }
  const seeds = seedsAround(dim, center);
  if (tend) yield* refill(rocco, errand, center, seeds);
  if (harvested) {
    const reserve = tend ? { ...keepAlso, ...Object.fromEntries([...seeds.keys()].map((id) => [id, 16])) } : {};
    const marked = json(rocco, "harvest_chest", undefined);
    const fixed = marked && openStorage(dim, marked) ? marked : undefined;
    const ok = yield* deposit(rocco, errand, (s) => types.has(s.typeId), { quiet: tend, fixed, reserve });
    if (!ok && tend && !errand.warnedChest) {
      errand.warnedChest = true;
      tell(rocco, "harvest_kept", {}, "bored");
    }
  } else if (!tend) tell(rocco, "harvest_none", {}, "bored");
  return harvested;
}

/** Lo que quedo vacio se replanta con lo que mas hay en la huerta. */
function* refill(rocco, errand, center, seeds) {
  const common = [...seeds].filter(([id]) => PLANTS[id]?.[1] === "farmland").sort((a, b) => b[1] - a[1])[0]?.[0];
  const spots = common ? freeSoil(rocco.dimension, center, "farmland", 16) : [];
  if (!spots.length) return;
  const isSeed = (id) => id === common;
  let have = count(inventoryOf(rocco), (s) => isSeed(s.typeId));
  if (have < spots.length) have += yield* fetchFrom(rocco, errand, isSeed, spots.length - have);
  if (!have && !errand.warnedSeeds) {
    errand.warnedSeeds = true;
    tell(rocco, "farm_no_seeds", { item: itemText(common) }, "think");
  }
  yield* sow(rocco, spots.slice(0, have), common);
}

// ---------------------------------------------------------------- plantar y arar

/** El aire de arriba de cada pedazo de tierra libre. */
function freeSoil(dimension, center, soil, limit) {
  return findBlocks(dimension, center, ["minecraft:" + soil], FARM_RADIUS, 3).map((at) => up(at))
    .filter((at) => blockAt(dimension, at)?.isAir).slice(0, limit);
}

function* sow(rocco, spots, seed) {
  const left = [...spots];
  while (left.length) {
    left.sort(byDistance(rocco));
    const at = left.shift();
    if (!(yield* goTo(rocco, at, 1.6))) continue;
    yield* gesture(rocco, "plant", at, () => {
      const block = blockAt(rocco.dimension, at);
      if (!block?.isAir || !take(inventoryOf(rocco), (s) => s.typeId === seed, 1).length) return;
      block.setType(PLANTS[seed][0]);
      noise(rocco, "dig.grass", at, 0.5);
    }, seed);
  }
}

const SAPLING = /_sapling$|mangrove_propagule$/;
const GROUND = ["minecraft:dirt", "minecraft:grass_block", "minecraft:podzol", "minecraft:coarse_dirt"];

/** "Planta papas", "planta un arbol", "planta" (lo que tenga). */
export function* plant(rocco, errand, ask) {
  const dim = rocco.dimension;
  let seed = ask.found && ask.id ? FRUIT_SEED[ask.id] ?? ask.id : undefined;
  const tree = !!seed && SAPLING.test(seed);
  if (!seed) seed = carried(rocco).map((c) => c.stack.typeId).find((id) => PLANTS[id]);
  if (!seed) {
    tell(rocco, "plant_no_seeds", { item: "semillas" }, "think");
    return;
  }
  if (!tree && !PLANTS[seed]) {
    tell(rocco, "plant_no_ground", {}, "bored");
    return;
  }
  const wanted = tree ? ask.test : (id) => id === seed;
  const limit = Math.min(64, ask.amount || (tree ? 1 : 16));
  let spots;
  if (tree) {
    spots = [];
    for (const ground of findBlocks(dim, rocco.location, GROUND, 8, 3)) {
      const at = up(ground);
      if (spots.length >= limit) break;
      if (!blockAt(dim, at)?.isAir || !blockAt(dim, up(at))?.isAir || dist2(at, rocco.location) < 3) continue;
      if (!spots.some((s) => Math.abs(s.x - at.x) + Math.abs(s.z - at.z) < 4)) spots.push(at);
    }
  } else spots = freeSoil(dim, rocco.location, PLANTS[seed][1], limit);
  if (!spots.length) {
    tell(rocco, tree ? "plant_no_ground" : PLANTS[seed][1] === "soul_sand" ? "plant_no_soul_sand" : "plant_no_farmland", {}, "think");
    return;
  }
  let have = count(inventoryOf(rocco), (s) => wanted(s.typeId));
  if (have < spots.length) have += yield* fetchFrom(rocco, errand, wanted, spots.length - have);
  if (!have) {
    tell(rocco, "plant_no_seeds", { item: itemText(seed) }, "think");
    return;
  }
  if (tree) yield* plantTrees(rocco, spots.slice(0, have), wanted);
  else yield* sow(rocco, spots.slice(0, have), seed);
  if (have < ask.amount && have < spots.length) tell(rocco, "plant_seeds_ran_out", { item: itemText(seed) }, "bored");
}

function* plantTrees(rocco, spots, wanted) {
  for (const at of spots) {
    if (!(yield* goTo(rocco, at, 2))) continue;
    const id = carried(rocco).find((c) => wanted(c.stack.typeId))?.stack.typeId;
    if (!id) return;
    yield* gesture(rocco, "plant", at, () => {
      const block = blockAt(rocco.dimension, at);
      if (!block?.isAir || !take(inventoryOf(rocco), (s) => s.typeId === id, 1).length) return;
      block.setType(id);
      noise(rocco, "dig.grass", at, 0.5);
    }, id);
  }
}

/** Ara tierra que tenga agua cerca. */
export function* till(rocco, errand, amount) {
  const dim = rocco.dimension;
  const isHoe = (id) => id.endsWith("_hoe");
  const hoe = () => carried(rocco).filter((c) => isHoe(c.stack.typeId)).sort((a, b) => toolRank(b.stack) - toolRank(a.stack))[0];
  if (!hoe()) yield* fetchFrom(rocco, errand, isHoe, 1);
  if (!hoe()) {
    tell(rocco, "till_need_hoe", {}, "think");
    return;
  }
  const water = findBlocks(dim, rocco.location, ["minecraft:water", "minecraft:flowing_water"], 12, 3);
  const spots = findBlocks(dim, rocco.location, ["minecraft:dirt", "minecraft:grass_block"], 6, 1, 2).filter((at) => {
    const above = blockAt(dim, up(at));
    return above && (above.isAir || /(grass|fern)$/.test(above.typeId))
      && water.some((w) => Math.abs(w.x - at.x) <= 4 && Math.abs(w.z - at.z) <= 4 && w.y >= at.y && w.y <= at.y + 1);
  }).slice(0, Math.min(64, amount || 9));
  if (!spots.length) {
    tell(rocco, "till_no_spot", {}, "think");
    return;
  }
  let n = 0;
  for (const at of spots) {
    const tool = hoe();
    if (!tool) break;
    if (!(yield* goTo(rocco, up(at), 1.9))) continue;
    yield* gesture(rocco, "tool_swing", at, () => {
      const above = blockAt(dim, up(at));
      if (above && !above.isAir) above.setType(AIR);
      blockAt(dim, at)?.setType("minecraft:farmland");
      noise(rocco, "use.gravel", at);
      wear(rocco, tool.slot);
      n++;
    }, tool.stack.typeId);
  }
  tell(rocco, "till_done", { count: n }, "smug");
}

// ---------------------------------------------------------------- talar

const WOODS = ["oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry", "pale_oak"];
const LOGS = WOODS.map((w) => "minecraft:" + w + "_log");

function treeFrom(dimension, start) {
  const out = [];
  const seen = new Set([keyOf(start)]);
  const queue = [start];
  while (queue.length && out.length < 64) {
    const at = queue.shift();
    out.push(at);
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const next = { x: at.x + dx, y: at.y + dy, z: at.z + dz };
          if (Math.abs(next.x - start.x) > 6 || Math.abs(next.z - start.z) > 6 || seen.has(keyOf(next))) continue;
          seen.add(keyOf(next));
          if (LOGS.includes(blockAt(dimension, next)?.typeId ?? "")) queue.push(next);
        }
      }
    }
  }
  return out;
}

/** Un arbol de verdad tiene hojas que no puso nadie: nunca toca los troncos de una casa. */
function natural(dimension, logs) {
  return logs.some((at) => SIDES.some(([x, y, z]) => {
    const side = blockAt(dimension, { x: at.x + x, y: at.y + y, z: at.z + z });
    return !!side && side.typeId.endsWith("leaves") && side.permutation.getState("persistent_bit") !== true;
  }));
}

function nearestTree(rocco) {
  const dim = rocco.dimension;
  const checked = new Set();
  for (const start of findBlocks(dim, rocco.location, LOGS, 14, 6, 4)) {
    if (checked.has(keyOf(start)) || LOGS.includes(blockAt(dim, up(start, -1))?.typeId ?? "")) continue;
    const logs = treeFrom(dim, start);
    logs.forEach((l) => checked.add(keyOf(l)));
    if (natural(dim, logs)) return logs.sort((a, b) => a.y - b.y || dist2(a, start) - dist2(b, start));
  }
  return undefined;
}

/** Tala el arbol mas cercano entero y planta otro. Devuelve cuantos troncos saco. */
export function* chop(rocco, errand, quiet = false) {
  const dim = rocco.dimension;
  const tree = nearestTree(rocco);
  if (!tree) {
    if (!quiet) tell(rocco, "chop_no_tree", {}, "bored");
    return 0;
  }
  const base = tree[0];
  const wood = (blockAt(dim, base)?.typeId ?? "minecraft:oak_log").replace("_log", "");
  let logs = 0;
  if (yield* goTo(rocco, base, 2.6)) {
    for (const at of tree) {
      const block = blockAt(dim, at);
      const choice = block && LOGS.includes(block.typeId) ? bestTool(rocco, block) : null;
      // Al primero llega caminando; los de arriba los baja desde ahi, como en Java.
      if (choice && (yield* mineBlock(rocco, at, choice))) logs++;
    }
    show(rocco, undefined);
  }
  if (!logs) {
    if (!quiet) tell(rocco, "chop_cant_reach", {}, "sad");
    return 0;
  }
  const sapling = wood === "minecraft:mangrove" ? "minecraft:mangrove_propagule" : wood + "_sapling";
  const trunk = tree.filter((l) => l.y === base.y);
  const spots = /dark_oak|pale_oak/.test(wood) && trunk.length >= 4 ? trunk.slice(0, 4) : [base];
  let planted = 0;
  yield* gesture(rocco, "plant", base, () => {
    for (const at of spots) {
      const block = blockAt(dim, at);
      if (!block?.isAir || !/dirt|grass_block|podzol|mud|moss/.test(blockAt(dim, up(at, -1))?.typeId ?? "")) continue;
      // Con el arbolito que tenga y, si no, con el poder de la Madre Naturaleza.
      take(inventoryOf(rocco), (s) => s.typeId === sapling, 1);
      safe("arbolito", () => block.setType(sapling));
      noise(rocco, "dig.grass", at, 0.5);
      planted++;
    }
  }, sapling);
  if (!quiet) tell(rocco, planted ? "chop_done" : "chop_done_no_plant", { count: logs }, "smug");
  return logs;
}
