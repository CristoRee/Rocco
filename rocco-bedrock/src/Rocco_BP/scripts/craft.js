// Craftear y cocinar en el horno (CraftErrand, CraftPlanner y CookErrand de Java). Bedrock no le muestra las
// recetas a un complemento: las de aca son las de uso diario. Los ingredientes con mayuscula son grupos.
import { ItemStack, BlockPermutation } from "@minecraft/server";
import { safe } from "./util.js";
import { goTo } from "./walk.js";
import { gesture, rest, tell } from "./errand.js";
import { carried, contents, count, keep, take } from "./bag.js";
import { blockAt, findBlocks, findStorage, openStorage } from "./storage.js";
import { inventoryOf } from "./items.js";
import { fetchFrom, handOver, what } from "./chores_items.js";
import { itemText, listText } from "./names.js";
import { collect, freeSpotNear, noise } from "./dig.js";

const GROUPS = {
  PLANKS: [(id) => id.endsWith("_planks"), "minecraft:oak_planks"],
  LOGS: [(id) => /_(log|wood|stem|hyphae)$/.test(id), "minecraft:oak_log"],
  ROCK: [(id) => /^minecraft:(cobblestone|cobbled_deepslate|blackstone)$/.test(id), "minecraft:cobblestone"],
  COAL: [(id) => id === "minecraft:coal" || id === "minecraft:charcoal", "minecraft:coal"],
  WOOL: [(id) => id.endsWith("_wool"), "minecraft:white_wool"],
};

