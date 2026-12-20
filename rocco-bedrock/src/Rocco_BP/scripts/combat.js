// Pelear y el equipo (armadura y armas que se ven en el modelo).
//
// El equipo se guarda en Rocco como ids de items. Lo que se ve lo eligen las propiedades
// rocco:armor_*, rocco:weapon y rocco:shield (los controladores de dibujo usan la textura de
// cada material, como RoccoGearLayer de Java).
import { system, ItemStack, EnchantmentType } from "@minecraft/server";
import { ARMOR_MATERIALS, WEAPON_KINDS, WEAPON_MATERIALS } from "./gen/anims.js";
import { rt, play, say, setFace, data, setData, json, setJson, ownerId, state, sound } from "./rocco.js";
import { line } from "./offline.js";
import { now, safe } from "./util.js";
import { giveToPlayer, roccoTool } from "./items.js";
import { showOff, stopAll } from "./activities.js";
import { pauseErrand } from "./errand.js";
import { dropCooking } from "./cooking.js";
import { trucoOf, end as endTruco } from "./truco/session.js";

const SLOTS = ["head", "chest", "legs", "feet"];
const SLOT_SUFFIX = { head: "_helmet", chest: "_chestplate", legs: "_leggings", feet: "_boots" };
const ARMOR_POINTS = {
  leather: [1, 3, 2, 1], chainmail: [2, 5, 4, 1], iron: [2, 6, 5, 2], gold: [2, 5, 3, 1],
  diamond: [3, 8, 6, 3], netherite: [3, 8, 6, 3], turtle: [2, 0, 0, 0], copper: [2, 4, 3, 1],
};
// Lo que suma cada arma, como en Java (RoccoGear), a los 2 de la piña de Rocco.
const PUNCH_DAMAGE = 2;
const WEAPON_DAMAGE = {
  weapon_sword: { wood: 3, stone: 4, copper: 4, iron: 5, gold: 3, diamond: 6, netherite: 7 },
  weapon_axe: { wood: 6, stone: 8, copper: 8, iron: 8, gold: 6, diamond: 8, netherite: 9 },
};
const TOUGHNESS = { diamond: 2, netherite: 3 };

function materialOf(id) {
  const name = id.replace("minecraft:", "");
  if (name.startsWith("chainmail")) return "chainmail";
  if (name.startsWith("golden")) return "gold";
  if (name.startsWith("wooden")) return "wood";
  for (const m of ["leather", "iron", "diamond", "netherite", "stone", "turtle", "copper"]) if (name.startsWith(m)) return m;
  return null;
}

/** Con que textura se dibuja: el cobre no tiene una propia y va con la de hierro (como en Java). */
const lookOf = (material) => (material === "copper" ? "iron" : material);

/** Para que hueco sirve ese item (o null si no es equipo de Rocco). */
export function gearSlot(id) {
  if (!id) return null;
  for (const slot of SLOTS) if (id.endsWith(SLOT_SUFFIX[slot]) && materialOf(id)) return slot;
  if (id === "minecraft:turtle_helmet") return "head";
  if (id === "minecraft:shield") return "off";
  if (/_(sword|axe)$/.test(id) && materialOf(id)) return "main";
  if (id === "minecraft:trident" || id === "minecraft:bow" || id === "minecraft:crossbow" || id === "rocco:botella_rota") return "main";
  return null;
}

export function gear(rocco) {
  return json(rocco, "gear", {});
}

function weaponLook(id) {
  if (!id) return null;
  if (id === "minecraft:trident") return { kind: "weapon_trident", mat: "special" };
  if (id === "minecraft:bow") return { kind: "weapon_bow", mat: "special" };
  if (id === "minecraft:crossbow") return { kind: "weapon_crossbow", mat: "special" };
  if (id === "rocco:botella_rota") return { kind: "weapon_bottle", mat: "special" };
  if (id.endsWith("_sword")) return { kind: "weapon_sword", mat: lookOf(materialOf(id)) };
  if (id.endsWith("_axe")) return { kind: "weapon_axe", mat: lookOf(materialOf(id)) };
  return null;
}

