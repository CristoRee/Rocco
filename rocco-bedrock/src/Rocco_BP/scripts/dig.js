// Romper bloques: con que herramienta, cuanto tarda, que suelta (Tools de Java), y los trabajos que pican:
// conseguir algo del terreno, romper o poner lo que miras e iluminar.
import { BlockPermutation, world } from "@minecraft/server";
import { play } from "./rocco.js";
import { dist2, safe, standable, passable } from "./util.js";
import { goTo, lookTo } from "./walk.js";
import { gesture, show, tell } from "./errand.js";
import { carried, count, keep, take } from "./bag.js";
import { blockAt, findBlocks, openStorage } from "./storage.js";
import { inventoryOf } from "./items.js";
import { amountText, fetchFrom, handOver, what } from "./chores_items.js";
import { itemText, listText, parse } from "./names.js";
import { craft, recipeFor } from "./craft.js";
import { chop } from "./chores_land.js";

export const AIR = "minecraft:air";
export const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0], [0, -1, 0]];
export const up = (p, n = 1) => ({ x: p.x, y: p.y + n, z: p.z });
export const keyOf = (p) => p.x + "," + p.y + "," + p.z;

export function noise(rocco, id, at, volume = 0.8, pitch = 1) {
  safe("ruido", () => rocco.dimension.playSound(id, at, { volume, pitch }));
}

export function crumbs(rocco, at) {
  safe("particula", () => rocco.dimension.spawnParticle("rocco:dirt_clod", { x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 }));
}

// ---------------------------------------------------------------- herramientas

const SPEED = { wooden: 2, stone: 4, copper: 5, iron: 6, diamond: 8, netherite: 9, golden: 12 };
const TIER = { wooden: 0, golden: 0, stone: 1, copper: 1, iron: 2, diamond: 3, netherite: 4 };
const tierOf = (id) => Object.keys(SPEED).find((t) => id.startsWith("minecraft:" + t + "_"));

/** { kind, tier, must }: con que se rompe ese bloque y si sin eso no suelta nada. */
function needs(block) {
  const id = block.typeId.replace(/^\w+:/, "");
  if (/obsidian|ancient_debris|netherite_block|respawn_anchor/.test(id)) return { kind: "pickaxe", tier: 3, must: true };
  if (/(diamond|gold|redstone|emerald)_ore|^(diamond|gold|emerald|raw_gold)_block/.test(id) && id !== "nether_gold_ore") return { kind: "pickaxe", tier: 2, must: true };
  if (/(iron|copper|lapis)_ore|^(iron|lapis|raw_iron)_block|copper/.test(id)) return { kind: "pickaxe", tier: 1, must: true };
  if (/_(log|wood|stem|hyphae|planks|fence|fence_gate|sign|trapdoor|door)$|chest|barrel|crafting_table|bookshelf|pumpkin|melon_block|ladder|bamboo/.test(id)) return { kind: "axe", tier: 0, must: false };
  if (/^snow/.test(id)) return { kind: "shovel", tier: 0, must: true };
  if (/dirt|grass_block|^sand$|red_sand$|gravel|^clay$|podzol|mycelium|farmland|soul_s|mud$/.test(id)) return { kind: "shovel", tier: 0, must: false };
  if (/leaves|wart_block|sponge|hay_block|sculk|moss/.test(id)) return { kind: "hoe", tier: 0, must: false };
  if (/stone|ore$|slate|diorite|andesite|granite|tuff|calcite|brick|rack$|basalt|quartz|purpur|prismarine|terracotta|concrete$|furnace|smoker|anvil|iron|cauldron|hopper|magma/.test(id)) return { kind: "pickaxe", tier: 0, must: true };
  return { kind: "", tier: 0, must: false };
}