/** item: [cuantos salen, ingredientes, entra en la grilla de 2x2 (sin mesa)] */
const RECIPES = {
  oak_planks: [4, { LOGS: 1 }, true], stick: [4, { PLANKS: 2 }, true], crafting_table: [1, { PLANKS: 4 }, true], torch: [4, { COAL: 1, stick: 1 }, true],
  chest: [1, { PLANKS: 8 }], barrel: [1, { PLANKS: 7 }], furnace: [1, { ROCK: 8 }], smoker: [1, { LOGS: 4, furnace: 1 }],
  blast_furnace: [1, { iron_ingot: 5, furnace: 1, smooth_stone: 3 }], ladder: [3, { stick: 7 }], bowl: [4, { PLANKS: 3 }], wooden_door: [3, { PLANKS: 6 }],
  trapdoor: [2, { PLANKS: 6 }], oak_fence: [3, { PLANKS: 4, stick: 2 }], fence_gate: [1, { PLANKS: 2, stick: 4 }], oak_stairs: [4, { PLANKS: 6 }], oak_slab: [6, { PLANKS: 3 }],
  oak_sign: [3, { PLANKS: 6, stick: 1 }], oak_boat: [1, { PLANKS: 5 }], bed: [1, { WOOL: 3, PLANKS: 3 }], bookshelf: [1, { PLANKS: 6, book: 3 }], lever: [1, { ROCK: 1, stick: 1 }, true],
  stone_stairs: [4, { cobblestone: 6 }], stone_bricks: [4, { stone: 4 }, true], cobblestone_wall: [6, { cobblestone: 6 }], glass_pane: [16, { glass: 6 }], brick_block: [1, { brick: 4 }, true],
  bread: [1, { wheat: 3 }], sugar: [1, { sugar_cane: 1 }, true], paper: [3, { sugar_cane: 3 }], book: [1, { paper: 3, leather: 1 }, true], cookie: [8, { wheat: 2, cocoa_beans: 1 }],
  cake: [1, { milk_bucket: 3, sugar: 2, egg: 1, wheat: 3 }], pumpkin_pie: [1, { pumpkin: 1, sugar: 1, egg: 1 }, true], mushroom_stew: [1, { brown_mushroom: 1, red_mushroom: 1, bowl: 1 }, true],
  golden_apple: [1, { gold_ingot: 8, apple: 1 }], golden_carrot: [1, { gold_nugget: 8, carrot: 1 }], gold_nugget: [9, { gold_ingot: 1 }, true], iron_nugget: [9, { iron_ingot: 1 }, true],
  bone_meal: [3, { bone: 1 }, true], bucket: [1, { iron_ingot: 3 }], shears: [1, { iron_ingot: 2 }, true], flint_and_steel: [1, { iron_ingot: 1, flint: 1 }, true], shield: [1, { PLANKS: 6, iron_ingot: 1 }],
  bow: [1, { stick: 3, string: 3 }], arrow: [4, { flint: 1, stick: 1, feather: 1 }], crossbow: [1, { stick: 3, string: 2, iron_ingot: 1, tripwire_hook: 1 }], tripwire_hook: [2, { iron_ingot: 1, stick: 1, PLANKS: 1 }],
  fishing_rod: [1, { stick: 3, string: 2 }], lead: [2, { string: 5 }], white_wool: [1, { string: 4 }, true], painting: [1, { stick: 8, WOOL: 1 }], frame: [1, { stick: 8, leather: 1 }],
  lantern: [1, { iron_nugget: 8, torch: 1 }], campfire: [1, { stick: 3, COAL: 1, LOGS: 3 }], iron_bars: [16, { iron_ingot: 6 }], iron_door: [3, { iron_ingot: 6 }], hopper: [1, { iron_ingot: 5, chest: 1 }],
  rail: [16, { iron_ingot: 6, stick: 1 }], minecart: [1, { iron_ingot: 5 }], compass: [1, { iron_ingot: 4, redstone: 1 }], clock: [1, { gold_ingot: 4, redstone: 1 }], piston: [1, { PLANKS: 3, ROCK: 4, iron_ingot: 1, redstone: 1 }],
  dispenser: [1, { ROCK: 7, bow: 1, redstone: 1 }], dropper: [1, { ROCK: 7, redstone: 1 }], redstone_torch: [1, { redstone: 1, stick: 1 }, true], repeater: [1, { stone: 3, redstone_torch: 2, redstone: 1 }],
  anvil: [1, { iron_block: 3, iron_ingot: 4 }], iron_block: [1, { iron_ingot: 9 }], gold_block: [1, { gold_ingot: 9 }], diamond_block: [1, { diamond: 9 }], coal_block: [1, { coal: 9 }], hay_block: [1, { wheat: 9 }],
  enchanting_table: [1, { obsidian: 4, diamond: 2, book: 1 }], tnt: [1, { gunpowder: 5, sand: 4 }], composter: [1, { oak_slab: 7 }], stonecutter_block: [1, { iron_ingot: 1, stone: 3 }], cauldron: [1, { iron_ingot: 7 }],
};
const TOOL_MATERIALS = { wooden: "PLANKS", stone: "ROCK", copper: "copper_ingot", iron: "iron_ingot", golden: "gold_ingot", diamond: "diamond" };
const TOOL_COST = { pickaxe: [3, 2], axe: [3, 2], shovel: [1, 2], hoe: [2, 2], sword: [2, 1] };
const ARMOR_MATERIALS = { leather: "leather", copper: "copper_ingot", iron: "iron_ingot", golden: "gold_ingot", diamond: "diamond" };
const ARMOR_COST = { helmet: 5, chestplate: 8, leggings: 7, boots: 4 };
for (const [tier, material] of Object.entries(TOOL_MATERIALS)) {
  for (const [tool, [head, sticks]] of Object.entries(TOOL_COST)) RECIPES[tier + "_" + tool] = [1, { [material]: head, stick: sticks }];
}
for (const [tier, material] of Object.entries(ARMOR_MATERIALS)) {
  for (const [piece, n] of Object.entries(ARMOR_COST)) RECIPES[tier + "_" + piece] = [1, { [material]: n }];
}

const short = (id) => id.replace("minecraft:", "");
const testOf = (key) => GROUPS[key]?.[0] ?? ((id) => id === "minecraft:" + key);
const idOf = (key) => GROUPS[key]?.[1] ?? "minecraft:" + key;

export function recipeFor(ask) {
  return ask.ids.some((id) => RECIPES[short(id)]);
}

