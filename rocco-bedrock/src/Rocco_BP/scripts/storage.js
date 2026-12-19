// Cofres, barriles y cajas de shulker de alrededor, y de que tipo es cada cosa (Storage e ItemCategory
// de Java). Un cofre doble cuenta una sola vez.
import { BlockTypes, BlockVolume } from "@minecraft/server";
import { dist2, safe } from "./util.js";
import { contents } from "./bag.js";
import { isFood } from "./items.js";

export const SEARCH_RADIUS = 32;
const COLORS = ["undyed", "white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray", "light_gray",
  "cyan", "purple", "blue", "brown", "green", "red", "black"];
const CHESTS = ["minecraft:chest", "minecraft:trapped_chest"];
/** Un solo nombre que el juego no conozca (cambian de version en version) y no encuentra ninguno. */
const exists = new Map();
function isBlock(id) {
  if (!exists.has(id)) exists.set(id, !!safe("bloque", () => BlockTypes.get(id)));
  return exists.get(id);
}
export const STORAGE = [...CHESTS, "minecraft:barrel", ...COLORS.map((c) => "minecraft:" + c + "_shulker_box")];

/**
 * Los bloques de esos tipos en un cuadrado alrededor (como BlockPos.betweenClosed de Java), del mas cercano
 * al mas lejano. 'height' para arriba y 'down' para abajo. De a pedazos: hay un tope por pedido.
 */
export function findBlocks(dimension, center, types, radius, height, down = height) {
  const c = { x: Math.floor(center.x), y: Math.floor(center.y), z: Math.floor(center.z) };
  const range = safe("alto del mundo", () => dimension.heightRange) ?? { min: -64, max: 320 };
  const y1 = Math.max(range.min, c.y - down);
  const y2 = Math.min(range.max - 1, c.y + height);
  const step = Math.max(4, Math.floor(Math.sqrt(30000 / (y2 - y1 + 1))));
  const out = [];
  const includeTypes = types.filter(isBlock);
  if (!includeTypes.length) return out;
  for (let x = c.x - radius; x <= c.x + radius; x += step) {
    for (let z = c.z - radius; z <= c.z + radius; z += step) {
      const volume = new BlockVolume(
        { x, y: y1, z },
        { x: Math.min(x + step - 1, c.x + radius), y: y2, z: Math.min(z + step - 1, c.z + radius) });
      const found = safe("buscar bloques", () => dimension.getBlocks(volume, { includeTypes }, true));
      if (!found) continue;
      for (const at of found.getBlockLocationIterator()) out.push({ x: at.x, y: at.y, z: at.z });
    }
  }
  return out.sort((a, b) => dist2(a, c) - dist2(b, c));
}

export function blockAt(dimension, at) {
  try {
    return dimension.getBlock(at);
  } catch {
    return undefined; // fuera del mundo o sin cargar
  }
}

export function openStorage(dimension, at) {
  const block = blockAt(dimension, at);
  if (!block || !STORAGE.includes(block.typeId)) return undefined;
  return safe("abrir cofre", () => block.getComponent("minecraft:inventory")?.container);
}

/** De un cofre doble, siempre la misma mitad: en una fila de dobles van de a dos desde la punta. */
function canonical(dimension, at) {
  const block = blockAt(dimension, at);
  if (!block || !CHESTS.includes(block.typeId)) return at;
  if ((openStorage(dimension, at)?.size ?? 27) < 54) return at;
  const facing = block.permutation.getState("minecraft:cardinal_direction");
  const side = facing === "north" || facing === "south" ? { x: 1, z: 0 } : { x: 0, z: 1 };
  let before = 0;
  for (let i = 1; i < 32; i++) {
    const next = { x: at.x - side.x * i, y: at.y, z: at.z - side.z * i };
    const other = blockAt(dimension, next);
    if (!other || other.typeId !== block.typeId || other.permutation.getState("minecraft:cardinal_direction") !== facing) break;
    if ((openStorage(dimension, next)?.size ?? 27) < 54) break;
    before++;
  }
  return before % 2 ? { x: at.x - side.x, y: at.y, z: at.z - side.z } : at;
}

const same = (a, b) => a.x === b.x && a.y === b.y && a.z === b.z;

/**
 * Los cofres alrededor de Rocco y del jugador, del mas cercano a Rocco al mas lejano. Si no hay ninguno,
 * busca al doble: para vos la casa de al lado esta "ahi nomas" (Storage.findAround de Java).
 */
export function findStorage(rocco, player, radius = SEARCH_RADIUS) {
  const found = storageWithin(rocco, player, radius);
  return found.length || radius >= SEARCH_RADIUS * 2 ? found : storageWithin(rocco, player, radius * 2);
}