function hardness(id) {
  if (/bedrock|portal|barrier|command_block|structure_block/.test(id)) return -1;
  if (/obsidian/.test(id)) return 50;
  if (/ancient_debris/.test(id)) return 30;
  if (/deepslate.*_ore/.test(id)) return 4.5;
  if (/_ore$|deepslate/.test(id)) return 3;
  if (/leaves|_wool|glass|torch|flower|_grass$|fern|snow_layer|sapling/.test(id)) return 0.2;
  if (/dirt|grass_block|sand$|gravel|clay|soul_s/.test(id)) return 0.55;
  if (/netherrack/.test(id)) return 0.4;
  if (/(iron|gold|diamond|emerald)_block$/.test(id)) return 5;
  if (/furnace|dispenser|dropper|smoker/.test(id)) return 3.5;
  if (/chest|barrel|table/.test(id)) return 2.5;
  return 1.7;
}

/** La mejor herramienta que lleva para ese bloque: { slot, stack, ticks, drops }. slot -1: a mano. */
export function bestTool(rocco, block) {
  const hard = hardness(block.typeId);
  if (hard < 0) return null;
  const need = needs(block);
  const time = (speed, right) => Math.max(1, Math.ceil((hard * (right ? 30 : 100)) / speed));
  let best = { slot: -1, stack: undefined, ticks: time(1, !need.must), drops: !need.must };
  for (const { slot, stack } of carried(rocco)) {
    const tier = need.kind ? tierOf(stack.typeId) : undefined;
    if (!tier || !stack.typeId.endsWith("_" + need.kind)) continue;
    const drops = !need.must || TIER[tier] >= need.tier;
    const ticks = time(SPEED[tier], drops);
    if ((drops && !best.drops) || (drops === best.drops && ticks < best.ticks)) best = { slot, stack, ticks, drops };
  }
  return best;
}

function toolName(block) {
  const { kind, tier } = needs(block);
  if (kind === "pickaxe") return ["un pico", "un pico de piedra", "un pico de hierro", "un pico de diamante"][tier];
  return { axe: "un hacha", shovel: "una pala", hoe: "una azada" }[kind] ?? "otra herramienta";
}

/** Gasta un uso; si se rompe, lo dice. */
export function wear(rocco, slot) {
  const bag = inventoryOf(rocco);
  const stack = slot >= 0 ? bag?.getItem(slot) : undefined;
  const life = stack && safe("desgaste", () => stack.getComponent("minecraft:durability"));
  if (!life) return;
  if (life.damage + 1 >= life.maxDurability) {
    bag.setItem(slot, undefined);
    noise(rocco, "random.break", rocco.location);
    tell(rocco, "tool_broke", { tool: itemText(stack.typeId) }, "sad");
    return;
  }
  life.damage += 1;
  bag.setItem(slot, stack);
}

/** @type {[RegExp, string][]} */
const BLOCK_SOUND = [
  [/log|wood|planks|chest|barrel|table|stem|hyphae/, "dig.wood"], [/leaves|grass|wheat|carrots|potatoes|beetroot|reeds|bush|sapling/, "dig.grass"],
  [/sand/, "dig.sand"], [/gravel|dirt|clay|farmland/, "dig.gravel"], [/wool/, "dig.cloth"], [/./, "dig.stone"]];

const digSound = (id) => BLOCK_SOUND.find(([test]) => test.test(id))?.[1] ?? "dig.stone";

/** Lo que suelta ese bloque con esa herramienta (las tablas de botin del juego). */
export function lootOf(block, tool) {
  return [...(safe("botin", () => world.getLootTableManager().generateLootFromBlock(block, tool)) ?? [])];
}

/** Pica un bloque al que ya llego y se guarda lo que suelta. Devuelve eso, o null si no pudo. */
export function* mineBlock(rocco, at, choice) {
  const id = blockAt(rocco.dimension, at)?.typeId;
  if (!id || id === AIR) return null;
  lookTo(rocco, { x: at.x + 0.5, y: at.y, z: at.z + 0.5 });
  show(rocco, choice.stack?.typeId);
  for (let t = 0; t < choice.ticks; t++) {
    if (t % 12 === 0) play(rocco, "tool_swing");
    if (t % 6 === 3) noise(rocco, digSound(id), at, 0.35, 0.8);
    yield;
  }
  const block = blockAt(rocco.dimension, at);
  if (block?.typeId !== id) return null;
  const tool = choice.slot >= 0 ? inventoryOf(rocco)?.getItem(choice.slot) : undefined;
  const drops = choice.drops ? lootOf(block, tool) : [];
  noise(rocco, digSound(id), at);
  crumbs(rocco, at);
  if (!safe("romper", () => (block.setType(AIR), true))) return null;
  wear(rocco, choice.slot);
  for (const stack of drops) keep(rocco, stack);
  return drops;
}