/**
 * Como hacer 'amount' de ese item con lo que hay: primero lo que lleva, despues lo de los cofres.
 * { steps: [{ id, times }], fetch: Map(item -> cuantos), missing: Map(ingrediente -> cuantos) }
 */
function plan(id, amount, bag, chests) {
  const own = new Map(bag);
  const far = new Map(chests);
  const steps = [];
  const fetch = new Map();
  const missing = new Map();
  const use = (stock, test, n, note) => {
    for (const [typeId, there] of stock) {
      if (n <= 0) break;
      if (!test(typeId) || there <= 0) continue;
      const used = Math.min(n, there);
      stock.set(typeId, there - used);
      if (note) note.set(typeId, (note.get(typeId) ?? 0) + used);
      n -= used;
    }
    return n;
  };
  const make = (typeId, n, depth) => {
    const [out, parts] = RECIPES[short(typeId)];
    const times = Math.ceil(n / out);
    for (const [key, each] of Object.entries(parts)) need(key, each * times, depth + 1);
    steps.push({ id: typeId, times });
    own.set(typeId, (own.get(typeId) ?? 0) + out * times - n);
  };
  const need = (key, n, depth) => {
    n = use(own, testOf(key), n);
    if (n > 0) n = use(far, testOf(key), n, fetch);
    if (n <= 0) return;
    if (RECIPES[short(idOf(key))] && depth < 6) make(idOf(key), n, depth);
    else missing.set(key, (missing.get(key) ?? 0) + n);
  };
  make(id, amount, 0);
  return { steps, fetch, missing };
}

function stockOf(stacks) {
  const stock = new Map();
  for (const { stack } of stacks) stock.set(stack.typeId, (stock.get(stack.typeId) ?? 0) + stack.amount);
  return stock;
}

const listOf = (missing) => listText([...missing].map(([key, n]) => ({ typeId: idOf(key), amount: n })));

/** Craftea (y sus partes: tablas, palos...). Si le falta algo lo busca en los cofres, tala o pica. Devuelve cuantos hizo. */
export function* craft(rocco, errand, ask, amount, { quiet = false } = {}) {
  const options = ask.ids.filter((id) => RECIPES[short(id)]);
  if (!options.length) {
    if (!quiet) tell(rocco, "craft_unknown", { item: what(ask) }, "serious");
    return 0;
  }
  const bag = () => stockOf(carried(rocco));
  const far = stockOf(findStorage(rocco, errand.player).flatMap((at) => contents(openStorage(rocco.dimension, at))));
  const plans = options.map((id) => ({ id, ...plan(id, amount, bag(), far) }));
  // El primero que se pueda; si no, el que menos le falte.
  const total = (m) => [...m.values()].reduce((a, b) => a + b, 0);
  let best = plans.find((p) => !p.missing.size) ?? plans.sort((a, b) => total(a.missing) - total(b.missing))[0];
  const name = itemText(best.id);
  if (best.missing.size) {
    const easy = [...best.missing.keys()].every((key) => ["LOGS", "ROCK", "cobblestone"].includes(key));
    if (!quiet) tell(rocco, easy ? "craft_gathering" : "craft_missing", { item: name, missing: listOf(best.missing) }, easy ? "smug" : "think");
    if (!easy) return 0;
    for (const [key, n] of best.missing) {
      const id = idOf(key);
      yield* collect(rocco, errand, { id, ids: [id], test: testOf(key), name: short(id) }, n + count(inventoryOf(rocco), (s) => testOf(key)(s.typeId)));
    }
    best = { id: best.id, ...plan(best.id, amount, bag(), far) };
    if (best.missing.size) {
      if (!quiet) tell(rocco, "craft_still_missing", { missing: listOf(best.missing) }, "sad");
      return 0;
    }
  } else if (best.fetch.size && !quiet) {
    tell(rocco, "craft_fetching", { item: name, missing: listText([...best.fetch].map(([typeId, n]) => ({ typeId, amount: n }))) }, "happy");
  }
  for (const [typeId, n] of best.fetch) yield* fetchFrom(rocco, errand, (id) => id === typeId, n);

  const table = best.steps.some((s) => !RECIPES[short(s.id)][2]) ? yield* workbench(rocco, quiet) : undefined;
  if (table === null) return 0;
  let made = 0;
  for (const { id, times } of best.steps) {
    const ok = yield* gesture(rocco, "interact", table, () => make(rocco, id, times), id);
    if (!ok) {
      if (!quiet) tell(rocco, "craft_failed", { item: name }, "sad");
      return 0;
    }
    if (id === best.id) made = times * RECIPES[short(id)][0];
  }
  noise(rocco, "random.pop", rocco.location, 0.4);
  if (!quiet) tell(rocco, "craft_done", { item: name }, "smug");
  return made;
}

