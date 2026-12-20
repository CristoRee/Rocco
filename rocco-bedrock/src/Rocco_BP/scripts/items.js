// Inventarios: el de Rocco (su componente minecraft:inventory) y el del jugador.
import { ItemStack, system } from "@minecraft/server";
import { safe } from "./util.js";

// El mate que presta Rocco (ronda de mate, truco) va marcado: al devolverlo se saca solo ese, nunca
// los mates propios del jugador.
const LENT = "rocco:prestado";

export function lentMate() {
  const stack = new ItemStack("rocco:mate", 1);
  safe("marca", () => stack.setDynamicProperty(LENT, true));
  return stack;
}

/** El mate de a poco: lleno, dos sorbos y vacio (el modelo va bajando, como en Java). */
export const MATES = ["rocco:mate", "rocco:mate_sorbo_1", "rocco:mate_sorbo_2", "rocco:mate_vacio"];

export function isLentMate(stack) {
  return !!stack && MATES.includes(stack.typeId) && safe("marca", () => stack.getDynamicProperty(LENT)) === true;
}

export function hasLentMate(player) {
  const c = inventoryOf(player);
  if (!c) return false;
  for (let i = 0; i < c.size; i++) if (isLentMate(c.getItem(i))) return true;
  return false;
}

/**
 * Despues de un sorbo queda en la mano el mate con menos. Devuelve cuantos sorbos lleva (1 a 3). 'lost': era
 * prestado y Rocco ya corto la ronda en pleno sorbo, no vuelve (quedaba un mate huerfano que no se podia devolver).
 */
export function sipMate(player, stack, lost = false) {
  const at = MATES.indexOf(stack.typeId);
  if (at < 0 || at > 2) return 0;
  if (lost) {
    takeLentMate(inventoryOf(player));
    return 0;
  }
  const next = new ItemStack(MATES[at + 1], 1);
  if (safe("marca", () => stack.getDynamicProperty(LENT)) === true) safe("marca", () => next.setDynamicProperty(LENT, true));
  if (!heldItem(player) || MATES.includes(heldItem(player).typeId)) setHeldItem(player, next);
  else giveToPlayer(player, next);
  return at + 1;
}

/** Cualquier mate, prestado o propio. */
export const isMate = (stack) => !!stack && MATES.includes(stack.typeId);

export function takeLentMate(container) {
  if (!container) return 0;
  let taken = 0;
  for (let i = 0; i < container.size; i++) {
    const s = container.getItem(i);
    if (isLentMate(s)) {
      container.setItem(i, undefined);
      taken++;
    }
  }
  return taken;
}

export function inventoryOf(entity) {
  return safe("inventario", () => entity.getComponent("minecraft:inventory")?.container);
}

export function countItem(container, typeId) {
  if (!container) return 0;
  let n = 0;
  for (let i = 0; i < container.size; i++) {
    const s = container.getItem(i);
    if (s && s.typeId === typeId) n += s.amount;
  }
  return n;
}

/** Saca hasta 'amount' de ese item. Devuelve cuantos saco. */
export function takeItem(container, typeId, amount) {
  if (!container) return 0;
  let left = amount;
  for (let i = 0; i < container.size && left > 0; i++) {
    const s = container.getItem(i);
    if (!s || s.typeId !== typeId) continue;
    const used = Math.min(left, s.amount);
    left -= used;
    if (s.amount - used <= 0) container.setItem(i, undefined);
    else {
      s.amount -= used;
      container.setItem(i, s);
    }
  }
  return amount - left;
}

/** Mete el item; lo que no entra lo devuelve (o undefined si entro todo). */
export function addItem(container, stack) {
  if (!container) return stack;
  return safe("guardar item", () => container.addItem(stack)) ?? undefined;
}

/** Se lo da al jugador; si tiene el inventario lleno, queda a sus pies. */
export function giveToPlayer(player, stack) {
  const left = addItem(inventoryOf(player), stack);
  if (left) safe("soltar", () => player.dimension.spawnItem(left, player.location));
}

export function heldItem(player) {
  return safe("mano", () => player.getComponent("minecraft:equippable")?.getEquipment("Mainhand"));
}

