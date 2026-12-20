// Entender "dame 5 antorchas", "guarda las herramientas", "un pico de hierro": que item es y cuantos
// (work/Names.java; las palabras salen de ahi, ver tools/java_port.py).
import { ItemTypes, ItemStack } from "@minecraft/server";
import { WORDS, GROUPS, ENTITIES } from "./gen/names.js";
import { normalize, safe } from "./util.js";

const NUMBERS = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12,
  quince: 15, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10,
};
const FILLER = new RegExp("\\b(el|la|los|las|lo|unos|unas|un|una|uno|al|del|me|te|mi|tu|ese|esa|esos|esas|este|esta|estos|estas|"
  + "eso|esto|algo|por favor|porfa|ahora|ya|aca|ahi|alla|mas|cosas?|items?|mio|tuyo|para mi|inventario|tapa|mochila|"
  + "que tenes|que tienes|que llevas|tuyas?|tuyos|suyas?|suyos)\\b", "g");

const TIERS = [["madera", "wooden"], ["piedra", "stone"], ["cobre", "copper"], ["hierro", "iron"], ["oro", "golden"], ["diamante", "diamond"], ["netherita", "netherite"]];
const ARMOR_TIERS = [["cuero", "leather"], ["malla", "chainmail"], ["cobre", "copper"], ["hierro", "iron"], ["oro", "golden"], ["diamante", "diamond"], ["netherita", "netherite"]];
const TOOLS = { pico: "pickaxe", hacha: "axe", pala: "shovel", azada: "hoe", espada: "sword" };
const ARMOR = { casco: "helmet", pechera: "chestplate", peto: "chestplate", pantalones: "leggings", pantalon: "leggings", grebas: "leggings", botas: "boots", bota: "boots" };

/** Los grupos: "madera" es cualquier tronco, "lana" de cualquier color... */
const GROUP_TEST = {
  tablas: (id) => id.endsWith("_planks"),
  troncos: (id) => /_(log|wood|stem|hyphae)$/.test(id),
  arbolitos: (id) => id.endsWith("_sapling") || id === "minecraft:mangrove_propagule",
  lana: (id) => id.endsWith("_wool"),
  carbones: (id) => id === "minecraft:coal" || id === "minecraft:charcoal",
};
const GROUP_FIRST = {
  tablas: "minecraft:oak_planks", troncos: "minecraft:oak_log", arbolitos: "minecraft:oak_sapling", lana: "minecraft:white_wool", carbones: "minecraft:coal",
};

const isTool = (id) => /_(pickaxe|axe|shovel|hoe)$/.test(id) || /^minecraft:(shears|flint_and_steel|fishing_rod)$/.test(id);
const isWeapon = (id) => id.endsWith("_sword") || /^minecraft:(bow|crossbow|trident|mace)$/.test(id);
const isArmor = (id) => /_(helmet|chestplate|leggings|boots)$/.test(id);
const isShield = (id) => id === "minecraft:shield";
const KINDS = [
  [/^(herramientas?|tools?)$/, isTool], [/^(armas?|weapons?)$/, isWeapon], [/^(armaduras?|armor|armour)$/, isArmor], [/^escudos$/, isShield],
  [/^(equipo|equipamientos?|gear)$/, (id) => isTool(id) || isWeapon(id) || isArmor(id) || isShield(id)],
];

const OWN = {
  "roco cola": "rocco:roco_cola", "coca cola": "rocco:roco_cola", coca: "rocco:roco_cola", "torta frita": "rocco:torta_frita", "tortas fritas": "rocco:torta_frita",
  asado: "rocco:asado_de_tira", bondiola: "rocco:bondiola_asada", costillitas: "rocco:costillitas_de_cordero", mate: "rocco:mate", semillita: "rocco:semillita",
};

function singular(word) {
  if (/[^aeiou]es$/.test(word)) return word.slice(0, -2);
  return word.endsWith("s") ? word.slice(0, -1) : word;
}

function known(id) {
  return !!safe("item", () => ItemTypes.get(id));
}

const exactly = (id) => ({ id, ids: [id], test: (x) => x === id });

function lookup(name) {
  for (const [pattern, test] of KINDS) if (/** @type {RegExp} */ (pattern).test(name)) return { id: undefined, ids: [], test };
  if (OWN[name]) return exactly(OWN[name]);
  if (WORDS[name]) return exactly(WORDS[name]);
  const group = GROUPS[name];
  if (group) return { id: GROUP_FIRST[group], ids: [GROUP_FIRST[group]], test: GROUP_TEST[group] };
  const piece = name.match(/^(\w+)(?: de)? (\w+)$/);
  if (piece) {
    const tool = TOOLS[piece[1]];
    const armor = ARMOR[piece[1]];
    const tier = (tool ? TIERS : ARMOR_TIERS).find(([es]) => es === piece[2]);
    if ((tool || armor) && tier) return exactly("minecraft:" + tier[1] + "_" + (tool || armor));
  }
  // "Un pico", sin decir de que: cualquiera, del mejor al mas basico.
  const tool = TOOLS[name];
  const armor = ARMOR[name];
  if (tool || armor) {
    const order = tool ? ["diamond", "iron", "stone", "wooden", "golden"] : ["diamond", "iron", "golden", "leather"];
    const ids = order.map((m) => "minecraft:" + m + "_" + (tool || armor));
    const end = "_" + (tool || armor);
    return { id: ids[0], ids, test: (x) => x.endsWith(end) };
  }
  const id = "minecraft:" + name.replace(/ /g, "_");
  return /^[a-z ]{3,}$/.test(name) && known(id) ? exactly(id) : null;
}