/** Un paso: gasta los ingredientes (todos o ninguno) y se guarda lo que sale. */
function make(rocco, id, times) {
  const bag = inventoryOf(rocco);
  const [out, parts] = RECIPES[short(id)];
  for (const [key, each] of Object.entries(parts)) if (count(bag, (s) => testOf(key)(s.typeId)) < each * times) return false;
  let result = id;
  for (const [key, each] of Object.entries(parts)) {
    const used = take(bag, (s) => testOf(key)(s.typeId), each * times);
    // De abedul salen tablas de abedul; los baldes de leche vuelven vacios.
    if (id === "minecraft:oak_planks") result = used[0].typeId.replace("stripped_", "").replace(/_(log|wood|stem|hyphae)$/, "_planks");
    if (key === "milk_bucket") keep(rocco, new ItemStack("minecraft:bucket", each * times));
  }
  for (let left = out * times; left > 0;) {
    const stack = new ItemStack(result, 1);
    stack.amount = Math.min(left, stack.maxAmount);
    left -= stack.amount;
    keep(rocco, stack);
  }
  return true;
}

/** Una mesa de crafteo: la mas cercana, la que lleva encima o una nueva. null si no pudo. */
function* workbench(rocco, quiet) {
  const dim = rocco.dimension;
  for (const at of findBlocks(dim, rocco.location, ["minecraft:crafting_table"], 16, 6).slice(0, 3)) if (yield* goTo(rocco, at, 2.4)) return at;
  const bag = inventoryOf(rocco);
  if (!count(bag, (s) => s.typeId === "minecraft:crafting_table")) {
    const { steps, missing } = plan("minecraft:crafting_table", 1, stockOf(carried(rocco)), new Map());
    if (missing.size) {
      if (!quiet) tell(rocco, "craft_missing", { item: itemText("minecraft:crafting_table"), missing: listOf(missing) }, "think");
      return null;
    }
    if (!quiet) tell(rocco, "craft_making_table", {}, "smug");
    for (const { id, times } of steps) yield* gesture(rocco, "interact", undefined, () => make(rocco, id, times), id);
  }
  return yield* putDown(rocco, "minecraft:crafting_table");
}

/** Pone su mesa o su horno al lado. null si no hay lugar. */
function* putDown(rocco, id) {
  const at = freeSpotNear(rocco);
  if (!at) return null;
  return (yield* gesture(rocco, "interact", at, () => {
    if (!take(inventoryOf(rocco), (s) => s.typeId === id, 1).length) return null;
    blockAt(rocco.dimension, at)?.setPermutation(BlockPermutation.resolve(id));
    noise(rocco, "dig.wood", at);
    return at;
  }, id)) ?? null;
}

/** "Haceme un pico": lo craftea y te lo lleva. */
export function* craftForPlayer(rocco, errand, ask) {
  const made = yield* craft(rocco, errand, ask, ask.amount || 1);
  if (made) yield* handOver(rocco, errand.player, ask.test, Math.max(made, ask.amount || 1));
}

// ---------------------------------------------------------------- el horno