// ---------------------------------------------------------------- conseguir

const ore = (name) => ["minecraft:" + name + "_ore", "minecraft:deepslate_" + name + "_ore"];
/** Que bloques del terreno sueltan eso. */
const SOURCES = {
  "minecraft:cobblestone": ["minecraft:stone"], "minecraft:cobbled_deepslate": ["minecraft:deepslate"], "minecraft:dirt": ["minecraft:dirt", "minecraft:grass_block"],
  "minecraft:sand": ["minecraft:sand"], "minecraft:red_sand": ["minecraft:red_sand"], "minecraft:gravel": ["minecraft:gravel"], "minecraft:flint": ["minecraft:gravel"],
  "minecraft:clay_ball": ["minecraft:clay"], "minecraft:snowball": ["minecraft:snow"], "minecraft:netherrack": ["minecraft:netherrack"],
  "minecraft:diorite": ["minecraft:diorite"], "minecraft:andesite": ["minecraft:andesite"], "minecraft:granite": ["minecraft:granite"],
  "minecraft:coal": ore("coal"), "minecraft:raw_iron": ore("iron"), "minecraft:raw_copper": ore("copper"), "minecraft:raw_gold": ore("gold"),
  "minecraft:diamond": ore("diamond"), "minecraft:emerald": ore("emerald"), "minecraft:lapis_lazuli": ore("lapis"), "minecraft:quartz": ["minecraft:quartz_ore"],
  "minecraft:redstone": [...ore("redstone"), "minecraft:lit_redstone_ore", "minecraft:lit_deepslate_redstone_ore"],
  "minecraft:iron_ingot": ore("iron"), "minecraft:copper_ingot": ore("copper"), "minecraft:gold_ingot": ore("gold"),
};
const RAW_OF = { "minecraft:iron_ingot": "minecraft:raw_iron", "minecraft:copper_ingot": "minecraft:raw_copper", "minecraft:gold_ingot": "minecraft:raw_gold" };

/** El bloque a la vista mas cercano que suelta eso (nunca el piso de alguien). */
function findSource(rocco, types, skipped) {
  const dim = rocco.dimension;
  const floors = [rocco, ...world.getPlayers()].map((e) => keyOf({ x: Math.floor(e.location.x), y: Math.floor(e.location.y) - 1, z: Math.floor(e.location.z) }));
  return findBlocks(dim, rocco.location, types, 10, 4).find((at) => !skipped.has(keyOf(at)) && !floors.includes(keyOf(at))
    && SIDES.some(([x, y, z]) => blockAt(dim, { x: at.x + x, y: at.y + y, z: at.z + z })?.isAir));
}

/** Lo que vale por eso: pidiendo hierro, el mineral crudo tambien (despues se cocina). */
const counts = (ask) => (id) => ask.test(id) || (!!RAW_OF[ask.id] && id === RAW_OF[ask.id]);

/** Junta hasta tener 'amount' encima: cofres, arboles, picando o crafteando. Devuelve cuanto tiene. */
export function* collect(rocco, errand, ask, amount) {
  const good = counts(ask);
  const have = () => count(inventoryOf(rocco), (s) => good(s.typeId));
  if (have() < amount) yield* fetchFrom(rocco, errand, good, amount - have());
  if (have() >= amount) return have();
  if (ask.id?.endsWith("_log")) {
    for (let i = 0; i < 4 && have() < amount; i++) if (!(yield* chop(rocco, errand, true))) break;
    return have();
  }
  const types = SOURCES[ask.id];
  if (!types) {
    if (recipeFor(ask)) yield* craft(rocco, errand, ask, amount - have());
    return have();
  }
  const skipped = new Set();
  for (let i = 0; i < amount * 3 + 16 && have() < amount; i++) {
    const at = findSource(rocco, types, skipped);
    if (!at) break;
    skipped.add(keyOf(at));
    const block = blockAt(rocco.dimension, at);
    const choice = block && bestTool(rocco, block);
    if (!choice?.drops) {
      tell(rocco, "gather_need_tool", { item: what(ask), tool: toolName(block) }, "think");
      errand.told = true;
      break;
    }
    if (choice.ticks <= 400 && (yield* goTo(rocco, at, 3))) yield* mineBlock(rocco, at, choice);
  }
  show(rocco, undefined);
  return have();
}

