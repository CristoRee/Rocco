// Los animales y cuidar la casa (RanchErrand, BreedErrand y CaretakerErrand de Java).
import { ItemStack } from "@minecraft/server";
import { play, rt } from "./rocco.js";
import { dist2, now, safe } from "./util.js";
import { goTo } from "./walk.js";
import { gesture, rest, tell } from "./errand.js";
import { carried, count, take } from "./bag.js";
import { inventoryOf } from "./items.js";
import { deposit, fetchFrom, pickUp } from "./chores_items.js";
import { farm } from "./chores_land.js";
import { craft } from "./craft.js";
import { noise, wear } from "./dig.js";
import { animalIn, itemText, parse } from "./names.js";

const RANCH_RADIUS = 16;
const CAP = 16; // cuantos de cada especie, crias incluidas
const MAX_SHEAR = 10;
const MAX_CULL = 2;
const MAX_PAIRS = 6;
const REST_TICKS = 20 * 30;
const AWAY_DISTANCE = 48;
const AWAY_TICKS = 20 * 120;
const BREED_REST = 5 * 60 * 1000;

const SEEDS = ["minecraft:wheat_seeds", "minecraft:beetroot_seeds", "minecraft:melon_seeds", "minecraft:pumpkin_seeds"];
/** Solo animales de granja: que comen y como se los nombra en plural. */
const ANIMALS = {
  "minecraft:cow": [["minecraft:wheat"], "vacas"], "minecraft:mooshroom": [["minecraft:wheat"], "vacas"], "minecraft:sheep": [["minecraft:wheat"], "ovejas"],
  "minecraft:goat": [["minecraft:wheat"], "cabras"], "minecraft:pig": [["minecraft:carrot", "minecraft:potato", "minecraft:beetroot"], "cerdos"],
  "minecraft:chicken": [SEEDS, "gallinas"], "minecraft:rabbit": [["minecraft:carrot", "minecraft:golden_carrot", "minecraft:dandelion"], "conejos"],
};
const FEED_RESERVE = { "minecraft:wheat": 16, "minecraft:carrot": 16, "minecraft:wheat_seeds": 16 };
const PRODUCT = /_wool$|^minecraft:(egg|brown_egg|blue_egg|feather|leather|(cooked_)?(beef|porkchop|mutton|chicken|rabbit)|rabbit_hide|rabbit_foot|goat_horn)$/;
const COLORS = ["white", "orange", "magenta", "light_blue", "yellow", "lime", "pink", "gray", "light_gray", "cyan", "purple", "blue", "brown", "green", "red", "black"];

/** Como safe, pero sin anotar nada: son cosas que segun el animal pueden no existir. */
function maybe(fn) {
  try {
    return fn();
  } catch {
    return undefined;
  }
}

const has = (animal, component) => !!maybe(() => animal.getComponent(component));

function around(dimension, center, radius, type) {
  return safe("animales", () => dimension.getEntities({ location: center, maxDistance: radius, ...(type ? { type } : {}) }))
    ?.filter((e) => ANIMALS[e.typeId]) ?? [];
}

/** Nunca los que tienen nombre, estan atados o llevan a alguien. */
function untouchable(animal) {
  return !!animal.nameTag || !!maybe(() => animal.getComponent("minecraft:leashable").isLeashed)
    || !!maybe(() => animal.getComponent("minecraft:rideable").getRiders().length);
}

const byDistance = (rocco) => (a, b) => dist2(a.location, rocco.location) - dist2(b.location, rocco.location);

// ---------------------------------------------------------------- esquilar

const woolly = (rocco, center) => around(rocco.dimension, center, RANCH_RADIUS, "minecraft:sheep")
  .filter((s) => !has(s, "minecraft:is_sheared") && !has(s, "minecraft:is_baby") && !untouchable(s)).sort(byDistance(rocco));

const isShears = (id) => id === "minecraft:shears";

/** Devuelve cuantas esquilo, o -1 si habia ovejas y no tiene con que. */
export function* shear(rocco, errand, center) {
  const sheep = woolly(rocco, center).slice(0, MAX_SHEAR);
  if (!sheep.length) return 0;
  const shears = () => carried(rocco).find((c) => isShears(c.stack.typeId));
  if (!shears()) yield* fetchFrom(rocco, errand, isShears, 1);
  if (!shears()) yield* craft(rocco, errand, parse("tijeras"), 1, { quiet: true });
  if (!shears()) return -1;
  let n = 0;
  for (const one of sheep) {
    const tool = shears();
    if (!tool) break;
    if (!(yield* goTo(rocco, one, 2.2, { seconds: 10 })) || !one.isValid) continue;
    yield* gesture(rocco, "interact", one, () => {
      if (!one.isValid || has(one, "minecraft:is_sheared")) return;
      const color = COLORS[Number(maybe(() => one.getComponent("minecraft:color").value) ?? 0)] ?? "white";
      one.triggerEvent("minecraft:on_sheared");
      // Como a un jugador: la lana salta al piso (despues la junta) y las tijeras se gastan.
      rocco.dimension.spawnItem(new ItemStack("minecraft:" + color + "_wool", 1 + Math.floor(Math.random() * 3)), one.location);
      noise(rocco, "mob.sheep.shear", one.location);
      wear(rocco, tool.slot);
      n++;
    }, "minecraft:shears");
  }
  return n;
}

