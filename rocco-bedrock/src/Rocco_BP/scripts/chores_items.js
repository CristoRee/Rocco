// Guardar, ordenar cofres, traer, dar, tirar y juntar del piso: DepositErrand, SortErrand, FetchErrand,
// GiveErrand y PickupErrand de Java.
import { sound, setJson } from "./rocco.js";
import { dist2, safe } from "./util.js";
import { goTo, lookTo } from "./walk.js";
import { gesture, rest, tell } from "./errand.js";
import { carried, contents, count, drop, insert, keep, stow, take } from "./bag.js";
import { findStorage, kindOf, KIND_ORDER, lidSound, openStorage, themeOf } from "./storage.js";
import { inventoryOf, giveToPlayer } from "./items.js";
import { listText } from "./names.js";

const keyOf = (at) => at.x + "," + at.y + "," + at.z;

// ---------------------------------------------------------------- sus herramientas

const TOOL_KINDS = [/_pickaxe$/, /_axe$/, /_shovel$/, /_hoe$/, /^minecraft:shears$/, /^minecraft:fishing_rod$/, /^minecraft:flint_and_steel$/];
const TIER_RANK = ["wooden", "golden", "stone", "copper", "iron", "diamond", "netherite"];

export function toolRank(stack) {
  const tier = TIER_RANK.findIndex((t) => stack.typeId.startsWith("minecraft:" + t));
  const worn = safe("desgaste", () => {
    const d = stack.getComponent("minecraft:durability");
    return d ? d.damage / d.maxDurability : 0;
  }) ?? 0;
  return tier * 10 + (safe("encantado", () => stack.getComponent("minecraft:enchantable")?.getEnchantments().length) ? 5 : 0) - worn;
}

/** Los lugares con su mejor herramienta de cada clase: "guarda todo" y "dame todo" no las tocan. */
export function workTools(rocco) {
  const best = new Map();
  for (const { slot, stack } of carried(rocco)) {
    const kind = TOOL_KINDS.findIndex((t) => t.test(stack.typeId));
    if (kind < 0) continue;
    const current = best.get(kind);
    if (!current || toolRank(stack) > current.rank) best.set(kind, { slot, rank: toolRank(stack) });
  }
  return new Set([...best.values()].map((b) => b.slot));
}

// ---------------------------------------------------------------- guardar

/**
 * Guarda lo que cumpla select(stack, slot), como lo haria alguien prolijo: en un cofre que ya tenga eso, si
 * no en uno de su tipo, si no en uno vacio y si no donde entre. 'reserve' es cuanto se queda de cada cosa.
 */
