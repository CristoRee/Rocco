// Lo que lleva Rocco: su cofre de la cabeza (27 lugares) mas la mochila, con los mismos tamaños que en
// Java (36, 54, 81, 117, 162 y 216). La pantalla de cofre de Bedrock muestra siempre los primeros 27: las
// otras paginas se ven cambiando los items de lugar (showPage) y al cerrar vuelven todos al suyo.
import { data, setData, owner } from "./rocco.js";
import { safe } from "./util.js";
import { inventoryOf, giveToPlayer } from "./items.js";

export const PAGE = 27;

export function capacityOf(tier) {
  return PAGE + (9 * tier * (tier + 1)) / 2;
}

export function capacity(rocco) {
  return capacityOf(data(rocco, "pack", 0));
}

export function pages(rocco) {
  return Math.ceil(capacity(rocco) / PAGE);
}

function swapPage(bag, page) {
  for (let i = 0; i < PAGE; i++) {
    const other = page * PAGE + i;
    if (other < bag.size && (bag.getItem(i) || bag.getItem(other))) bag.swapItems(i, other, bag);
  }
}

/** Deja esa pagina en los 27 lugares que se ven al abrirlo. */
export function showPage(rocco, page) {
  settle(rocco);
  const bag = inventoryOf(rocco);
  if (!bag || page <= 0 || page >= pages(rocco)) return;
  swapPage(bag, page);
  setData(rocco, "page", page);
}

/** Cada cosa a su lugar. Lo que quedo en lugares que no tiene (la ultima pagina es mas corta) se acomoda. */
export function settle(rocco) {
  const bag = inventoryOf(rocco);
  if (!bag) return;
  const page = data(rocco, "page", 0);
  if (page > 0) {
    swapPage(bag, page);
    setData(rocco, "page", 0);
  }
  const extra = [];
  for (let i = capacity(rocco); i < bag.size; i++) {
    const stack = bag.getItem(i);
    if (!stack) continue;
    bag.setItem(i, undefined);
    extra.push(stack);
  }
  for (const stack of extra) {
    const left = stow(rocco, stack);
    if (!left) continue;
    const o = owner(rocco);
    if (o && o.dimension.id === rocco.dimension.id) giveToPlayer(o, left);
    else drop(rocco, left);
  }
}

export function drop(rocco, stack) {
  const l = rocco.location;
  safe("soltar", () => rocco.dimension.spawnItem(stack, { x: l.x, y: l.y + 0.5, z: l.z }));
}

/** Mete un item en un contenedor sin pasarse de los primeros 'size' lugares. Devuelve lo que no entro. */
export function insert(container, stack, size = container.size) {
  let left = stack.amount;
  for (let i = 0; i < size && left > 0; i++) {
    const there = container.getItem(i);
    if (!there || there.amount >= there.maxAmount || !there.isStackableWith(stack)) continue;
    const moved = Math.min(left, there.maxAmount - there.amount);
    there.amount += moved;
    container.setItem(i, there);
    left -= moved;
  }
  for (let i = 0; i < size && left > 0; i++) {
    if (container.getItem(i)) continue;
    const part = stack.clone();
    part.amount = Math.min(left, stack.maxAmount);
    container.setItem(i, part);
    left -= part.amount;
  }
  if (left <= 0) return undefined;
  const rest = stack.clone();
  rest.amount = left;
  return rest;
}

/** Se lo guarda Rocco. Devuelve lo que no le entro (o undefined). */
export function stow(rocco, stack) {
  const bag = inventoryOf(rocco);
  return bag ? insert(bag, stack, Math.min(bag.size, capacity(rocco))) : stack;
}

/** Se lo guarda; lo que no entra queda en el piso. */
export function keep(rocco, stack) {
  const left = stow(rocco, stack);
  if (left) drop(rocco, left);
}

export function contents(container) {
  const out = [];
  for (let i = 0; container && i < container.size; i++) {
    const stack = container.getItem(i);
    if (stack) out.push({ slot: i, stack });
  }
  return out;
}

export function carried(rocco) {
  return contents(inventoryOf(rocco));
}

export function count(container, test) {
  let n = 0;
  for (const { stack } of contents(container)) if (test(stack)) n += stack.amount;
  return n;
}

/** Saca hasta 'amount' de lo que cumpla; devuelve los stacks sacados. */
export function take(container, test, amount = Infinity) {
  const out = [];
  let left = amount;
  for (const { slot, stack } of contents(container)) {
    if (left <= 0) break;
    if (!test(stack)) continue;
    const used = Math.min(left, stack.amount);
    const part = stack.clone();
    part.amount = used;
    out.push(part);
    left -= used;
    if (used === stack.amount) container.setItem(slot, undefined);
    else {
      stack.amount -= used;
      container.setItem(slot, stack);
    }
  }
  return out;
}

export function freeSlots(rocco) {
  return capacity(rocco) - carried(rocco).length;
}
