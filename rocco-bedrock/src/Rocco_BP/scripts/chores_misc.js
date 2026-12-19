// Guiarte a un lugar, pescar y encantar (GuideErrand, FishErrand y EnchantErrand de Java).
import { EnchantmentType, ItemStack, world } from "@minecraft/server";
import { data, play, setData, setFace, sound, burst } from "./rocco.js";
import { dist2, normalize, randInt, safe } from "./util.js";
import { goTo, halt, lookTo } from "./walk.js";
import { gesture, rest, show, tell } from "./errand.js";
import { carried, keep } from "./bag.js";
import { blockAt, findBlocks } from "./storage.js";
import { heldItem, setHeldItem } from "./items.js";
import { fetchFrom } from "./chores_items.js";
import { craft } from "./craft.js";
import { noise, up, wear } from "./dig.js";
import { itemText, listText, parse } from "./names.js";

// ---------------------------------------------------------------- guiar

const STEP = 16;
const COMPASS = ["al norte", "al noreste", "al este", "al sureste", "al sur", "al suroeste", "al oeste", "al noroeste"];

/** "a 230 bloques al noreste (120, 64, -340)". El norte en Minecraft es Z negativo. */
export function directions(from, goal) {
  const dx = goal.x + 0.5 - from.x;
  const dz = goal.z + 0.5 - from.z;
  const angle = ((Math.atan2(dx, -dz) * 180) / Math.PI + 360) % 360;
  return "a " + Math.round(Math.hypot(dx, dz)) + " bloques " + COMPASS[Math.round(angle / 45) % 8] + " (" + goal.x + ", " + goal.y + ", " + goal.z + ")";
}

/** Te lleva a un lugar guardado. Si te quedas atras, te espera. */
export function* guide(rocco, errand, name, goal) {
  if (goal.d !== rocco.dimension.id) {
    tell(rocco, "guide_other_dimension", { place: name }, "serious");
    return;
  }
  const where = () => directions(errand.player?.location ?? rocco.location, goal);
  let waited = 0;
  let failed = 0;
  for (;;) {
    const l = rocco.location;
    const left = Math.hypot(goal.x - l.x, goal.z - l.z);
    if (left < 4 && Math.abs(goal.y - l.y) < 6) {
      tell(rocco, "guide_arrived", { place: name }, "smug");
      return;
    }
    const player = errand.player;
    if (!player || player.dimension.id !== rocco.dimension.id || dist2(player.location, l) > 14 * 14) {
      if (waited % 10 === 0 && player) lookTo(rocco, player.location);
      if (++waited === 60) tell(rocco, "guide_wait", {}, "bored");
      if (waited > 20 * 40) {
        tell(rocco, "guide_lost", { place: name, where: where() }, "sad");
        return;
      }
      yield;
      continue;
    }
    waited = 0;
    let next = goal;
    if (left > STEP * 1.5) {
      const x = Math.floor(l.x + ((goal.x - l.x) / left) * STEP);
      const z = Math.floor(l.z + ((goal.z - l.z) / left) * STEP);
      const top = safe("suelo", () => rocco.dimension.getTopmostBlock({ x, z }));
      next = { x, y: top && l.y > top.y - 12 ? top.y + 1 : Math.floor(l.y), z };
    }
    if (yield* goTo(rocco, next, 2.5, { seconds: 15 })) failed = 0;
    else if (++failed >= 3) {
      tell(rocco, "guide_stuck", { place: name, where: where() }, "think");
      return;
    }
  }
}

// ---------------------------------------------------------------- pescar

const isRod = (id) => id === "minecraft:fishing_rod";