export function* deposit(rocco, errand, select, { quiet = false, fixed = undefined, reserve = {} } = {}) {
  const bag = inventoryOf(rocco);
  const chests = findStorage(rocco, errand.player);
  if (fixed && openStorage(rocco.dimension, fixed)) {
    chests.splice(0, chests.length, fixed, ...chests.filter((c) => keyOf(c) !== keyOf(fixed)));
  }
  const pending = () => {
    const map = new Map();
    for (const { slot, stack } of carried(rocco)) if (select(stack, slot)) map.set(stack.typeId, (map.get(stack.typeId) ?? 0) + stack.amount);
    for (const [id, n] of map) if (n - (reserve[id] ?? 0) <= 0) map.delete(id);
    return map;
  };
  if (!pending().size) {
    if (!quiet) tell(rocco, "deposit_nothing", {}, "bored");
    // Todo lo que junto es lo que se queda (las semillas para replantar): no falto ningun cofre.
    return quiet;
  }
  if (!chests.length) {
    if (!quiet) tell(rocco, "deposit_no_chest", { items: listText(carried(rocco).filter((c) => select(c.stack, c.slot)).map((c) => c.stack)) }, "sad");
    return false;
  }
  const refused = new Set(); // "cofre|item" que ya no entra, o cofre al que no se llega
  const stored = [];
  const used = new Map();
  let unreachable = false;
  for (let round = 0; round < 8; round++) {
    const plan = new Map();
    const claimed = new Map();
    for (const id of pending().keys()) {
      const sample = carried(rocco).find((c) => c.stack.typeId === id)?.stack;
      if (!sample) continue;
      const kind = kindOf(sample);
      let best;
      let bestScore = Infinity;
      chests.forEach((at, i) => {
        const key = keyOf(at);
        if (refused.has(key) || refused.has(key + "|" + id)) return;
        const box = openStorage(rocco.dimension, at);
        if (!box) return;
        const empty = box.emptySlotsCount === box.size;
        const theme = empty ? claimed.get(key) : themeOf(box);
        const rank = fixed && keyOf(fixed) === key ? 0 : count(box, (s) => s.typeId === id) ? 1 : theme === kind ? 2 : empty && !claimed.has(key) ? 3 : 4;
        const score = rank * 1000 + i;
        if (score < bestScore) {
          bestScore = score;
          best = at;
        }
      });
      if (!best) continue;
      const key = keyOf(best);
      if (!claimed.has(key)) claimed.set(key, kind);
      if (!plan.has(key)) plan.set(key, { at: best, ids: [] });
      plan.get(key).ids.push(id);
    }
    if (!plan.size) break;
    for (const { at, ids } of plan.values()) {
      if (!(yield* goTo(rocco, at, 2.2))) {
        refused.add(keyOf(at));
        unreachable = true;
        continue;
      }
      lidSound(rocco.dimension, at, true);
      yield* gesture(rocco, "interact", at, () => {
        const box = openStorage(rocco.dimension, at);
        if (!box) {
          refused.add(keyOf(at));
          return;
        }
        for (const id of ids) {
          let spare = count(bag, (s) => s.typeId === id) - (reserve[id] ?? 0);
          for (const { slot, stack } of carried(rocco)) {
            if (spare <= 0) break;
            if (stack.typeId !== id || !select(stack, slot)) continue;
            const part = stack.clone();
            part.amount = Math.min(spare, stack.amount);
            const left = insert(box, part);
            const moved = part.amount - (left?.amount ?? 0);
            if (moved > 0) {
              spare -= moved;
              const rest_ = stack.amount - moved;
              if (rest_ <= 0) bag.setItem(slot, undefined);
              else {
                const remain = stack.clone();
                remain.amount = rest_;
                bag.setItem(slot, remain);
              }
              stored.push({ typeId: id, amount: moved });
              used.set(keyOf(at), at);
            }
            if (left) {
              refused.add(keyOf(at) + "|" + id);
              break;
            }
          }
        }
      });
      lidSound(rocco.dimension, at, false);
    }
  }
  const left = pending();
  const leftList = listText([...left].map(([typeId, amount]) => ({ typeId, amount })));
  if (!stored.length) {
    if (!quiet) tell(rocco, unreachable ? "fetch_unreachable" : "deposit_no_place", { items: leftList }, "sad");
    return false;
  }
  setJson(rocco, "stored", { at: [...used.values()].slice(0, 3), items: merge(stored).slice(0, 6) });
  if (!quiet) {
    tell(rocco, "deposit_done", { items: listText(stored) }, "smug");
    if (left.size) tell(rocco, unreachable ? "fetch_unreachable" : "deposit_some_kept", { items: leftList }, "bored");
  }
  return true;
}

function merge(list) {
  const totals = new Map();
  for (const s of list) totals.set(s.typeId, (totals.get(s.typeId) ?? 0) + s.amount);
  return [...totals];
}

// ---------------------------------------------------------------- ordenar

/** Junta lo repartido y deja cada cofre de un tema. Si la cuenta no da exacta, no toca nada. */
export function* sortChests(rocco, errand, only) {
  const chests = (only ? [only] : findStorage(rocco, errand.player)).filter((at) => {
    const id = safe("cofre", () => rocco.dimension.getBlock(at)?.typeId) ?? "";
    return /chest|barrel/.test(id);
  }).slice(0, 16);
  if (!chests.length) {
    tell(rocco, "sort_none", {}, "bored");
    return;
  }
  let ok = false;
  for (let i = 0; i < chests.length; i++) {
    const reached = yield* goTo(rocco, chests[i], 2.4);
    if (!reached && i < chests.length - 1) continue;
    lidSound(rocco.dimension, chests[i], true);
    yield* gesture(rocco, "interact", chests[i], () => {
      if (i === chests.length - 1) ok = sortAll(rocco.dimension, chests);
    });
    lidSound(rocco.dimension, chests[i], false);
  }
  if (!ok) tell(rocco, "sort_failed", {}, "sad");
  else tell(rocco, chests.length === 1 ? "sort_done_one" : "sort_done", { count: chests.length }, "smug");
}

function totalsOf(stacks) {
  const totals = {};
  for (const s of stacks) totals[s.typeId] = (totals[s.typeId] ?? 0) + s.amount;
  return JSON.stringify(Object.entries(totals).sort());
}