/** Pone en el modelo lo que tiene puesto. */
export function showGear(rocco) {
  const g = gear(rocco);
  safe("equipo", () => {
    for (const slot of SLOTS) {
      const mat = g[slot] ? lookOf(materialOf(g[slot])) : null;
      const index = mat ? ARMOR_MATERIALS.indexOf(mat) + 1 : 0;
      rocco.setProperty("rocco:armor_" + slot, Math.max(0, index));
    }
    rocco.setProperty("rocco:shield", g.off === "minecraft:shield");
  });
  if (!rt(rocco).showing) showInHand(rocco, g.main);
}

/** En la pata: las armas (tambien el hacha con la que tala) con su modelo 3D, y lo demas como item. */
export function showInHand(rocco, typeId) {
  const look = weaponLook(typeId);
  safe("arma", () => {
    rocco.setProperty("rocco:weapon", look ? WEAPON_KINDS.indexOf(look.kind) + 1 : 0);
    rocco.setProperty("rocco:weapon_mat", look ? Math.max(0, WEAPON_MATERIALS.indexOf(look.mat)) : 0);
  });
  roccoTool(rocco, look ? undefined : typeId);
}

/** Lo que no entra en el nombre del item: desgaste, encantamientos, nombre y color. */
function details(stack) {
  const out = {};
  const wear = safe("desgaste", () => stack.getComponent("minecraft:durability")?.damage);
  if (wear) out.d = wear;
  const magic = safe("encantamientos", () => stack.getComponent("minecraft:enchantable")?.getEnchantments());
  if (magic?.length) out.e = magic.map((x) => [x.type.id, x.level]);
  if (stack.nameTag) out.n = stack.nameTag;
  const color = safe("color", () => stack.getComponent("minecraft:dyeable")?.color);
  if (color) out.c = [color.red, color.green, color.blue];
  return out;
}

function rebuild(id, d = {}) {
  const stack = new ItemStack(id, 1);
  if (d.n) stack.nameTag = d.n;
  if (d.d) safe("desgaste", () => { stack.getComponent("minecraft:durability").damage = d.d; });
  if (d.e) safe("encantamientos", () => stack.getComponent("minecraft:enchantable").addEnchantments(
    d.e.map(([type, level]) => ({ type: new EnchantmentType(type), level }))));
  if (d.c) safe("color", () => { stack.getComponent("minecraft:dyeable").color = { red: d.c[0], green: d.c[1], blue: d.c[2] }; });
  return stack;
}

/** Saca una pieza y la devuelve como item, tal cual estaba. */
export function takeOff(rocco, slot) {
  const g = gear(rocco);
  if (!g[slot]) return undefined;
  const all = json(rocco, "gear_data", {});
  const stack = rebuild(g[slot], all[slot]);
  delete g[slot];
  delete all[slot];
  setJson(rocco, "gear", g);
  setJson(rocco, "gear_data", all);
  showGear(rocco);
  return stack;
}

/** Se pone eso (lo que tenia vuelve al jugador; con 'quiet' lo devuelve, para guardarlo). */
export function equipFrom(rocco, player, stack, quiet = false) {
  const slot = gearSlot(stack?.typeId);
  if (!slot) return false;
  const g = gear(rocco);
  const old = takeOff(rocco, slot);
  if (old && player) giveToPlayer(player, old);
  delete g[slot];
  g[slot] = stack.typeId;
  setJson(rocco, "gear", g);
  setJson(rocco, "gear_data", { ...json(rocco, "gear_data", {}), [slot]: details(stack) });
  showGear(rocco);
  if (stack.typeId !== "rocco:botella_rota" || !quiet) sound(rocco, "rocco.backpack_equip", 0.8);
  if (quiet) return old;
  if (showOff(rocco, "equip_proud")) setFace(rocco, "smug", 60);
  return true;
}

/** Le devuelve todo el equipo al jugador. */
export function unequipAll(rocco, player) {
  for (const slot of [...SLOTS, "main", "off"]) {
    const stack = takeOff(rocco, slot);
    if (stack) giveToPlayer(player, stack);
  }
}

// ---------------------------------------------------------------- a quien puede atacar

/** Las tres casillas del menu juntas: 1 hostiles, 2 pacificos, 4 jugadores. */
export function targetsOf(rocco) {
  const saved = data(rocco, "targets", undefined);
  return typeof saved === "number" ? saved : data(rocco, "hunt", true) ? 1 : 0;
}

