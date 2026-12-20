// Pelear por orden, comer, tomar pociones, ponerse lo mejor que lleva y abrir puertas
// (RoccoActions de Java: attack, eat, drinkPotion, equip y open).
import { ItemStack } from "@minecraft/server";
import { play, rt, say, setFace, sound, ownerId } from "./rocco.js";
import { dist2, now, safe, tamed } from "./util.js";
import { line } from "./offline.js";
import { goTo, lookTo, halt } from "./walk.js";
import { gesture, rest, show, tell } from "./errand.js";
import { carried, count, keep, take } from "./bag.js";
import { inventoryOf, isFood } from "./items.js";
import { BAD_FOOD, consumeAnim, consumed, potionOf, saturationOf } from "./consume.js";
import { equipFrom, gear, gearDetails, gearSlot, gearValue } from "./combat.js";
import { alive, brawl } from "./fight.js";
import { entityIn, itemText } from "./names.js";
import { blockAt, findBlocks } from "./storage.js";
import { noise } from "./dig.js";

const monster = (e) => !!safe("familia", () => e.getComponent("minecraft:type_family")?.hasTypeFamily("monster"));
const living = (e) => !e.typeId.startsWith("rocco:") && !/^minecraft:(armor_stand|item|arrow|xp_orb|npc)$/.test(e.typeId) && alive(e);

/** Los que andan cerca de Rocco o tuyo, del mas cercano al mas lejano. */
function around(rocco, player, radius = 24) {
  const found = new Map();
  for (const [center, r] of [[rocco, radius], [player, 16]]) {
    if (!center?.isValid || center.dimension.id !== rocco.dimension.id) continue;
    for (const e of safe("cerca", () => rocco.dimension.getEntities({ location: center.location, maxDistance: r })) ?? []) {
      if (e.id !== player?.id && living(e)) found.set(e.id, e);
    }
  }
  return [...found.values()].sort((a, b) => dist2(a.location, rocco.location) - dist2(b.location, rocco.location));
}

/** Aldeanos, bichos con nombre y mascotas: son de alguien. */
function somebodys(e) {
  return !!e.nameTag || /villager|wandering_trader/.test(e.typeId) || e.typeId === "minecraft:player" || tamed(e);
}

// ---------------------------------------------------------------- atacar

const WEAPONS = [["arco", /^minecraft:bow$/], ["ballesta", /^minecraft:crossbow$/], ["espada", /_sword$/], ["hacha", /_axe$/], ["tridente", /^minecraft:trident$/]];

/** "Con el arco", "usa la espada": se pone esa arma si la lleva (la de antes vuelve a su cofre). */
function drawWeapon(rocco, text) {
  const kind = WEAPONS.find(([word]) => text.includes(word))?.[1];
  if (kind) wearOne(rocco, (id) => kind.test(id) && gearSlot(id) === "main", gear(rocco).main && kind.test(gear(rocco).main));
}

function wearOne(rocco, test, already) {
  if (already) return false;
  const [stack] = take(inventoryOf(rocco), (s) => test(s.typeId), 1);
  if (!stack) return false;
  const old = equipFrom(rocco, undefined, stack, true);
  if (old) keep(rocco, old);
  return true;
}

export function findTarget(rocco, player, text) {
  const type = entityIn(text);
  const looked = safe("mira", () => player.getEntitiesFromViewDirection({ maxDistance: 32 }))?.map((h) => h.entity).find((e) => living(e));
  if (looked && (!type || looked.typeId === type)) return looked;
  const near = around(rocco, player);
  if (type) return near.find((e) => e.typeId === type);
  // Nombro algo que no conocemos: quizas es el nombre de alguien.
  return near.find((e) => e.nameTag && text.includes(e.nameTag.toLowerCase())) ?? near.find(monster);
}

export function* attack(rocco, errand, text) {
  drawWeapon(rocco, text);
  const target = findTarget(rocco, errand.player, text);
  if (!target) {
    tell(rocco, "attack_none", {}, "think");
    return;
  }
  if (target.id === ownerId(rocco)) {
    tell(rocco, "attack_owner", {}, "smug");
    return;
  }
  yield* brawl(rocco, errand, target);
}

// ---------------------------------------------------------------- comer