/** "Esquila las ovejas". */
export function* shearChore(rocco, errand) {
  const center = { ...rocco.location };
  const n = yield* shear(rocco, errand, center);
  if (n > 0) {
    yield* rest(10);
    yield* pickUp(rocco, errand, { center, radius: RANCH_RADIUS, test: (id) => PRODUCT.test(id), quiet: true });
    tell(rocco, "shear_done", { count: n }, "smug");
  } else tell(rocco, n < 0 ? "home_need_shears" : "shear_none", {}, n < 0 ? "think" : "bored");
}

// ---------------------------------------------------------------- crias

const ready = (animal) => !has(animal, "minecraft:is_baby") && Date.now() - Number(maybe(() => animal.getDynamicProperty("rocco:bred")) ?? 0) > BREED_REST;

function born(rocco, a, b) {
  const at = { x: (a.location.x + b.location.x) / 2, y: a.location.y, z: (a.location.z + b.location.z) / 2 };
  const baby = safe("cria", () => rocco.dimension.spawnEntity(a.typeId, at));
  if (!baby) return false;
  if (!has(baby, "minecraft:is_baby")) maybe(() => baby.triggerEvent("minecraft:entity_born"));
  // Sale parecida a uno de los dos.
  const parent = Math.random() < 0.5 ? a : b;
  maybe(() => { baby.getComponent("minecraft:color").value = parent.getComponent("minecraft:color").value; });
  maybe(() => baby.setProperty("minecraft:climate_variant", parent.getProperty("minecraft:climate_variant")));
  for (const one of [a, b]) {
    safe("descanso", () => one.setDynamicProperty("rocco:bred", Date.now()));
    for (let i = 0; i < 3; i++) {
      safe("corazon", () => rocco.dimension.spawnParticle("minecraft:heart_particle",
        { x: one.location.x + Math.random() - 0.5, y: one.location.y + 1 + Math.random() * 0.4, z: one.location.z + Math.random() - 0.5 }));
    }
  }
  return true;
}

/**
 * Les da de comer de a pares para que tengan crias. { pairs, seen, food (lo que falto) }.
 * 'cap': cuidando la casa no pasa de tantos por especie.
 */
export function* breed(rocco, errand, center, { only = "", cap = 0 } = {}) {
  const bag = inventoryOf(rocco);
  const out = { pairs: 0, seen: false, food: undefined };
  const groups = new Map();
  for (const animal of around(rocco.dimension, center, RANCH_RADIUS)) {
    if (only && animal.typeId !== "minecraft:" + only) continue;
    if (!groups.has(animal.typeId)) groups.set(animal.typeId, []);
    groups.get(animal.typeId).push(animal);
  }
  for (const [type, all] of groups) {
    const adults = all.filter(ready).sort(byDistance(rocco));
    let pairs = Math.min(Math.floor(adults.length / 2), MAX_PAIRS - out.pairs);
    if (cap) pairs = Math.min(pairs, cap - all.length);
    if (pairs <= 0) continue;
    out.seen = true;
    const eats = (id) => ANIMALS[type][0].includes(id);
    if (count(bag, (s) => eats(s.typeId)) < 2) yield* fetchFrom(rocco, errand, eats, pairs * 2);
    pairs = Math.min(pairs, Math.floor(count(bag, (s) => eats(s.typeId)) / 2));
    if (pairs <= 0) {
      out.food ??= ANIMALS[type][0][0];
      continue;
    }
    for (let i = 0; i < pairs; i++) {
      const couple = [adults[i * 2], adults[i * 2 + 1]];
      let fed = 0;
      for (const animal of couple) {
        if (!animal.isValid || !(yield* goTo(rocco, animal, 2.2, { seconds: 10 }))) break;
        const food = carried(rocco).find((c) => eats(c.stack.typeId))?.stack.typeId;
        if (!food) break;
        yield* gesture(rocco, "interact", animal, () => {
          if (!animal.isValid || !take(bag, (s) => s.typeId === food, 1).length) return;
          noise(rocco, "random.eat", animal.location, 0.6);
          fed++;
        }, food);
      }
      if (fed === 2 && couple.every((c) => c.isValid) && born(rocco, couple[0], couple[1])) out.pairs++;
    }
  }
  return out;
}

/** "Cria las vacas", "dales de comer a los animales". */
export function* breedChore(rocco, errand, text) {
  const only = /\b(animales|todos|todo|bichos)\b/.test(text) ? "" : animalIn(text);
  const result = yield* breed(rocco, errand, { ...rocco.location }, { only });
  if (result.pairs) tell(rocco, "breed_done", { count: result.pairs }, "smug");
  else if (result.food) tell(rocco, "breed_need_food", { food: itemText(result.food) }, "think");
  else if (result.seen) tell(rocco, "breed_failed", {}, "sad");
  else tell(rocco, only ? "breed_no_pair" : "breed_no_animals", { animal: ANIMALS["minecraft:" + only]?.[1] ?? text }, "bored");
}