export function applyTargets(rocco, mask) {
  setData(rocco, "targets", mask);
  safe("objetivos", () => rocco.triggerEvent("rocco:help_" + mask));
  safe("objetivos", () => rocco.triggerEvent(mask & 1 ? "rocco:hunt_on" : "rocco:hunt_off"));
}

function armorPoints(rocco) {
  const g = gear(rocco);
  let points = 0;
  SLOTS.forEach((slot, i) => {
    const mat = g[slot] ? materialOf(g[slot]) : null;
    if (mat && ARMOR_POINTS[mat]) points += ARMOR_POINTS[mat][i];
  });
  return points;
}

function weaponBonus(id) {
  if (id === "rocco:botella_rota") return 2;
  const look = weaponLook(id);
  if (look?.kind === "weapon_trident") return 8;
  return WEAPON_DAMAGE[look?.kind]?.[materialOf(id)] ?? 0;
}

/** Lo que saca con esa arma y esos encantamientos. */
export function weaponDamage(id, magic = [], target) {
  let damage = PUNCH_DAMAGE + weaponBonus(id);
  const family = (name) => !!target && !!safe("familia", () => target.getComponent("minecraft:type_family")?.hasTypeFamily(name));
  for (const [name, level] of magic) {
    if (/sharpness/.test(name)) damage += 0.5 * level + 0.5;
    else if (/smite/.test(name) && family("undead")) damage += 2.5 * level;
    else if (/bane_of/.test(name) && family("arthropod")) damage += 2.5 * level;
  }
  return damage;
}

/** Para elegir lo mejor que lleva: las armas por daño (el arco solo si no hay otra cosa) y la armadura por defensa. */
export function gearValue(slot, id, magic = []) {
  if (!id) return -1;
  const extra = magic.length;
  if (slot === "off") return 1 + extra;
  if (slot !== "main") {
    const material = materialOf(id);
    return (ARMOR_POINTS[material]?.[SLOTS.indexOf(slot)] ?? 0) * 10 + (TOUGHNESS[material] ?? 0) * 4 + extra;
  }
  if (/bow$/.test(id)) return 2 + extra;
  if (id === "minecraft:trident") return 17 + extra;
  return (/_axe$/.test(id) ? 9 : 10) + weaponBonus(id) + extra;
}

// ---------------------------------------------------------------- desgaste y encantamientos

/** Desgaste (d) y encantamientos (e) de lo que tiene puesto en ese lugar. */
export function gearDetails(rocco, slot) {
  return json(rocco, "gear_data", {})[slot] ?? {};
}

const limits = new Map();

function maxWear(id) {
  if (!limits.has(id)) {
    // En una variable: si nadie tiene el item, el juego lo tira y el componente deja de contestar.
    const stack = safe("desgaste", () => new ItemStack(id, 1));
    limits.set(id, safe("desgaste", () => stack?.getComponent("minecraft:durability")?.maxDurability) ?? 0);
    if (!stack) return 0;
  }
  return limits.get(id);
}

/** Se gasta un poco, como lo tuyo (Irrompible lo salva a veces). Devuelve true si se rompio. */
export function wearPart(rocco, slot, amount) {
  const g = gear(rocco);
  const max = g[slot] ? maxWear(g[slot]) : 0;
  if (!max) return false;
  const all = json(rocco, "gear_data", {});
  const mine = { ...all[slot] };
  const tough = mine.e?.find(([id]) => /unbreaking/.test(id))?.[1] ?? 0;
  const odds = tough ? (slot === "main" ? 1 / (tough + 1) : 0.6 + 0.4 / (tough + 1)) : 1;
  let worn = 0;
  for (let i = 0; i < amount; i++) if (Math.random() < odds) worn++;
  if (!worn) return false;
  mine.d = (mine.d ?? 0) + worn;
  const broken = mine.d >= max;
  if (broken) {
    delete g[slot];
    delete all[slot];
    setJson(rocco, "gear", g);
  } else all[slot] = mine;
  setJson(rocco, "gear_data", all);
  if (broken) {
    showGear(rocco);
    sound(rocco, "random.break", 0.8);
  }
  return broken;
}

