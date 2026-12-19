// El poder del cofre de ender (RoccoLife de Java): se come uno (el que le das o el que pones cerca) y desde
// ahi no pierde lo que lleva cuando lo derrotan.
import { world } from "@minecraft/server";
import { data, displayName, play, roccoOf, rt, say, setData, setFace, sound, state } from "./rocco.js";
import { line } from "./offline.js";
import { dist2, now, safe } from "./util.js";
import { blockAt, findBlocks } from "./storage.js";
import { goTo, halt, lookTo } from "./walk.js";
import { rest, startErrand } from "./errand.js";
import { busy } from "./activities.js";
import { inventoryOf, roccoHolds } from "./items.js";
import { count, take } from "./bag.js";

const CHEST = "minecraft:ender_chest";
const isChest = (stack) => stack.typeId === CHEST;
const FACES = { 31: "focus", 40: "cheer", 62: "happy", 67: "cheer", 80: "happy" };

export const hasEnder = (rocco) => !!data(rocco, "ender", false);

function* absorb(rocco, errand, player, at) {
  if (at) {
    if (!(yield* goTo(rocco, at, 2.2)) || blockAt(rocco.dimension, at)?.typeId !== CHEST) return;
    lookTo(rocco, { x: at.x + 0.5, y: at.y, z: at.z + 0.5 });
    safe("cofre", () => blockAt(rocco.dimension, at).setType("minecraft:air"));
  } else if (!take(inventoryOf(rocco), isChest, 1).length) return;
  halt(rocco);
  // De aca en mas ya lo tiene adentro: si algo lo corta, el poder queda igual.
  setData(rocco, "ender", true);
  roccoHolds(rocco, CHEST);
  sound(rocco, "rocco.ender_absorb", 0.8);
  const ticks = play(rocco, "ender_absorb");
  yield* rest(7);
  setFace(rocco, "wow", 80);
  yield* rest(41);
  roccoHolds(rocco, undefined);
  yield* rest(Math.max(1, ticks - 48));
  sound(rocco, "rocco.ender_awaken", 0.9);
  const more = play(rocco, "ender_awaken");
  for (let t = 0; t < more; t++) {
    if (FACES[t]) setFace(rocco, FACES[t], 60);
    if (t === 41) announce(rocco, player);
    yield;
  }
  say(rocco, line("ender_unlock"), "cheer");
}

function announce(rocco, player) {
  for (const p of world.getPlayers()) {
    const near = p.dimension.id === rocco.dimension.id && dist2(p.location, rocco.location) < 32 * 32;
    if (near || p.id === player?.id) p.sendMessage({ rawtext: [{ text: "§d" }, { translate: "rocco.ender.unlocked", with: [displayName(rocco)] }] });
  }
}

function begin(rocco, player, at) {
  return startErrand(rocco, player, "ender", "ender", (errand) => absorb(rocco, errand, player, at));
}

/** "Comete ese cofre de ender": el que miras, o el mas cercano, o el que lleva. */
export function eatEnderChest(rocco, player) {
  if (hasEnder(rocco)) {
    say(rocco, line("ender_already"), "smug");
    return;
  }
  const looked = safe("mirada", () => player.getBlockFromViewDirection({ maxDistance: 8 })?.block);
  const at = looked?.typeId === CHEST ? looked.location : findBlocks(rocco.dimension, rocco.location, [CHEST], 16, 4)[0];
  if (!at && !count(inventoryOf(rocco), isChest)) {
    say(rocco, line("ender_none"), "bored");
    return;
  }
  if (begin(rocco, player, at)) say(rocco, line("ender_ack"), "cheer");
}

/** Pusiste uno cerca: si todavia no tiene el poder, va y se lo come. */
export function noticeEnderChest(player, block) {
  const rocco = roccoOf(player);
  if (!rocco || state(rocco) !== "active" || rocco.dimension.id !== player.dimension.id || dist2(rocco.location, block.location) > 8 * 8) return;
  if (hasEnder(rocco)) {
    say(rocco, line("ender_already"), "smug");
    return;
  }
  rt(rocco).enderAt = { at: { ...block.location }, until: now() + 1200 };
}

/** Cada segundo: si te vio poner uno o le pusiste uno en el cofre, en cuanto esta libre se lo come. */
export function tickEnder(rocco, player) {
  const r = rt(rocco);
  if (busy(rocco) || !player) return;
  const seen = r.enderAt;
  if (seen) {
    r.enderAt = undefined;
    if (now() < seen.until && blockAt(rocco.dimension, seen.at)?.typeId === CHEST) begin(rocco, player, seen.at);
    return;
  }
  if (!hasEnder(rocco) && count(inventoryOf(rocco), isChest)) begin(rocco, player);
}
