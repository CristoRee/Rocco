// Lo que come y toma: que le hace cada cosa, que animacion le toca y que sobra (RoccoFood y
// RoccoLife.consume de Java).
import { ItemStack } from "@minecraft/server";
import { safe } from "./util.js";
import { isFood, MATES } from "./items.js";
import { keep } from "./bag.js";
import { data, setData } from "./rocco.js";

/** Nutricion y saciedad de cada comida, como en Java. */
const NUTRITION = {
  apple: [4, 0.3], baked_potato: [5, 0.6], beetroot: [1, 0.6], beetroot_soup: [6, 0.6], bread: [5, 0.6], carrot: [3, 0.6],
  cooked_beef: [8, 0.8], cooked_chicken: [6, 0.6], cooked_cod: [5, 0.6], cooked_mutton: [6, 0.8], cooked_porkchop: [8, 0.8],
  cooked_rabbit: [5, 0.6], cooked_salmon: [6, 0.8], cookie: [2, 0.1], dried_kelp: [1, 0.3], golden_apple: [4, 1.2],
  enchanted_golden_apple: [4, 1.2], golden_carrot: [6, 1.2], honey_bottle: [6, 0.1], melon_slice: [2, 0.3], mushroom_stew: [6, 0.6],
  potato: [1, 0.3], pumpkin_pie: [8, 0.3], rabbit_stew: [10, 0.6], suspicious_stew: [6, 0.6], beef: [3, 0.3], chicken: [2, 0.3], cod: [2, 0.1],
  mutton: [2, 0.3], porkchop: [3, 0.3], rabbit: [3, 0.3], salmon: [2, 0.1], tropical_fish: [1, 0.1], sweet_berries: [2, 0.1],
  glow_berries: [2, 0.1], torta_frita: [4, 0.5], asado_de_tira: [10, 0.8], bondiola_asada: [10, 0.8],
  costillitas_de_cordero: [8, 0.8], roco_cola: [2, 0.3], roco_cola_half: [2, 0.3],
};
const MAX_SATURATION = 20;

/** Cuanto lo sacia: mientras le dura, se cura el doble de rapido (life.js). */
export function saturationOf(id) {
  const [food, rate] = NUTRITION[id.split(":")[1]] ?? [3, 0.3];
  return food * rate * 2 + food * 0.5;
}

export const BAD_FOOD = /rotten|spider_eye|poisonous|pufferfish|chorus/;

/** @type {[RegExp, {kind: string, hp?: number, effect?: string, bad?: boolean}][]} */
const POTIONS = [
  [/harm/, { kind: "harm", hp: -4, bad: true }], [/heal/, { kind: "heal", hp: 4 }], [/regen/, { kind: "regen", effect: "regeneration" }],
  [/fire/, { kind: "fire", effect: "fire_resistance" }], [/strength/, { kind: "strength", effect: "strength" }],
  [/swift|speed/, { kind: "speed", effect: "speed" }], [/leap|jump/, { kind: "jump", effect: "jump_boost" }],
  [/night/, { kind: "night", effect: "night_vision" }], [/invis/, { kind: "invisible", effect: "invisibility" }],
  [/water_?breath/, { kind: "water", effect: "water_breathing" }], [/slow_?fall/, { kind: "fall", effect: "slow_falling" }],
  [/poison/, { kind: "poison", effect: "poison", bad: true }], [/weak/, { kind: "weak", effect: "weakness", bad: true }],
  [/slow|turtle/, { kind: "slow", effect: "slowness", bad: true }], [/wither|decay/, { kind: "wither", effect: "wither", bad: true }]];

/** Que hace esa pocion, o undefined si no es una pocion o es solo agua. */
export function potionOf(stack) {
  if (stack?.typeId !== "minecraft:potion") return undefined;
  const type = safe("pocion", () => stack.getComponent("minecraft:potion")?.potionEffectType);
  const id = String(type?.id ?? "").toLowerCase();
  const found = POTIONS.find(([test]) => test.test(id))?.[1];
  if (!found) return undefined;
  const strong = /strong/.test(id) ? 1 : 0;
  return { ...found, hp: (found.hp ?? 0) * (1 + strong), level: strong, ticks: safe("pocion", () => type?.durationTicks) || 900 };
}

const isDrink = (stack) => stack.typeId === "minecraft:potion" || stack.typeId === "minecraft:honey_bottle";

/** Lo que se le puede dar con un clic para que lo coma o lo tome en el momento. */
export const isConsumable = (stack) => !!stack && !MATES.includes(stack.typeId) && (isDrink(stack) || isFood(stack));

export const isBad = (stack) => (stack.typeId === "minecraft:potion" ? !!potionOf(stack)?.bad : BAD_FOOD.test(stack.typeId));

export function consumeAnim(stack) {
  return (isDrink(stack) ? "potion_drink" : "food_eat") + (isBad(stack) ? "_bad" : "");
}

/** Los efectos que dan algunas comidas: [efecto, ticks, nivel]. */
const FOOD_EFFECTS = {
  golden_apple: [["regeneration", 100, 1], ["absorption", 2400, 0]],
  enchanted_golden_apple: [["regeneration", 400, 1], ["absorption", 2400, 3], ["resistance", 6000, 0], ["fire_resistance", 6000, 0]],
  rotten_flesh: [["hunger", 600, 0]], spider_eye: [["poison", 100, 0]], poisonous_potato: [["poison", 100, 0]],
  pufferfish: [["poison", 1200, 1], ["nausea", 300, 0]],
};

/** Le hace efecto (despues de la animacion) y se queda con el bol o la botella vacia. */
export function consumed(rocco, stack) {
  if (!rocco.isValid) return;
  const potion = potionOf(stack);
  const bad = isBad(stack);
  if (potion) {
    if (potion.hp) heal(rocco, potion.hp);
    if (potion.effect) effect(rocco, [potion.effect, potion.ticks, potion.level]);
  } else if (!isDrink(stack) || stack.typeId === "minecraft:honey_bottle") {
    if (!bad) setData(rocco, "saturation", Math.min(MAX_SATURATION, data(rocco, "saturation", 0) + saturationOf(stack.typeId)));
    for (const e of FOOD_EFFECTS[stack.typeId.replace("minecraft:", "")] ?? []) effect(rocco, e);
    // La miel cura el veneno, como al jugador.
    if (stack.typeId === "minecraft:honey_bottle") safe("miel", () => rocco.removeEffect("poison"));
  }
  if (isDrink(stack)) keep(rocco, new ItemStack("minecraft:glass_bottle", 1));
  else if (/_stew$|_soup$/.test(stack.typeId)) keep(rocco, new ItemStack("minecraft:bowl", 1));
}

/** Cura, o lastima sin matarlo. */
export function heal(rocco, amount) {
  const health = rocco.getComponent("minecraft:health");
  if (health) safe("curar", () => health.setCurrentValue(Math.max(1, Math.min(health.effectiveMax, health.currentValue + amount))));
}

function effect(rocco, [id, ticks, amplifier]) {
  safe("efecto", () => rocco.addEffect(id, ticks, { amplifier }));
}