/** Cuanto del golpe le frena la armadura (0 a 1), con sus encantamientos de proteccion. */
function protection(rocco, cause) {
  let magic = 0;
  for (const slot of SLOTS) {
    for (const [id, level] of gearDetails(rocco, slot).e ?? []) {
      if (/(^|:)protection$/.test(id)) magic += level;
      else if (/fire_protection/.test(id) && /fire|lava|magma/i.test(cause ?? "")) magic += level * 2;
      else if (/blast_protection/.test(id) && /explosion/i.test(cause ?? "")) magic += level * 2;
      else if (/projectile_protection/.test(id) && cause === "projectile") magic += level * 2;
    }
  }
  const through = (1 - Math.min(0.8, armorPoints(rocco) * 0.04)) * (1 - Math.min(20, magic) * 0.04);
  return 1 - through;
}

const WEARS_ARMOR = /entityAttack|projectile|[eE]xplosion|fire|lava|magma|contact|anvil|fallingBlock/;

function wearArmor(rocco, amount, cause) {
  if (!WEARS_ARMOR.test(cause ?? "")) return;
  const g = gear(rocco);
  for (const slot of SLOTS) {
    if (!g[slot] || (/fire|lava|magma/.test(cause) && g[slot].includes("netherite"))) continue;
    wearPart(rocco, slot, Math.max(1, Math.floor(amount / 4)));
  }
}

/**
 * A Rocco le pegaron (tambien vos: como en Java, le baja la vida). La armadura le devuelve parte. Deja lo
 * que estaba haciendo, se levanta de un salto, se sacude y le queda la cara dolida.
 */
export function onRoccoHurt(rocco, amount, source) {
  const health = rocco.getComponent("minecraft:health");
  if (!health) return;
  const attacker = source?.damagingEntity;
  rt(rocco).lastHurtAt = now();
  const game = trucoOf(rocco);
  const r = rt(rocco);
  // Jugando al truco, un manotazo sin querer del que juega no cuenta.
  const byAccident = game && attacker && attacker.id === ownerId(rocco);
  const refund = byAccident ? amount : amount * protection(rocco, source?.cause);
  if (refund > 0) safe("vida", () => health.setCurrentValue(Math.min(health.effectiveMax, health.currentValue + refund)));
  if (byAccident) return;
  wearArmor(rocco, amount, source?.cause);
  if (game) endTruco(game);
  dropCooking(rocco);
  // En pleno trabajo lo deja un momento para defenderse, y despues sigue.
  pauseErrand(rocco);
  stopAll(rocco, { keepErrand: true, keepTrip: true });
  if (attacker) shove(rocco, attacker);
  const heavy = amount >= 4;
  play(rocco, heavy ? "hurt" : "hurt_light");
  setFace(rocco, heavy ? "hurt" : "hurt_light", heavy ? 22 : 10);
  sound(rocco, "rocco.hurt", 0.8);
  r.recentHits = (r.recentHits ?? 0) + 1;
  r.hitsUntil = now() + 600;
  r.moodSteps = [];
  r.moodUntil = 0;
  r.hurtPending = now() + (heavy ? 23 : 11);
  r.nextTag = 0;
  if (health.currentValue < health.effectiveMax * 0.3 && health.currentValue > 0 && now() - (r.lowHealthSaid ?? -9999) > 1200) {
    r.lowHealthSaid = now();
    say(rocco, line("low_health"), "scared");
  }
}

/** El empujon del golpe. Si el juego ya lo movio, no hace nada. */
function shove(rocco, attacker) {
  const before = { ...rocco.location };
  system.runTimeout(() => {
    if (!rocco.isValid || !attacker.isValid || state(rocco) !== "active") return;
    const dx = rocco.location.x - attacker.location.x;
    const dz = rocco.location.z - attacker.location.z;
    if (Math.hypot(rocco.location.x - before.x, rocco.location.z - before.z) > 0.08) return;
    const d = Math.hypot(dx, dz) || 1;
    safe("empujon", () => rocco.applyKnockback({ x: (dx / d) * 0.8, z: (dz / d) * 0.8 }, 0.32));
  }, 2);
}