const FOOD_RAW = ["beef", "porkchop", "chicken", "mutton", "rabbit", "cod", "salmon", "potato", "kelp"];
const ORE_RAW = ["raw_iron", "raw_gold", "raw_copper", "iron_ore", "gold_ore", "copper_ore", "deepslate_iron_ore", "deepslate_gold_ore", "deepslate_copper_ore"];
/** Si piden lo cocido ("hace vidrio"), de que sale. */
const RAW_FOR = {
  baked_potato: "potato", dried_kelp: "kelp", iron_ingot: "raw_iron", gold_ingot: "raw_gold", copper_ingot: "raw_copper", glass: "sand", stone: "cobblestone", smooth_stone: "stone",
  brick: "clay_ball", charcoal: "oak_log", netherbrick: "netherrack",
};
const OTHER_RAW = ["sand", "red_sand", "cobblestone", "stone", "clay_ball", "netherrack", "cactus", "clay"];
const FUELS = [["coal", 8], ["charcoal", 8], ["coal_block", 80]];
const FURNACES = ["furnace", "lit_furnace", "smoker", "lit_smoker", "blast_furnace", "lit_blast_furnace"].map((id) => "minecraft:" + id);

const cookable = (id) => id.endsWith("_log") || [...FOOD_RAW, ...ORE_RAW, ...OTHER_RAW].includes(short(id));

/** "Cocina 5 papas": lo mete en un horno con combustible, espera y te lo lleva. */
export function* smelt(rocco, errand, ask) {
  const dim = rocco.dimension;
  const bag = inventoryOf(rocco);
  let test;
  let label;
  if (ask.found) {
    const raw = ask.ids.map((id) => RAW_FOR[short(id)] ?? short(id).replace(/^cooked_/, "")).map((id) => "minecraft:" + id);
    const wood = raw.some((id) => id.endsWith("_log"));
    test = (id) => cookable(id) && (raw.includes(id) || (wood && id.endsWith("_log")));
    label = itemText(raw[0] ?? ask.id ?? "minecraft:beef");
    if (!raw.some(cookable)) {
      tell(rocco, "cook_not_cookable", { item: what(ask) }, "bored");
      return;
    }
  } else {
    const first = [...FOOD_RAW, ...ORE_RAW].map((id) => "minecraft:" + id).find((id) => count(bag, (s) => s.typeId === id));
    if (!first) {
      tell(rocco, "cook_nothing", {}, "bored");
      return;
    }
    test = (id) => id === first;
    label = itemText(first);
  }
  const wish = Math.min(64, ask.amount || 64);
  let have = count(bag, (s) => test(s.typeId));
  if (have < (ask.amount || 1)) have += yield* fetchFrom(rocco, errand, test, (ask.amount || 16) - have);
  if (!have) {
    tell(rocco, "cook_dont_have", { item: label }, "bored");
    return;
  }
  const amount = Math.min(wish, have);
  const furnace = yield* furnaceFor(rocco, test);
  if (!furnace) return;
  if (!(yield* fuelFor(rocco, errand, amount))) {
    tell(rocco, "cook_no_fuel", {}, "think");
    return;
  }
  const box = () => safe("horno", () => blockAt(dim, furnace)?.getComponent("minecraft:inventory")?.container);
  let put = 0;
  yield* gesture(rocco, "interact", furnace, () => {
    const c = box();
    const id = carried(rocco).find((s) => test(s.stack.typeId))?.stack.typeId;
    if (!c || !id) return;
    const stack = new ItemStack(id, 1);
    stack.amount = take(bag, (s) => s.typeId === id, amount).reduce((n, s) => n + s.amount, 0);
    c.setItem(0, stack);
    put = stack.amount;
    loadFuel(rocco, c, put);
  });
  if (!put) {
    tell(rocco, "cook_furnace_gone", {}, "sad");
    return;
  }
  // Espera al lado, pero si algo se traba (se apago, lo rompieron) no se queda para siempre.
  let last = 0;
  let still = 0;
  while (still < 420) {
    yield* rest(10);
    const c = box();
    if (!c) {
      tell(rocco, "cook_furnace_gone", {}, "sad");
      return;
    }
    const ready = c.getItem(2)?.amount ?? 0;
    if (ready >= put || !c.getItem(0)) break;
    still = ready > last ? 0 : still + 10;
    last = ready;
  }
  yield* goTo(rocco, furnace, 2.4);
  const done = [];
  yield* gesture(rocco, "interact", furnace, () => {
    const c = box();
    if (!c) return;
    for (const slot of [2, 0]) {
      const stack = c.getItem(slot);
      if (!stack) continue;
      c.setItem(slot, undefined);
      if (slot === 2) done.push(stack);
      keep(rocco, stack);
    }
  });
  if (!done.length) {
    tell(rocco, "cook_out_of_fuel", {}, "sad");
    return;
  }
  tell(rocco, "cook_done", { items: listText(done) }, "smug");
  yield* handOver(rocco, errand.player, (id) => id === done[0].typeId, done[0].amount);
}