export function setHeldItem(player, stack) {
  safe("mano", () => player.getComponent("minecraft:equippable")?.setEquipment("Mainhand", stack));
}

/** La Roco Cola que se le ve en la mano cuando te la da (ver data_gen.py). */
export const SHOWN_COLA = "rocco:cola_en_mano";
const holdSeq = new Map();

const tools = new Map();
const holding = new Set();

/**
 * Lo que Rocco come, toma o regala: se dibuja en su hueso "held", que mueve la animacion. Sin typeId lo
 * suelta y vuelve a lo que tenia en la pata.
 */
export function roccoHolds(rocco, typeId) {
  holdSeq.set(rocco.id, (holdSeq.get(rocco.id) ?? 0) + 1);
  if (typeId) holding.add(rocco.id);
  else holding.delete(rocco.id);
  putInHand(rocco, typeId || tools.get(rocco.id));
}

/** La herramienta con la que trabaja, agarrada con la pata derecha. */
export function roccoTool(rocco, typeId) {
  tools.set(rocco.id, typeId);
  if (!holding.has(rocco.id)) putInHand(rocco, typeId);
}

function putInHand(rocco, typeId) {
  // La cola de muestra no sale en el menu creativo, y por eso tampoco la conocen los comandos: va
  // con una tabla de botin.
  const command = typeId === SHOWN_COLA || typeId === "rocco:roco_cola" || typeId === "rocco:roco_cola_half"
    ? 'loot replace entity @s slot.weapon.mainhand 0 loot "rocco/cola_en_mano"'
    : "replaceitem entity @s slot.weapon.mainhand 0 " + (typeId || "air");
  safe("mano de Rocco", () => rocco.runCommand(command));
}

/** Lo tiene en la mano un rato (lo que dura la animacion) y despues la deja vacia. */
export function roccoHoldsFor(rocco, typeId, ticks) {
  roccoHolds(rocco, typeId);
  const mine = holdSeq.get(rocco.id);
  system.runTimeout(() => {
    // Si mientras tanto agarro otra cosa (se puso a comer), esa no se la saca.
    if (rocco.isValid && holdSeq.get(rocco.id) === mine) roccoHolds(rocco, undefined);
  }, Math.max(1, ticks));
}

/** Gasta uno del item que tiene en la mano. */
export function consumeHeld(player) {
  const held = heldItem(player);
  if (!held) return;
  if (held.amount <= 1) setHeldItem(player, undefined);
  else {
    held.amount -= 1;
    setHeldItem(player, held);
  }
}

export function stackOf(id, amount = 1) {
  return new ItemStack(id, amount);
}

/** Todo lo que lleva, item por item (para el formulario del inventario). */
export function listItems(container) {
  const out = [];
  if (!container) return out;
  for (let i = 0; i < container.size; i++) {
    const s = container.getItem(i);
    if (s) out.push({ slot: i, stack: s });
  }
  return out;
}

// Las comidas de Minecraft: en Bedrock los items de fabrica no muestran su componente de comida
// al script (solo los de los paquetes), asi que van por nombre.
const VANILLA_FOOD = new Set([
  "apple", "golden_apple", "enchanted_golden_apple", "bread", "cookie", "cake", "pumpkin_pie", "melon_slice",
  "glistering_melon_slice", "sweet_berries", "glow_berries", "carrot", "golden_carrot", "potato", "baked_potato",
  "poisonous_potato", "beetroot", "beetroot_soup", "mushroom_stew", "rabbit_stew", "suspicious_stew", "dried_kelp",
  "beef", "cooked_beef", "porkchop", "cooked_porkchop", "chicken", "cooked_chicken", "mutton", "cooked_mutton",
  "rabbit", "cooked_rabbit", "cod", "cooked_cod", "salmon", "cooked_salmon", "tropical_fish", "pufferfish",
  "rotten_flesh", "spider_eye", "chorus_fruit", "honey_bottle",
]);

export function isFood(stack) {
  if (!stack) return false;
  if (stack.typeId.startsWith("minecraft:") && VANILLA_FOOD.has(stack.typeId.slice(10))) return true;
  return !!safe("comida", () => stack.getComponent("minecraft:food"));
}