function sortAll(dimension, chests) {
  const boxes = chests.map((at) => openStorage(dimension, at));
  if (boxes.some((b) => !b)) return false;
  const all = [];
  const perKind = new Map(); // tipo -> cuanto hay en cada cofre
  boxes.forEach((box, c) => {
    for (const { stack } of contents(box)) {
      const kind = kindOf(stack);
      if (!perKind.has(kind)) perKind.set(kind, boxes.map(() => 0));
      perKind.get(kind)[c] += stack.amount;
      all.push(stack);
    }
  });
  const before = totalsOf(all);
  const sum = (row) => row.reduce((a, b) => a + b, 0);
  const kinds = [...perKind.keys()].sort((a, b) => sum(perKind.get(b)) - sum(perKind.get(a)));
  const claimed = new Set();
  const homes = new Map();
  for (const kind of kinds) {
    const row = perKind.get(kind);
    let best = -1;
    row.forEach((n, c) => {
      if (!claimed.has(c) && n > 0 && (best < 0 || n > row[best])) best = c;
    });
    homes.set(kind, best >= 0 ? [best] : []);
    if (best >= 0) claimed.add(best);
  }
  // Cada cosa junta, con los stacks completos.
  all.sort((a, b) => kinds.indexOf(kindOf(a)) - kinds.indexOf(kindOf(b)) || (a.typeId < b.typeId ? -1 : a.typeId > b.typeId ? 1 : 0));
  const full = [];
  for (const stack of all) {
    let left = stack.amount;
    for (let i = full.length - 1; i >= 0 && left > 0 && full[i].typeId === stack.typeId; i--) {
      const there = full[i];
      if (there.amount >= there.maxAmount || !there.isStackableWith(stack)) continue;
      const moved = Math.min(left, there.maxAmount - there.amount);
      there.amount += moved;
      left -= moved;
    }
    if (left > 0) {
      const part = stack.clone();
      part.amount = left;
      full.push(part);
    }
  }
  const plan = boxes.map(() => []);
  for (const stack of full) {
    const mine = homes.get(kindOf(stack));
    const room = (c) => plan[c].length < boxes[c].size;
    let target = mine.find(room);
    if (target === undefined) {
      target = boxes.findIndex((_, c) => !claimed.has(c) && room(c));
      if (target >= 0) {
        claimed.add(target);
        mine.push(target);
      } else target = boxes.findIndex((_, c) => room(c));
    }
    if (target < 0) return false;
    plan[target].push(stack);
  }
  if (totalsOf(plan.flat()) !== before) return false;
  for (const stacks of plan) {
    stacks.sort((a, b) => KIND_ORDER.indexOf(kindOf(a)) - KIND_ORDER.indexOf(kindOf(b)) || (a.typeId < b.typeId ? -1 : a.typeId > b.typeId ? 1 : b.amount - a.amount));
  }
  boxes.forEach((box, c) => {
    for (let i = 0; i < box.size; i++) box.setItem(i, plan[c][i]);
  });
  return true;
}

// ---------------------------------------------------------------- traer de los cofres

/** Busca en los cofres hasta tener 'amount' mas de eso encima. Devuelve cuantos agarro. */
export function* fetchFrom(rocco, errand, test, amount) {
  let got = 0;
  for (const at of findStorage(rocco, errand.player, 48)) {
    if (got >= amount) break;
    const box = openStorage(rocco.dimension, at);
    if (!box || !count(box, (s) => test(s.typeId))) continue;
    if (!(yield* goTo(rocco, at, 2.2))) continue;
    lidSound(rocco.dimension, at, true);
    yield* gesture(rocco, "interact", at, () => {
      const now_ = openStorage(rocco.dimension, at);
      if (!now_) return;
      for (const stack of take(now_, (s) => test(s.typeId), amount - got)) {
        const left = stow(rocco, stack);
        got += stack.amount - (left?.amount ?? 0);
        if (left) insert(now_, left);
      }
    });
    lidSound(rocco.dimension, at, false);
  }
  return got;
}

/** Le lleva al jugador lo que cumpla. Devuelve cuantos le dio. */
export function* handOver(rocco, player, test, amount, skip = new Set()) {
  const bag = inventoryOf(rocco);
  if (!player?.isValid || player.dimension.id !== rocco.dimension.id) {
    tell(rocco, "give_no_player", {}, "sad");
    return 0;
  }
  if (!(yield* goTo(rocco, player, 2.6))) {
    tell(rocco, "give_cant_reach", {}, "sad");
    return 0;
  }
  let given = 0;
  const first = carried(rocco).find((c) => !skip.has(c.slot) && test(c.stack.typeId));
  if (!first) return 0;
  yield* gesture(rocco, "interact", player, () => {
    for (const { slot, stack } of carried(rocco)) {
      if (given >= amount) break;
      if (skip.has(slot) || !test(stack.typeId)) continue;
      const part = stack.clone();
      part.amount = Math.min(stack.amount, amount - given);
      given += part.amount;
      if (part.amount === stack.amount) bag.setItem(slot, undefined);
      else {
        stack.amount -= part.amount;
        bag.setItem(slot, stack);
      }
      giveToPlayer(player, part);
    }
    sound(rocco, "random.pop", 0.4);
  }, first.stack.typeId);
  return given;
}