/** Trae efectos o gasta algo valioso: solo si se lo piden. */
const NOT_PLAIN = /golden_apple$|suspicious_stew|:chicken$|roco_cola/;

/** De lo que lleva, lo que le pidieron; si no, la comida comun que mas lo sacia. */
export function ownFood(rocco, ask) {
  const food = carried(rocco).filter((c) => isFood(c.stack) && !/mate/.test(c.stack.typeId));
  if (ask?.found) return food.find((c) => ask.test(c.stack.typeId))?.stack.typeId;
  return food.map((c) => c.stack.typeId).filter((id) => !BAD_FOOD.test(id) && !NOT_PLAIN.test(id)).sort((a, b) => saturationOf(b) - saturationOf(a))[0];
}

/** Come algo que lleva encima. */
export function* eatOwn(rocco, errand, id) {
  // Que le peguen no lo frena con el bocado en la boca.
  errand.fighting = true;
  if (take(inventoryOf(rocco), (s) => s.typeId === id, 1).length) yield* chew(rocco, id);
}

function* chew(rocco, id) {
  const bad = BAD_FOOD.test(id);
  halt(rocco);
  show(rocco, id);
  setFace(rocco, bad ? "sad" : "bliss", 70);
  const ticks = play(rocco, bad ? "food_eat_bad" : "food_eat");
  yield* rest(12);
  sound(rocco, "rocco.chew", 0.8);
  yield* rest(Math.max(4, ticks - 12));
  show(rocco, undefined);
  consumed(rocco, new ItemStack(id, 1));
}

/** Se los traga enteros (la animacion abre la tapa y se los come). */
function* swallow(rocco, victim) {
  if (!(yield* goTo(rocco, victim, 2.2, { seconds: 15 })) || !victim.isValid) return false;
  halt(rocco);
  lookTo(rocco, victim.location);
  const ticks = play(rocco, "swallowterror");
  yield* rest(40);
  if (alive(victim) && dist2(victim.location, rocco.location) < 5 * 5) {
    const most = safe("vida", () => victim.getComponent("minecraft:health").effectiveMax) ?? 20;
    safe("tragar", () => victim.applyDamage(most * 4, { cause: "entityAttack", damagingEntity: rocco }));
  }
  yield* rest(4);
  sound(rocco, "rocco.gulp_big", 1);
  yield* rest(Math.max(4, ticks - 44));
  return true;
}

export function* eat(rocco, errand, text, ask) {
  errand.fighting = true;
  const type = entityIn(text);
  if (/\b(todos|todas|mobs?|monstruos?|bichos malos|enemigos?|hostiles?)\b/.test(text)) {
    const all = around(rocco, errand.player, 16).filter((e) => monster(e) && !somebodys(e)).slice(0, 6);
    if (!all.length) {
      tell(rocco, "attack_none", {}, "bored");
      return;
    }
    for (const victim of all) yield* swallow(rocco, victim);
    return;
  }
  if (type) {
    const victim = around(rocco, errand.player).find((e) => e.typeId === type && (!somebodys(e) || (e.nameTag && text.includes(e.nameTag.toLowerCase()))));
    if (victim) yield* swallow(rocco, victim);
    else tell(rocco, "attack_none", {}, "think");
    return;
  }
  const own = ownFood(rocco, ask);
  if (own) {
    yield* eatOwn(rocco, errand, own);
    return;
  }
  // Algo de comer tirado en el piso.
  const drops = (safe("piso", () => rocco.dimension.getEntities({ type: "minecraft:item", location: rocco.location, maxDistance: 10 })) ?? [])
    .filter((e) => { const s = e.getComponent("minecraft:item")?.itemStack; return isFood(s) && (!ask.found || ask.test(s.typeId)); });
  for (const drop of drops) {
    if (!(yield* goTo(rocco, drop, 1.6, { seconds: 10 })) || !drop.isValid) continue;
    const stack = drop.getComponent("minecraft:item").itemStack;
    const at = { ...drop.location };
    drop.remove();
    if (stack.amount > 1) {
      stack.amount -= 1;
      rocco.dimension.spawnItem(stack, at);
    }
    yield* chew(rocco, stack.typeId);
    return;
  }
  if (ask.found) tell(rocco, "cook_dont_have", { item: ask.id ? itemText(ask.id) : ask.name }, "bored");
  else tell(rocco, "fetch_none", { item: "comida" }, "bored");
}