export function* fish(rocco, errand, amount) {
  const dim = rocco.dimension;
  const rod = () => carried(rocco).find((c) => isRod(c.stack.typeId));
  if (!rod()) yield* fetchFrom(rocco, errand, isRod, 1);
  if (!rod()) yield* craft(rocco, errand, parse("cana de pescar"), 1, { quiet: true });
  if (!rod()) {
    tell(rocco, "fish_need_rod", {}, "think");
    return;
  }
  // Agua con aire arriba y, al lado, donde pararse.
  const water = findBlocks(dim, rocco.location, ["minecraft:water"], 16, 5).find((at) => blockAt(dim, up(at))?.isAir);
  if (!water) {
    tell(rocco, "fish_no_water", {}, "bored");
    return;
  }
  if (!(yield* goTo(rocco, water, 3.2))) {
    tell(rocco, "fish_cant_reach", {}, "sad");
    return;
  }
  const top = { x: water.x + 0.5, y: water.y + 1, z: water.z + 0.5 };
  const haul = [];
  const wanted = Math.min(16, amount || 3);
  for (let tries = 0; haul.length < wanted && tries < wanted + 2; tries++) {
    const tool = rod();
    if (!tool) break;
    yield* gesture(rocco, "interact", water, () => noise(rocco, "random.bow", rocco.location, 0.4, 0.5));
    show(rocco, "minecraft:fishing_rod");
    const wait = randInt(100, 600);
    const angle = Math.random() * 2 * Math.PI;
    const ripple = (away, many, id = "minecraft:water_wake_particle") => {
      const at = { x: top.x + Math.cos(angle) * away, y: top.y - 0.1, z: top.z + Math.sin(angle) * away };
      burst(dim, id, at, many, many > 1 ? [0.15, 0, 0.15] : [0, 0, 0]);
    };
    ripple(0, 8, "minecraft:water_splash_particle");
    for (let t = 0; t < wait; t++) {
      if (t % 20 === 0) lookTo(rocco, top);
      // Alguna burbujita mientras espera; antes de picar, la estela del pez que se acerca.
      const left = wait - t;
      if (left > 30 && t % 25 === 24) ripple(0, 2, "minecraft:basic_bubble_particle");
      else if (left <= 30 && left % 2 === 0) ripple(left * 0.1, 1);
      yield;
    }
    noise(rocco, "random.splash", top, 0.5);
    ripple(0, 8);
    ripple(0, 8, "minecraft:basic_bubble_particle");
    yield* gesture(rocco, "interact", water, () => {
      const table = world.getLootTableManager().getLootTable("gameplay/fishing");
      const loot = table ? world.getLootTableManager().generateLootFromTable(table, tool.stack) ?? [] : [];
      for (const stack of loot.length ? loot : [new ItemStack("minecraft:cod", 1)]) {
        haul.push(stack);
        keep(rocco, stack);
      }
      wear(rocco, tool.slot);
    });
  }
  show(rocco, undefined);
  if (haul.length) tell(rocco, "fish_done", { items: listText(haul) }, "smug");
  else tell(rocco, "fish_nothing", {}, "sad");
}

// ---------------------------------------------------------------- encantar

const REST_MS = 20 * 60 * 1000;
/** Como se llama cada encantamiento: el primero es el que dice el. */
const MAGIC = {
  efficiency: ["eficiencia", "eficacia"], fortune: ["fortuna"], silk_touch: ["toque de seda", "seda"], unbreaking: ["irrompibilidad", "irrompible", "durabilidad"],
  mending: ["reparacion", "remiendo", "reparar"], sharpness: ["filo", "afilado", "afilada"], smite: ["castigo", "golpe sagrado"],
  bane_of_arthropods: ["perdicion de los artropodos", "artropodos"], fire_aspect: ["aspecto igneo", "aspecto de fuego"], knockback: ["empuje"], looting: ["botin", "saqueo"],
  protection: ["proteccion"], fire_protection: ["proteccion contra el fuego", "proteccion de fuego"], blast_protection: ["proteccion contra explosiones"],
  projectile_protection: ["proteccion contra proyectiles"], feather_falling: ["caida de pluma", "caida suave"], respiration: ["respiracion"], aqua_affinity: ["afinidad acuatica"],
  thorns: ["espinas"], depth_strider: ["agilidad acuatica", "paso profundo"], frost_walker: ["paso helado"], soul_speed: ["velocidad de alma"], swift_sneak: ["sigilo rapido"],
  power: ["poder"], punch: ["retroceso"], flame: ["llama"], infinity: ["infinidad", "infinito"], luck_of_the_sea: ["suerte marina", "suerte del mar"], lure: ["atraccion", "senuelo"],
  loyalty: ["lealtad"], impaling: ["empalamiento"], riptide: ["propulsion acuatica"], channeling: ["canalizacion"], multishot: ["multidisparo"], quick_charge: ["carga rapida"], piercing: ["perforacion"],
};
const TREASURE = ["mending", "frost_walker", "soul_speed", "swift_sneak"];
const ROMAN = ["", "I", "II", "III", "IV", "V"];
const LEVELS = { uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, i: 1, ii: 2, iii: 3, iv: 4, v: 5 };

const typeOf = (id) => safe("encantamiento", () => new EnchantmentType("minecraft:" + id));
const magicName = (id, level) => {
  const name = MAGIC[id]?.[0] ?? id;
  return name.charAt(0).toUpperCase() + name.slice(1) + (level ? " " + ROMAN[level] : "");
};

/** El encantamiento que pidio, el nombre mas largo que aparezca: { id, level } o undefined. */
function wantedMagic(text) {
  let best;
  for (const [id, names] of Object.entries(MAGIC)) {
    for (const name of names) if (new RegExp("\\b" + name + "\\b").test(text) && name.length > (best?.name.length ?? 0)) best = { id, name };
  }
  if (!best) return undefined;
  const after = text.slice(text.indexOf(best.name) + best.name.length).trim().split(/\s+/)[0] ?? "";
  return { id: best.id, level: LEVELS[after] ?? (/^\d$/.test(after) ? Number(after) : 0) };
}