function storageWithin(rocco, player, radius) {
  const dimension = rocco.dimension;
  const centers = [rocco.location];
  if (player?.isValid && player.dimension.id === dimension.id && dist2(player.location, rocco.location) > 64) centers.push(player.location);
  const out = [];
  for (const center of centers) {
    for (const found of findBlocks(dimension, center, STORAGE, radius, Math.max(6, Math.min(24, radius / 2)))) {
      if (dist2(found, center) > radius * radius) continue;
      const at = canonical(dimension, found);
      if (!out.some((o) => same(o, at))) out.push(at);
    }
  }
  return out.sort((a, b) => dist2(a, rocco.location) - dist2(b, rocco.location));
}

const LID_SOUNDS = [[/barrel/, "block.barrel.open", "block.barrel.close"], [/shulker/, "random.shulkerboxopen", "random.shulkerboxclosed"],
  [/./, "random.chestopen", "random.chestclosed"]];

export function lidSound(dimension, at, open) {
  const id = blockAt(dimension, at)?.typeId ?? "";
  const row = LID_SOUNDS.find(([test]) => /** @type {RegExp} */ (test).test(id));
  if (row) safe("tapa", () => dimension.playSound(/** @type {string} */ (row[open ? 1 : 2]), at, { volume: 0.5 }));
}

// ---------------------------------------------------------------- de que tipo es cada cosa

const KINDS = [
  ["tools", /_(pickaxe|axe|shovel|hoe|sword|helmet|chestplate|leggings|boots)$|^(shears|bow|crossbow|trident|shield|fishing_rod|flint_and_steel|mace|brush|elytra)$/],
  ["ores", /_(ore|ingot|nugget)$|^raw_|^(coal|charcoal|diamond|emerald|lapis_lazuli|quartz|flint|amethyst_shard|netherite_scrap|ancient_debris)$|^(coal|iron|gold|diamond|emerald|lapis|copper|netherite)_block$/],
  ["redstone", /^(redstone.*|repeater|comparator|piston|sticky_piston|observer|hopper|dropper|dispenser|lever|daylight_detector|tripwire_hook|target|noteblock|.*rail|tnt|slime|honey_block)$/],
  ["farming", /_seeds$|_sapling$|_propagule$|^(wheat|carrot|potato|beetroot|nether_wart|bone_meal|sugar_cane|pumpkin|melon_block|cactus|bamboo|cocoa_beans|hay_block|kelp|vine|waterlily|sweet_berries|glow_berries|dandelion|poppy|blue_orchid|allium|azure_bluet|.*_tulip|oxeye_daisy|cornflower|lily_of_the_valley|sunflower|lilac|rose_bush|peony|brown_mushroom|red_mushroom)$/],
  ["food", null],
  ["wood", /_(log|wood|planks|stem|hyphae|leaves)$|^(stick|.*wooden.*)$|^(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|bamboo|crimson|warped|pale_oak).*_(slab|stairs|fence|fence_gate|door|trapdoor)$|^(trapdoor|fence_gate)$/],
  ["stone", /^(stone|cobblestone|deepslate|cobbled_deepslate|sand|red_sand|sandstone|gravel|netherrack|end_stone|dirt|coarse_dirt|grass_block|podzol|mycelium|clay|clay_ball|diorite|andesite|granite|tuff|calcite|blackstone|basalt)$/],
  ["mob_drops", /_wool$|^(bone|string|gunpowder|leather|feather|slime_ball|ender_pearl|blaze_rod|breeze_rod|egg|.*_egg|rotten_flesh|spider_eye|ink_sac|glow_ink_sac|phantom_membrane|ghast_tear|magma_cream|rabbit_hide|rabbit_foot|prismarine_shard|prismarine_crystals|shulker_shell|arrow|turtle_scute|armadillo_scute)$/],
];
export const KIND_ORDER = ["tools", "ores", "food", "farming", "wood", "stone", "mob_drops", "redstone", "blocks", "misc"];

export function kindOf(stack) {
  const name = stack.typeId.replace(/^minecraft:/, "");
  for (const [kind, test] of KINDS) {
    if (test ? /** @type {RegExp} */ (test).test(name) : isFood(stack)) return /** @type {string} */ (kind);
  }
  return "misc";
}

/** El tipo de cosas que guarda un cofre: el que ocupa al menos la mitad de lo que tiene. */
export function themeOf(container) {
  const counts = new Map();
  let total = 0;
  for (const { stack } of contents(container)) {
    const kind = kindOf(stack);
    counts.set(kind, (counts.get(kind) ?? 0) + stack.amount);
    total += stack.amount;
  }
  for (const [kind, n] of counts) if (n * 2 >= total) return kind;
  return null;
}