export function* gather(rocco, errand, ask) {
  const amount = ask.amount || (/log|cobblestone|dirt|sand|gravel/.test(ask.id ?? "") ? 16 : 4);
  const n = yield* collect(rocco, errand, ask, amount);
  if (!n) {
    if (!errand.told) tell(rocco, "gather_not_found", { item: what(ask) }, "sad");
    return;
  }
  if (n < amount) tell(rocco, "gather_partial", { got: n, item: what(ask) }, "bored");
  else tell(rocco, "gather_done", { amount: amountText(amount, ask) }, "smug");
  yield* handOver(rocco, errand.player, counts(ask), Math.min(n, amount));
}

// ---------------------------------------------------------------- iluminar

const LIGHTS = ["minecraft:torch", "minecraft:soul_torch", "minecraft:lantern", "minecraft:soul_lantern", "minecraft:glowstone", "minecraft:sea_lantern",
  "minecraft:lit_pumpkin", "minecraft:campfire", "minecraft:lava", "minecraft:shroomlight", "minecraft:lit_redstone_lamp", "minecraft:lit_furnace", "minecraft:fire"];
const isTorch = (id) => id === "minecraft:torch" || id === "minecraft:soul_torch";
const steps = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.z - b.z);

/** Pone antorchas en lo oscuro, separadas, hasta que no quede donde aparezcan bichos. */
export function* light(rocco, errand, amount) {
  const dim = rocco.dimension;
  const max = Math.min(32, amount || 6);
  const torches = () => carried(rocco).find((c) => isTorch(c.stack.typeId))?.stack.typeId;
  if (!torches()) yield* fetchFrom(rocco, errand, isTorch, max);
  if (!torches()) yield* craft(rocco, errand, parse("antorcha"), Math.max(4, max), { quiet: true });
  if (!torches()) {
    tell(rocco, "light_no_torches", {}, "think");
    return;
  }
  const center = { x: Math.floor(rocco.location.x), y: Math.floor(rocco.location.y), z: Math.floor(rocco.location.z) };
  const lights = findBlocks(dim, center, LIGHTS, 20, 8);
  const skipped = new Set();
  let placed = 0;
  while (placed < max && torches()) {
    const torch = torches();
    let spot;
    let best = Infinity;
    for (let dx = -9; dx <= 9; dx++) {
      for (let dz = -9; dz <= 9; dz++) {
        for (let dy = -2; dy <= 2; dy++) {
          const at = { x: center.x + dx, y: center.y + dy, z: center.z + dz };
          const score = dist2(at, rocco.location);
          // La luz de una antorcha baja un punto por bloque: a 11 pasos ya casi no llega.
          if (score >= best || skipped.has(keyOf(at)) || lights.some((l) => steps(l, at) < 11) || !blockAt(dim, at)?.isAir) continue;
          const ground = blockAt(dim, up(at, -1));
          if (!ground || !standable(ground) || /leaves|farmland|chest|glass/.test(ground.typeId)) continue;
          spot = at;
          best = score;
        }
      }
      if (dx % 4 === 0) yield;
    }
    if (!spot) break;
    const here = spot;
    skipped.add(keyOf(here));
    if (!(yield* goTo(rocco, here, 2.2))) continue;
    yield* gesture(rocco, "interact", here, () => {
      const block = blockAt(dim, here);
      if (!block?.isAir || !take(inventoryOf(rocco), (s) => s.typeId === torch, 1).length) return;
      block.setPermutation(BlockPermutation.resolve(torch, { torch_facing_direction: "top" }));
      noise(rocco, "dig.wood", here);
      lights.push(here);
      placed++;
    }, torch);
  }
  if (!placed) tell(rocco, "light_already_lit", {}, "smug");
  else tell(rocco, placed < max && !torches() ? "light_ran_out" : "light_done", { count: placed }, "smug");
}

