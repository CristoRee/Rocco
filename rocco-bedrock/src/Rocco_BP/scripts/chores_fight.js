// Pelear por orden, comer, tomar pociones, ponerse lo mejor que lleva y abrir puertas
// (RoccoActions de Java: attack, eat, drinkPotion, equip y open).
import { play, rt, say, setFace, sound, ownerId } from "./rocco.js";
import { dist2, now, safe } from "./util.js";
import { line } from "./offline.js";
import { goTo, lookTo, halt } from "./walk.js";
import { gesture, rest, show, tell } from "./errand.js";
import { carried, count, keep, take } from "./bag.js";
import { inventoryOf, isFood } from "./items.js";
import { armorValue, attackAnim, equipFrom, gear, gearSlot, weaponDamage } from "./combat.js";
import { entityIn, itemText } from "./names.js";
import { blockAt, findBlocks } from "./storage.js";
import { noise } from "./dig.js";

const monster = (e) => !!safe("familia", () => e.getComponent("minecraft:type_family")?.hasTypeFamily("monster"));
const alive = (e) => e.isValid && (safe("vida", () => e.getComponent("minecraft:health")?.currentValue) ?? 0) > 0;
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
  return !!e.nameTag || /villager|wandering_trader/.test(e.typeId) || e.typeId === "minecraft:player"
    || safe("manso", () => e.getComponent("minecraft:tameable")?.isTamed) === true;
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

const ARROW = (s) => s.typeId === "minecraft:arrow";

function* shoot(rocco, target) {
  halt(rocco);
  lookTo(rocco, target.location);
  const crossbow = gear(rocco).main === "minecraft:crossbow";
  yield* rest(Math.max(10, play(rocco, crossbow ? "crossbow_charge" : "bow_draw")));
  if (!alive(target) || !take(inventoryOf(rocco), ARROW, 1).length) return;
  lookTo(rocco, target.location);
  const from = { x: rocco.location.x, y: rocco.location.y + 0.8, z: rocco.location.z };
  const to = { x: target.location.x - from.x, y: target.location.y + 0.7 - from.y, z: target.location.z - from.z };
  const flat = Math.hypot(to.x, to.z);
  const len = Math.hypot(flat, to.y) || 1;
  from.x += (to.x / len) * 0.8;
  from.z += (to.z / len) * 0.8;
  safe("flecha", () => {
    const arrow = rocco.dimension.spawnEntity("minecraft:arrow", from);
    const flight = arrow.getComponent("minecraft:projectile");
    flight.owner = rocco;
    // Un poco para arriba segun la distancia, por la caida.
    const speed = 2.4;
    flight.shoot({ x: (to.x / len) * speed, y: (to.y / len) * speed + flat * 0.022, z: (to.z / len) * speed });
  });
  noise(rocco, crossbow ? "crossbow.shoot" : "random.bow", rocco.location, 0.8);
  yield* rest(Math.max(8, play(rocco, crossbow ? "crossbow_shoot" : "bow_release")));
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
  // Pegarle hace que le peguen: no tiene que soltar la pelea por eso.
  errand.fighting = true;
  const until = now() + 20 * 60;
  while (alive(target) && now() < until) {
    if (target.dimension.id !== rocco.dimension.id || dist2(target.location, rocco.location) > 40 * 40) break;
    setFace(rocco, "angry", 40);
    const far = Math.sqrt(dist2(target.location, rocco.location));
    if (/bow$/.test(gear(rocco).main ?? "") && far > 3 && far < 18 && count(inventoryOf(rocco), ARROW)) {
      yield* shoot(rocco, target);
      continue;
    }
    if (!(yield* goTo(rocco, target, 2, { seconds: 12, blink: false }))) {
      if (!alive(target) || !(yield* goTo(rocco, target, 2, { seconds: 3 }))) break;
    }
    lookTo(rocco, target.location);
    const ticks = play(rocco, attackAnim(rocco));
    yield* rest(5);
    if (alive(target) && dist2(target.location, rocco.location) < 3.4 * 3.4) {
      safe("golpe", () => target.applyDamage(weaponDamage(rocco), { cause: "entityAttack", damagingEntity: rocco }));
      noise(rocco, "game.player.attack.strong", target.location, 0.6);
    }
    yield* rest(Math.max(8, Math.min(ticks, 16) - 5));
  }
  errand.fighting = false;
  if (!alive(target)) say(rocco, line("combat_win"), "smug");
}

// ---------------------------------------------------------------- comer