// ---------------------------------------------------------------- pociones

/** Que hace cada una en el: [vida que le da, efecto, ticks]. Las que no estan, no las toma. */
export function* drinkPotion(rocco, errand, text) {
  const all = carried(rocco).map((c) => ({ ...c, potion: potionOf(c.stack) })).filter((c) => c.potion && !c.potion.bad);
  const named = /\b(cura\w*|vida|salud|heal\w*)\b/.test(text) ? "heal" : /\bregen\w*\b/.test(text) ? "regen" : /\b(fuego|lava)\b/.test(text) ? "fire"
    : /\bfuerza\b/.test(text) ? "strength" : /\b(velocidad|rapidez)\b/.test(text) ? "speed" : undefined;
  const health = rocco.getComponent("minecraft:health");
  const hurt = !!health && health.currentValue < health.effectiveMax;
  const pick = named ? all.find((c) => c.potion.kind === named)
    : (hurt && (all.find((c) => c.potion.kind === "heal") ?? all.find((c) => c.potion.kind === "regen"))) || all[0];
  if (!pick) {
    tell(rocco, "potion_none", {}, "think");
    return;
  }
  yield* sip(rocco, errand, pick);
}

/** Se toma esa pocion de las que lleva: { slot, stack }. */
export function* sip(rocco, errand, pick) {
  errand.fighting = true;
  if (inventoryOf(rocco).getItem(pick.slot)?.typeId !== pick.stack.typeId) return;
  inventoryOf(rocco).setItem(pick.slot, undefined);
  halt(rocco);
  show(rocco, "minecraft:potion");
  const ticks = play(rocco, consumeAnim(pick.stack));
  yield* rest(30);
  consumed(rocco, pick.stack);
  yield* rest(Math.max(2, ticks - 30));
  show(rocco, undefined);
}

// ---------------------------------------------------------------- equiparse

const magicOf = (stack) => safe("encantamientos", () => stack.getComponent("minecraft:enchantable")?.getEnchantments())?.map((e) => [e.type.id, e.level]) ?? [];

/** Se pone lo mejor que lleve en su cofre. */
export function equipBest(rocco) {
  let changed = false;
  for (const slot of ["head", "chest", "legs", "feet", "main", "off"]) {
    let best = gearValue(slot, gear(rocco)[slot], gearDetails(rocco, slot).e);
    let pick;
    for (const c of carried(rocco)) {
      if (gearSlot(c.stack.typeId) !== slot) continue;
      const worth = gearValue(slot, c.stack.typeId, magicOf(c.stack));
      if (worth <= best) continue;
      best = worth;
      pick = c;
    }
    if (!pick) continue;
    inventoryOf(rocco).setItem(pick.slot, undefined);
    const old = equipFrom(rocco, undefined, pick.stack, true);
    if (old) keep(rocco, old);
    changed = true;
  }
  if (!changed) tell(rocco, "equip_nothing", {}, "bored");
  else if (rt(rocco).pose === "stand") setFace(rocco, "smug", 60);
}

// ---------------------------------------------------------------- puertas

const WOODS = ["oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry", "pale_oak", "bamboo", "crimson", "warped"];
const DOORS = ["minecraft:wooden_door", "minecraft:trapdoor", "minecraft:fence_gate"]
  .concat(...WOODS.map((w) => [w + "_door", w + "_trapdoor", w + "_fence_gate"].map((n) => "minecraft:" + n)));

export function* openDoor(rocco, errand) {
  const at = findBlocks(rocco.dimension, rocco.location, DOORS, 10, 3)[0];
  if (!at) {
    tell(rocco, "break_not_found", { item: "una puerta" }, "bored");
    return;
  }
  if (!(yield* goTo(rocco, at, 2.2))) return;
  yield* gesture(rocco, "interact", at, () => {
    const door = blockAt(rocco.dimension, at);
    const open = door?.permutation.getState("open_bit");
    if (open === undefined) return;
    door.setPermutation(door.permutation.withState("open_bit", !open));
    noise(rocco, open ? "random.door_close" : "random.door_open", at, 0.8);
  });
}