/** El horno libre mas cercano que sirva; si no hay, pone el suyo o se hace uno. */
function* furnaceFor(rocco, test) {
  const dim = rocco.dimension;
  const id = carried(rocco).find((c) => test(c.stack.typeId))?.stack.typeId ?? "";
  const food = FOOD_RAW.includes(short(id));
  const metal = ORE_RAW.includes(short(id));
  const good = FURNACES.filter((f) => (/smoker/.test(f) ? food : /blast/.test(f) ? metal : true));
  let busy = false;
  for (const at of findBlocks(dim, rocco.location, good, 24, 8)) {
    const c = safe("horno", () => blockAt(dim, at)?.getComponent("minecraft:inventory")?.container);
    if (!c) continue;
    if (c.getItem(0) || c.getItem(2)) {
      busy = true;
      continue;
    }
    if (yield* goTo(rocco, at, 2.4)) return at;
  }
  const bag = inventoryOf(rocco);
  const ready = count(bag, (s) => s.typeId === "minecraft:furnace") > 0;
  if (!ready) {
    if (count(bag, (s) => GROUPS.ROCK[0](s.typeId)) < 8) {
      tell(rocco, busy ? "cook_furnace_busy" : "cook_no_furnace", {}, "think");
      return null;
    }
    tell(rocco, "cook_making_furnace", {}, "smug");
    yield* gesture(rocco, "interact", undefined, () => make(rocco, "minecraft:furnace", 1), "minecraft:furnace");
  } else tell(rocco, "cook_placing_furnace", {}, "happy");
  return yield* putDown(rocco, "minecraft:furnace");
}

const fuelValue = (id) => FUELS.find(([f]) => f === short(id))?.[1] ?? (/_(log|wood|planks)$/.test(id) ? 1.5 : 0);

function* fuelFor(rocco, errand, amount) {
  const enough = () => carried(rocco).reduce((n, c) => n + fuelValue(c.stack.typeId) * c.stack.amount, 0) >= amount;
  if (enough()) return true;
  yield* fetchFrom(rocco, errand, GROUPS.COAL[0], Math.ceil(amount / 8));
  return enough();
}

function loadFuel(rocco, container, amount) {
  if (container.getItem(1)) return;
  const bag = inventoryOf(rocco);
  const options = carried(rocco).map((c) => c.stack).filter((s) => fuelValue(s.typeId) > 0)
    .sort((a, b) => (fuelValue(b.typeId) === 8 ? 1 : 0) - (fuelValue(a.typeId) === 8 ? 1 : 0) || fuelValue(b.typeId) - fuelValue(a.typeId));
  const best = options.find((s) => fuelValue(s.typeId) * count(bag, (x) => x.typeId === s.typeId) >= amount) ?? options[0];
  if (!best) return;
  const n = Math.min(64, Math.ceil(amount / fuelValue(best.typeId)));
  const stack = new ItemStack(best.typeId, 1);
  stack.amount = take(bag, (s) => s.typeId === best.typeId, n).reduce((sum, s) => sum + s.amount, 0);
  container.setItem(1, stack);
}

/** "Que necesito para un horno?" */
export function recipeText(ask) {
  const id = ask.ids.find((x) => RECIPES[short(x)]);
  if (!id) return null;
  const [out, parts] = RECIPES[short(id)];
  return { item: itemText(id), out, parts: listText(Object.entries(parts).map(([key, n]) => ({ typeId: idOf(key), amount: n })), 8) };
}