/** Encanta lo que tenes en la mano: al azar como una mesa al maximo, o justo lo que le pediste. */
export function* enchant(rocco, errand, argument) {
  const text = normalize(argument);
  const left = Number(data(rocco, "magic_until", 0)) - Date.now();
  if (left > 0) {
    const minutes = Math.ceil(left / 60000);
    tell(rocco, "enchant_tired", { time: minutes === 1 ? "un minuto" : minutes + " minutos" }, "bored");
    return;
  }
  const player = errand.player;
  const stack = player && heldItem(player);
  if (!stack) {
    tell(rocco, "enchant_nothing", {}, "think");
    return;
  }
  if (/\bmaldicion\b/.test(text)) {
    tell(rocco, "enchant_no_curses", {}, "serious");
    return;
  }
  const item = itemText(stack.typeId);
  const magic = safe("encantable", () => stack.getComponent("minecraft:enchantable"));
  if (!magic) {
    tell(rocco, "enchant_cant", { item }, "bored");
    return;
  }
  const wanted = wantedMagic(text);
  const has = magic.getEnchantments();
  if (wanted && !canChoose(rocco, stack.typeId, magic, wanted, item)) return;
  if (!wanted && has.length) {
    tell(rocco, "enchant_already_enchanted", { item }, "bored");
    return;
  }
  if (!(yield* goTo(rocco, player, 2.4))) {
    tell(rocco, "give_cant_reach", {}, "sad");
    return;
  }
  halt(rocco);
  lookTo(rocco, player.location);
  tell(rocco, "enchant_start", { item }, "serious");
  const ticks = play(rocco, "enchant");
  setFace(rocco, "think", ticks);
  sound(rocco, "rocco.magic_hum", 0.7);
  const hit = Math.round(ticks * 0.65);
  for (let t = 0; t < hit; t++) {
    yield;
  }
  const held = player.isValid ? heldItem(player) : undefined;
  const target = held?.typeId === stack.typeId ? safe("encantable", () => held.getComponent("minecraft:enchantable")) : undefined;
  if (!held || !target) {
    tell(rocco, "enchant_lost", {}, "sad");
    return;
  }
  const added = [];
  const add = (id, level) => {
    const type = typeOf(id);
    const enchantment = type && { type, level };
    if (!enchantment || !safe("se puede", () => target.canAddEnchantment(enchantment))) return;
    if (safe("encantar", () => (target.addEnchantment(enchantment), true))) added.push(magicName(id, level));
  };
  if (wanted) add(wanted.id, wanted.level);
  else {
    const pool = Object.keys(MAGIC).filter((id) => !TREASURE.includes(id)).sort(() => Math.random() - 0.5);
    const goal = 1 + (Math.random() < 0.75 ? 1 : 0) + (Math.random() < 0.4 ? 1 : 0);
    for (const id of pool) {
      if (added.length >= goal) break;
      const max = typeOf(id)?.maxLevel ?? 1;
      add(id, Math.max(1, max - (Math.random() < 0.5 ? 1 : 0)));
    }
  }
  if (!added.length) {
    tell(rocco, "enchant_cant", { item }, "bored");
    return;
  }
  setHeldItem(player, held);
  setData(rocco, "magic_until", Date.now() + REST_MS);
  noise(rocco, "random.levelup", player.location, 0.5, 1.4);
  yield* rest(ticks - hit);
  tell(rocco, "enchant_done", { item, enchants: added.length > 1 ? added.slice(0, -1).join(", ") + " y " + added[added.length - 1] : added[0] }, "smug");
}

/** Revisa lo que pidio y completa el nivel. Si no se puede, explica por que. */
function canChoose(rocco, typeId, magic, wanted, item) {
  const type = typeOf(wanted.id);
  const enchant_ = magicName(wanted.id);
  if (!type) return tell(rocco, "enchant_cant", { item }, "bored"), false;
  if (TREASURE.includes(wanted.id)) return tell(rocco, "enchant_treasure", { enchant: enchant_ }, "serious"), false;
  if (wanted.level > type.maxLevel) tell(rocco, "enchant_level_capped", { enchant: enchant_, level: ROMAN[type.maxLevel] }, "serious");
  wanted.level = Math.min(wanted.level || type.maxLevel, type.maxLevel);
  const current = safe("tiene", () => magic.getEnchantment(type));
  if (current && current.level >= wanted.level) return tell(rocco, "enchant_already_has", { item, enchant: magicName(wanted.id, current.level) }, "bored"), false;
  if (safe("se puede", () => magic.canAddEnchantment({ type, level: wanted.level }))) return true;
  const others = magic.getEnchantments();
  const alone = safe("solo", () => {
    return new ItemStack(typeId, 1).getComponent("minecraft:enchantable")?.canAddEnchantment({ type, level: wanted.level });
  });
  if (others.length && alone) tell(rocco, "enchant_conflict", { enchant: enchant_, other: magicName(others[0].type.id.replace("minecraft:", ""), others[0].level) }, "serious");
  else tell(rocco, "enchant_wrong_item", { enchant: enchant_, item }, "serious");
  return false;
}