/** "Trae 5 antorchas" / "agarra hierro de los cofres" / "dame pan" (si no tiene, lo busca). */
export function* bring(rocco, errand, ask, give) {
  const want = ask.amount || (ask.all ? 9999 : 0);
  const have = count(inventoryOf(rocco), (s) => ask.test(s.typeId));
  const goal = want || (have || 64);
  let got = 0;
  if (have < goal && (!give || have < (want || 1))) {
    got = yield* fetchFrom(rocco, errand, ask.test, goal - have);
    if (!got && !have) {
      tell(rocco, "fetch_none", { item: what(ask) }, "sad");
      return;
    }
  }
  const total = have + got;
  if (want && want < 9999 && total < want) tell(rocco, "fetch_partial", { got: total, item: what(ask) }, "bored");
  if (!give) {
    if (!want || total >= want || want === 9999) tell(rocco, "fetch_done", { amount: amountText(total, ask) }, "smug");
    return;
  }
  yield* handOver(rocco, errand.player, ask.test, want || total);
}

/** @param {any} ask */
export function what(ask) {
  return ask.id ? listName(ask.id) : ask.name;
}

function listName(id) {
  const list = listText([{ typeId: id, amount: 1 }]).rawtext;
  return list[list.length - 1];
}

export function amountText(n, ask) {
  const name = what(ask);
  return { rawtext: [{ text: n + " " }, typeof name === "string" ? { text: name } : name] };
}

/** "Dame todo" / "tira la tierra". */
export function* giveAway(rocco, errand, ask, toss) {
  const skip = ask.all && !ask.found ? workTools(rocco) : new Set();
  const test = ask.found ? ask.test : () => true;
  const amount = ask.amount || Infinity;
  if (!carried(rocco).some((c) => !skip.has(c.slot) && test(c.stack.typeId))) {
    tell(rocco, "give_none", {}, "bored");
    return;
  }
  if (!toss) {
    yield* handOver(rocco, errand.player, test, amount, skip);
    return;
  }
  yield* gesture(rocco, "interact", undefined, () => {
    const bag = inventoryOf(rocco);
    let left = amount;
    for (const { slot, stack } of carried(rocco)) {
      if (left <= 0) break;
      if (skip.has(slot) || !test(stack.typeId)) continue;
      const part = stack.clone();
      part.amount = Math.min(left, stack.amount);
      left -= part.amount;
      if (part.amount === stack.amount) bag.setItem(slot, undefined);
      else {
        stack.amount -= part.amount;
        bag.setItem(slot, stack);
      }
      drop(rocco, part);
    }
  });
}

// ---------------------------------------------------------------- juntar del piso

/** Junta lo tirado alrededor. Devuelve cuantas cosas. */
export function* pickUp(rocco, errand, { center = undefined, radius = 16, test = () => true, quiet = false } = {}) {
  const skipped = new Set();
  let picked = 0;
  let full = false;
  for (let i = 0; i < 64; i++) {
    const around = center ?? rocco.location;
    const found = safe("cosas tiradas", () => rocco.dimension.getEntities({ type: "minecraft:item", location: around, maxDistance: radius })) ?? [];
    const item = found
      .filter((e) => !skipped.has(e.id) && test(e.getComponent("minecraft:item")?.itemStack?.typeId ?? ""))
      .sort((a, b) => dist2(a.location, rocco.location) - dist2(b.location, rocco.location))[0];
    if (!item) break;
    skipped.add(item.id);
    if (!(yield* goTo(rocco, item, 1.6, { seconds: 8, blink: !center })) || !item.isValid) continue;
    lookTo(rocco, item.location);
    const stack = safe("agarrar", () => item.getComponent("minecraft:item").itemStack);
    if (!stack) continue;
    const left = stow(rocco, stack);
    const taken = stack.amount - (left?.amount ?? 0);
    if (taken <= 0) {
      full = true;
      continue;
    }
    const at = item.location;
    safe("agarrar", () => item.remove());
    if (left) {
      const again = safe("devolver", () => rocco.dimension.spawnItem(left, at));
      if (again) skipped.add(again.id);
    }
    picked += taken;
    sound(rocco, "random.pop", 0.4, 1.6);
    yield* rest(3);
  }
  if (!quiet) {
    if (picked) tell(rocco, "pickup_done", { count: picked }, "smug");
    else tell(rocco, full ? "pickup_full" : "pickup_none", {}, "bored");
  }
  return picked;
}

export { keep };