/**
 * { found, id, ids, test(typeId), amount (0: no dijo), all }.
 * @param {string} raw
 */
export function parse(raw) {
  let text = normalize(raw ?? "").replace(/[.,;!?¿¡"']/g, " ");
  const all = /\b(todo|todos|todas|todito|all|everything)\b/.test(text);
  let amount = 0;
  const stack = /\b(un|una|1|medio|media) (stack|pila|pilon)\b/;
  if (stack.test(text)) {
    amount = /medi[oa]/.test(text) ? 32 : 64;
    text = text.replace(stack, " ");
  }
  const digits = text.match(/\b(\d{1,4})\b/);
  if (digits && !amount) amount = Number(digits[1]);
  text = text.replace(/\b\d{1,4}\b/g, " ");
  if (!amount) {
    for (const word of text.split(/\s+/)) {
      if (NUMBERS[word]) {
        amount = NUMBERS[word];
        if (amount > 1) text = text.replace(new RegExp("\\b" + word + "\\b"), " ");
        break;
      }
    }
  }
  const name = text.replace(/\b(todo|todos|todas|todito|all|everything)\b/g, " ").replace(FILLER, " ").replace(/\s+/g, " ").trim()
    .replace(/^(de|en|con|para|y)\s+/, "").replace(/\s+(de|en|con|para|y)$/, "");
  const nothing = { found: false, id: undefined, ids: [], test: () => false, amount, all, name };
  if (!name) return nothing;
  const words = name.split(" ");
  // La frase entera primero y despues pedazos cada vez mas cortos ("dame las papas que juntaste").
  for (let size = words.length; size > 0; size--) {
    for (let from = 0; from + size <= words.length; from++) {
      const part = words.slice(from, from + size);
      const tries = [part.join(" "), part.map(singular).join(" "), [singular(part[0]), ...part.slice(1)].join(" ")];
      for (const t of tries) {
        const hit = t.length > 1 ? lookup(t) : null;
        if (hit) return { found: true, ...hit, amount, all, name: t };
      }
    }
  }
  return nothing;
}

export function named(text) {
  return !!text && parse(text).found;
}

/** El bicho que nombra ("las vacas" -> "cow"), o "". */
export function animalIn(text) {
  for (const word of normalize(text ?? "").split(/\s+/)) if (ENTITIES[word]) return ENTITIES[word];
  return "";
}

const IN_BEDROCK = { villager: "villager_v2", zombie_villager: "zombie_villager_v2", zombified_piglin: "zombie_pigman", evoker: "evocation_illager", player: "" };

/** Lo mismo, pero con el nombre que tiene en Bedrock ("minecraft:cow"), o undefined. */
export function entityIn(text) {
  const name = animalIn(text);
  const here = name in IN_BEDROCK ? IN_BEDROCK[name] : name;
  return here ? "minecraft:" + here : undefined;
}

const spanish = new Map();
for (const [word, id] of Object.entries(WORDS)) if (!spanish.has(id)) spanish.set(id, word);
const idOfKey = new Map();

/** Como se llama en castellano lo que nombra esa clave del juego (para decirlo en voz alta). */
export function plainNameOf(key) {
  const id = idOfKey.get(key);
  return spanish.get(id) ?? String(id ?? key).replace(/^\w+:|^(item|tile)\.|\.name$/g, "").replace(/[_.]/g, " ");
}

/** El nombre de un item en el idioma de cada uno (para los mensajes). */
export function itemText(id) {
  const key = safe("nombre", () => new ItemStack(id, 1).localizationKey);
  if (key) idOfKey.set(key, id);
  return key ? { translate: key } : { text: id.replace(/^\w+:/, "").replace(/_/g, " ") };
}

/** "5 Zanahoria, 2 Trigo y 1 Hueso" como mensaje. */
export function listText(stacks, limit = 6) {
  const totals = new Map();
  for (const s of stacks) totals.set(s.typeId, (totals.get(s.typeId) ?? 0) + s.amount);
  const out = [];
  const entries = [...totals].slice(0, limit);
  entries.forEach(([id, n], i) => {
    if (i) out.push({ text: i === entries.length - 1 && totals.size <= limit ? " y " : ", " });
    out.push({ text: n + " " }, itemText(id));
  });
  if (totals.size > limit) out.push({ text: "..." });
  return { rawtext: out };
}