// ---------------------------------------------------------------- romper y poner

/** "Rompe eso" (lo que miras) o "rompe la mesa" (la mas cercana). */
export function* breakBlock(rocco, errand, ask, looking) {
  const dim = rocco.dimension;
  let at = looking;
  if (!at && ask.found) {
    const types = [...ask.ids, ...ask.ids.flatMap((id) => SOURCES[id] ?? [])];
    at = types.length ? findBlocks(dim, rocco.location, types, 12, 5)[0] : undefined;
    if (!at) {
      tell(rocco, "break_not_found", { item: what(ask) }, "bored");
      return;
    }
  }
  const block = at && blockAt(dim, at);
  const fail = (category, values = {}, face = "bored") => tell(rocco, category, values, face);
  if (!block || block.isAir) return fail("break_nothing");
  if (block.typeId === "minecraft:ender_chest") return fail("break_ender_needs_silk", {}, "serious");
  const choice = bestTool(rocco, block);
  if (!choice) return fail("break_unbreakable", {}, "serious");
  if (!choice.drops) return fail("break_need_tool", { tool: toolName(block) }, "think");
  if (choice.ticks > 600) return fail("break_too_slow");
  const box = openStorage(dim, at);
  if (box && box.emptySlotsCount < box.size) return fail("break_container_full", {}, "serious");
  if (!(yield* goTo(rocco, at, 3))) return fail("break_cant_reach", {}, "sad");
  const drops = yield* mineBlock(rocco, at, choice);
  show(rocco, undefined);
  if (drops?.length) tell(rocco, "break_done", { items: listText(drops) }, "smug");
  else fail("break_nothing");
}

// Items que al ponerlos se llaman distinto.
const BLOCK_OF = { "minecraft:sugar_cane": "minecraft:reeds", "minecraft:redstone": "minecraft:redstone_wire", "minecraft:string": "minecraft:trip_wire" };

function blockFor(id) {
  try {
    return BlockPermutation.resolve(BLOCK_OF[id] ?? id);
  } catch {
    return undefined; // no es algo que se ponga
  }
}

/** Un lugar libre al lado de Rocco, apoyado en el piso. */
export function freeSpotNear(rocco) {
  const dim = rocco.dimension;
  const l = { x: Math.floor(rocco.location.x), y: Math.floor(rocco.location.y), z: Math.floor(rocco.location.z) };
  return [[1, 0], [0, 1], [-1, 0], [0, -1], [2, 0], [0, 2], [-2, 0], [0, -2]].map(([x, z]) => ({ x: l.x + x, y: l.y, z: l.z + z }))
    .find((p) => blockAt(dim, p)?.isAir && standable(blockAt(dim, up(p, -1))));
}

/** "Pone un cofre aca": donde mira el jugador, o al lado de Rocco. */
export function* place(rocco, errand, ask, spot) {
  const dim = rocco.dimension;
  const find = () => carried(rocco).find((c) => ask.test(c.stack.typeId))?.stack;
  if (!find()) yield* fetchFrom(rocco, errand, ask.test, ask.amount || 1);
  const stack = find();
  if (!stack) {
    tell(rocco, "place_dont_have", { item: what(ask) }, "bored");
    return;
  }
  const permutation = blockFor(stack.typeId);
  if (!permutation) {
    tell(rocco, "place_not_block", { item: what(ask) }, "bored");
    return;
  }
  const at = spot && passable(blockAt(dim, spot)) ? spot : freeSpotNear(rocco);
  if (!at) {
    tell(rocco, "place_no_spot", {}, "bored");
    return;
  }
  if (!(yield* goTo(rocco, at, 2.6))) {
    tell(rocco, "place_cant_reach", {}, "sad");
    return;
  }
  const ok = yield* gesture(rocco, "interact", at, () => {
    const block = blockAt(dim, at);
    if (!block || !take(inventoryOf(rocco), (s) => s.typeId === stack.typeId, 1).length) return false;
    block.setPermutation(permutation);
    noise(rocco, digSound(stack.typeId), at);
    return true;
  }, stack.typeId);
  if (!ok) tell(rocco, "place_failed", { item: what(ask) }, "sad");
}