// ---------------------------------------------------------------- los que sobran

function* cull(rocco, errand, center) {
  const groups = new Map();
  for (const animal of around(rocco.dimension, center, RANCH_RADIUS)) {
    if (has(animal, "minecraft:is_baby")) continue;
    if (!groups.has(animal.typeId)) groups.set(animal.typeId, []);
    groups.get(animal.typeId).push(animal);
  }
  const victims = [];
  for (const group of groups.values()) {
    const over = group.length - CAP;
    if (over <= 0) continue;
    // Los mas lejos del centro primero: los del medio del corral quedan.
    victims.push(...group.filter((a) => !untouchable(a)).sort((a, b) => dist2(b.location, center) - dist2(a.location, center)).slice(0, over));
  }
  if (!victims.length) return 0;
  if (!errand.warnedCull) {
    errand.warnedCull = true;
    tell(rocco, "home_cull_notice", { animal: ANIMALS[victims[0].typeId][1], cap: CAP }, "serious");
  }
  let n = 0;
  for (const animal of victims.slice(0, MAX_CULL)) {
    for (let hits = 0; hits < 6 && animal.isValid; hits++) {
      if (!(yield* goTo(rocco, animal, 2, { seconds: 8 })) || !animal.isValid) break;
      play(rocco, "attack_swing");
      yield* rest(6);
      const health = maybe(() => animal.getComponent("minecraft:health").currentValue) ?? 0;
      safe("sacar", () => animal.applyDamage(6, { cause: /** @type {any} */ ("entityAttack"), damagingEntity: rocco }));
      if (health <= 6) {
        n++;
        break;
      }
      yield* rest(12);
    }
  }
  yield* rest(20);
  return n;
}

// ---------------------------------------------------------------- cuidar la casa

/**
 * Se queda ahi haciendo vueltas: la huerta, los animales y un descanso cerca del centro. 'duty': home (todo),
 * crops (la huerta) o animals. Cuando volves te cuenta lo que hizo.
 */
export function* caretaker(rocco, errand, center, duty) {
  const done = { harvested: 0, pairs: 0, sheared: 0, culled: 0 };
  let lastNear = now();
  let away = false;
  const watch = () => {
    const o = errand.player;
    const near = !!o && o.dimension.id === rocco.dimension.id && dist2(o.location, center) < AWAY_DISTANCE * AWAY_DISTANCE;
    if (!near) {
      if (now() - lastNear > AWAY_TICKS) away = true;
      return;
    }
    if (away) report(rocco, done);
    away = false;
    lastNear = now();
    // Mientras estas cerca ya lo ves: el resumen cuenta desde que te vas.
    for (const key of Object.keys(done)) done[key] = 0;
  };
  for (;;) {
    watch();
    if (duty !== "animals") done.harvested += yield* farm(rocco, errand, center, { tend: true, keepAlso: duty === "home" ? FEED_RESERVE : {} });
    watch();
    if (duty !== "crops") {
      const n = yield* shear(rocco, errand, center);
      if (n > 0) done.sheared += n;
      else if (n < 0 && !errand.warnedShears) {
        errand.warnedShears = true;
        tell(rocco, "home_need_shears", {}, "think");
      }
      done.pairs += (yield* breed(rocco, errand, center, { cap: CAP })).pairs;
      done.culled += yield* cull(rocco, errand, center);
      const product = (id) => PRODUCT.test(id);
      yield* pickUp(rocco, errand, { center, radius: RANCH_RADIUS, test: product, quiet: true });
      if (count(inventoryOf(rocco), (s) => product(s.typeId))) yield* deposit(rocco, errand, (s) => product(s.typeId), { quiet: true });
    }
    watch();
    for (let t = 0; t < REST_TICKS; t++) {
      if (t % 100 === 0 && dist2(rocco.location, center) > 36) yield* goTo(rocco, center, 3);
      if (t % 20 === 0) watch();
      yield;
    }
  }
}

function report(rocco, done) {
  const parts = [];
  if (done.harvested) parts.push("coseche " + done.harvested + (done.harvested === 1 ? " cosa" : " cosas"));
  if (done.pairs) parts.push(done.pairs === 1 ? "nacio una cria" : "nacieron " + done.pairs + " crias");
  if (done.sheared) parts.push("esquile " + done.sheared + (done.sheared === 1 ? " oveja" : " ovejas"));
  if (done.culled) parts.push("saque " + done.culled + (done.culled === 1 ? " animal que sobraba" : " animales que sobraban"));
  if (!parts.length) return;
  const text = parts.length > 1 ? parts.slice(0, -1).join(", ") + " y " + parts[parts.length - 1] : parts[0];
  rt(rocco).lastIdle = now();
  tell(rocco, "home_report", { done: text }, "smug");
}