const BEST = ["golden_carrot", "cooked_beef", "cooked_porkchop", "asado_de_tira", "bondiola_asada", "costillitas_de_cordero", "cooked_mutton", "cooked_salmon",
  "baked_potato", "bread", "cooked_chicken", "cooked_rabbit", "cooked_cod", "torta_frita", "carrot", "apple"];
const BAD = /rotten|spider_eye|poisonous|pufferfish|chorus/;
const GOLDEN = /golden_apple$/;

function heal(rocco, amount) {
  const health = rocco.getComponent("minecraft:health");
  if (health) safe("curar", () => health.setCurrentValue(Math.min(health.effectiveMax, health.currentValue + amount)));
}

function ownFood(rocco, ask) {
  const food = carried(rocco).filter((c) => isFood(c.stack) && !/mate/.test(c.stack.typeId));
  if (ask.found) return food.find((c) => ask.test(c.stack.typeId))?.stack.typeId;
  const rank = (id) => { const i = BEST.indexOf(id.split(":")[1]); return i < 0 ? 50 : i; };
  return food.map((c) => c.stack.typeId).filter((id) => !BAD.test(id) && !GOLDEN.test(id)).sort((a, b) => rank(a) - rank(b))[0];
}

function* chew(rocco, id) {
  const bad = BAD.test(id);
  halt(rocco);
  show(rocco, id);
  setFace(rocco, bad ? "sad" : "bliss", 70);
  const ticks = play(rocco, bad ? "food_eat_bad" : "food_eat");
  yield* rest(12);
  sound(rocco, "rocco.chew", 0.8);
  yield* rest(Math.max(4, ticks - 12));
  show(rocco, undefined);
  if (!bad) heal(rocco, 6);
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
    const all = around(rocco, undefined, 12).filter((e) => monster(e) && !somebodys(e)).slice(0, 6);
    if (!all.length) {
      tell(rocco, "attack_none", {}, "bored");
      return;
    }
    for (const victim of all) yield* swallow(rocco, victim);
    return;
  }
  if (type) {
    const victim = around(rocco, errand.player, 12).find((e) => e.typeId === type && (!somebodys(e) || (e.nameTag && text.includes(e.nameTag.toLowerCase()))));
    if (victim) yield* swallow(rocco, victim);
    else tell(rocco, "attack_none", {}, "think");
    return;
  }
  const own = ownFood(rocco, ask);
  if (own && take(inventoryOf(rocco), (s) => s.typeId === own, 1).length) {
    yield* chew(rocco, own);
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
function potionOf(stack) {
  if (stack.typeId !== "minecraft:potion") return undefined;
  const id = String(safe("pocion", () => stack.getComponent("minecraft:potion")?.potionEffectType?.id) ?? "").toLowerCase();
  if (/heal/.test(id) && !/harm/.test(id)) return { kind: "heal", hp: /strong/.test(id) ? 8 : 4 };
  if (/regen/.test(id)) return { kind: "regen", effect: "regeneration", ticks: 900 };
  if (/fire/.test(id)) return { kind: "fire", effect: "fire_resistance", ticks: 3600 };
  if (/strength/.test(id)) return { kind: "strength", effect: "strength", ticks: 3600 };
  if (/swift|speed/.test(id)) return { kind: "speed", effect: "speed", ticks: 3600 };
  return undefined;
}

export function* drinkPotion(rocco, errand, text) {
  const all = carried(rocco).map((c) => ({ ...c, potion: potionOf(c.stack) })).filter((c) => c.potion);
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
  inventoryOf(rocco).setItem(pick.slot, undefined);
  halt(rocco);
  show(rocco, "minecraft:potion");
  const ticks = play(rocco, "potion_drink");
  yield* rest(30);
  if (pick.potion.hp) heal(rocco, pick.potion.hp);
  else safe("efecto", () => rocco.addEffect(pick.potion.effect, pick.potion.ticks, { amplifier: 0 }));
  yield* rest(Math.max(2, ticks - 30));
  show(rocco, undefined);
}

// ---------------------------------------------------------------- equiparse

const value = (slot, id) => (!id ? -1 : slot === "off" ? 1 : slot === "main" ? weaponDamage(undefined, id) : armorValue(slot, id));

/** Se pone lo mejor que lleve en su cofre. */
export function equipBest(rocco) {
  let changed = false;
  for (const slot of ["head", "chest", "legs", "feet", "main", "off"]) {
    let best = value(slot, gear(rocco)[slot]);
    let id;
    for (const { stack } of carried(rocco)) {
      if (gearSlot(stack.typeId) !== slot || value(slot, stack.typeId) <= best) continue;
      best = value(slot, stack.typeId);
      id = stack.typeId;
    }
    if (id) changed = wearOne(rocco, (x) => x === id, false) || changed;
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
