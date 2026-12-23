// El asado y las tortas fritas (como RoccoCooking de Java): Rocco se planta con su parrilla o su
// olla, que viven adentro del modelo, y va pidiendo cada paso de la escena. Lo que hace lo saca
// de su inventario o, si no tiene, del tuyo.
import { ItemStack } from "@minecraft/server";
import { rt, play, say, setFace, owner, sound, data, cutAnim } from "./rocco.js";
import { line } from "./offline.js";
import { now, dist2, safe } from "./util.js";
import { inventoryOf, countItem, takeItem, giveToPlayer } from "./items.js";
import { comeNear, makeRoom, standUp } from "./activities.js";
import { hostileNear } from "./mood.js";
import { keep } from "./bag.js";

const ASADO_GRAB_TICK = 12;
const ASADO_DONE_TICK = 89;
// En el ciclo de las tortas agarra un pedazo de masa a los 1,6 s y la torta cae al pote a los 15,35 s.
const TORTAS_GRAB_TICK = 32;
const TORTAS_DONE_TICK = 307;
// La masa (bits 12-16): de 1, la ultima bolita, a 31, entera. Con 4 trigos o mas arranca entera.
const DOUGH_FULL = 31;
const DOUGH_FOR_FULL = 4;
const END_LINE_TICK = 20;
const PIECES_PER_COAL = 16;
const MAX_DISTANCE = 32;

const RAW = [
  { item: "minecraft:beef", meat: 1, cooked: "rocco:asado_de_tira" },
  { item: "minecraft:porkchop", meat: 2, cooked: "rocco:bondiola_asada" },
  { item: "minecraft:mutton", meat: 3, cooked: "rocco:costillitas_de_cordero" },
];
const COALS = ["minecraft:coal", "minecraft:charcoal"];

export function cooking(rocco) {
  return rt(rocco).scene && rt(rocco).scene.kind !== "truco" ? rt(rocco).scene : null;
}

function sources(rocco) {
  const list = [inventoryOf(rocco)];
  const o = owner(rocco);
  if (o) list.push(inventoryOf(o));
  return list.filter(Boolean);
}

function count(rocco, ids) {
  let n = 0;
  for (const inv of sources(rocco)) for (const id of ids) n += countItem(inv, id);
  return n;
}

function take(rocco, ids) {
  for (const inv of sources(rocco)) {
    for (const id of ids) {
      if (takeItem(inv, id, 1) > 0) return id;
    }
  }
  return null;
}

function nextRaw(rocco, skip) {
  let seen = 0;
  for (const raw of RAW) {
    const n = count(rocco, [raw.item]);
    if (n > skip - seen) return raw.meat;
    seen += n;
  }
  return 0;
}

function bits(scene) {
  if (scene.kind === "asado") {
    let b = (scene.grilling & 3) | ((scene.following & 3) << 2);
    for (let i = 0; i < Math.min(4, scene.ready.length); i++) b |= (scene.ready[i] & 3) << (4 + i * 2);
    return b;
  }
  // El pote: un nivel cada dos tortas, hasta cuatro (como en Java).
  const bowl = Math.min(4, Math.ceil(scene.inBowl / 2));
  return (doughLevel(scene) << 12) | (bowl << 17);
}

/** La masa solo cambia cuando agarra un pedazo: lo que queda, contra el trigo con que la hizo. */
function doughLevel(scene) {
  if (scene.doughLeft <= 0) return 0;
  return Math.min(DOUGH_FULL, Math.max(1, Math.ceil((DOUGH_FULL * scene.doughLeft) / Math.max(scene.doughTotal, DOUGH_FOR_FULL))));
}

function updateBits(rocco, scene) {
  safe("huesos", () => rocco.setProperty("rocco:bits", bits(scene)));
}

function go(rocco, scene, anim) {
  scene.step = anim;
  scene.stepStart = now();
  scene.stepTicks = play(rocco, anim);
  updateBits(rocco, scene);
}

/** Ya esta cocinando (eso u otra cosa), o no es lugar ni momento. */
function cannotCook(rocco, kind) {
  const scene = cooking(rocco);
  if (scene) say(rocco, line(scene.kind === kind ? "cook_already" : "cook_other"), "smug");
  else if (rt(rocco).scene || rocco.isInWater || !rocco.isOnGround) say(rocco, line("cook_not_here"), "think");
  else if (hostileNear(rocco)) say(rocco, line("cook_danger"), "scared");
  else return false;
  return true;
}

function clearTable(rocco) {
  makeRoom(rocco);
  if (rt(rocco).pose !== "stand") standUp(rocco);
}

export function startAsado(rocco, player) {
  const r = rt(rocco);
  if (cannotCook(rocco, "asado")) return;
  if (count(rocco, COALS) <= 0) {
    say(rocco, line("asado_no_coal"), "think");
    return;
  }
  if (count(rocco, RAW.map((x) => x.item)) <= 0) {
    say(rocco, line("asado_no_meat"), "sad");
    return;
  }
  clearTable(rocco);
  comeNear(rocco, player);
  const scene = { kind: "asado", cook: player ? player.id : null, yaw: yawTo(rocco, player), grilling: 0, following: 0, ready: [], coalLeft: 0, alternate: false, wrapUp: false, made: 0 };
  r.scene = scene;
  rocco.triggerEvent("rocco:busy");
  holdFacing(rocco, scene, true);
  go(rocco, scene, "asado_start");
  say(rocco, line("asado_start"), "happy");
}

export function startTortas(rocco, player) {
  const r = rt(rocco);
  if (cannotCook(rocco, "tortas")) return;
  if (count(rocco, ["minecraft:wheat"]) <= 0) {
    say(rocco, line("tortas_no_wheat"), "think");
    return;
  }
  clearTable(rocco);
  comeNear(rocco, player);
  const wheat = count(rocco, ["minecraft:wheat"]);
  const scene = { kind: "tortas", cook: player ? player.id : null, yaw: yawTo(rocco, player), doughTotal: wheat, doughLeft: wheat, inBowl: 0, alternate: false, wrapUp: false, made: 0 };
  r.scene = scene;
  rocco.triggerEvent("rocco:busy");
  holdFacing(rocco, scene, true);
  setData(rocco, "mate_out", true);
  go(rocco, scene, "tortas_start");
  say(rocco, line("tortas_start"), "happy");
}

/** Mirando al que le pidio la comida, asi ve todo de frente (como RoccoCooking.begin de Java). */
function yawTo(rocco, player) {
  const l = rocco.location;
  const dx = player && player.isValid ? player.location.x - l.x : 0;
  const dz = player && player.isValid ? player.location.z - l.z : 0;
  return dx * dx + dz * dz < 0.01 ? rocco.getRotation().y : (Math.atan2(-dx, dz) * 180) / Math.PI;
}

/** Se queda plantado mirando para ahi toda la escena (holdStill de Java). Con teleport y no con setRotation:
 * setRotation gira solo la cabeza y el cuerpo, quieto, no la sigue (cocinaba de espaldas o de costado). */
function holdFacing(rocco, scene, always = false) {
  const off = Math.abs((((rocco.getRotation().y - scene.yaw) % 360) + 540) % 360 - 180);
  if (always || off > 1) safe("girar", () => rocco.teleport(rocco.location, { rotation: { x: 0, y: scene.yaw } }));
}

function setData(rocco, key, value) {
  safe("dato", () => rocco.setDynamicProperty("rocco:" + key, value));
}

/** Termina: cuando acaba el paso que esta haciendo pasa al cierre. */
export function stopCooking(rocco) {
  const scene = cooking(rocco);
  if (!scene) return false;
  scene.wrapUp = true;
  // Con una carne en la pinza la termina; si no, cierra ya (como en Java).
  const holding = scene.kind === "asado" && scene.step.startsWith("asado_cycle") && now() - scene.stepStart >= ASADO_GRAB_TICK;
  if (!holding && !scene.step.endsWith("_end")) {
    scene.grilling = scene.following = 0;
    go(rocco, scene, scene.kind + "_end");
  }
  return true;
}

/** Un golpe o un susto: deja todo en el acto. */
export function dropCooking(rocco) {
  const scene = cooking(rocco);
  if (!scene) return false;
  finish(rocco, scene);
  setData(rocco, "mate_out", false);
  cutAnim(rocco);
  return true;
}

/** Clic derecho mientras cocina: te pasa una pieza de las que ya estan listas. */
export function touchCooking(rocco, player) {
  const scene = cooking(rocco);
  if (!scene) return false;
  const asado = scene.kind === "asado";
  let id;
  if (asado && scene.ready.length) id = RAW.find((x) => x.meat === scene.ready.pop())?.cooked;
  if (!asado && scene.inBowl > 0) {
    scene.inBowl--;
    id = "rocco:torta_frita";
  }
  updateBits(rocco, scene);
  if (!id) {
    if (now() - (scene.waitSaid ?? -999) > 200) {
      scene.waitSaid = now();
      say(rocco, line(asado ? "asado_wait" : "tortas_wait"), "smug");
    }
    return true;
  }
  // Si ya la sacaste de su cofre, solo se va del costado.
  if (takeItem(inventoryOf(rocco), id, 1) > 0) {
    giveToPlayer(player, new ItemStack(id, 1));
    sound(rocco, asado ? "rocco.asado_plate" : "rocco.torta_bowl", 0.7);
  }
  return true;
}

function finish(rocco, scene) {
  const r = rt(rocco);
  r.scene = null;
  r.animUntil = 0;
  safe("huesos", () => rocco.setProperty("rocco:bits", 0));
  safe("libre", () => rocco.triggerEvent("rocco:free"));
}

/** Lo cocinado va a su cofre (se lo sacas con clic mientras cocina, o abriendole la tapa). */
function addCooked(rocco, id) {
  keep(rocco, new ItemStack(id, 1));
}

function nextAsado(rocco, scene) {
  if (scene.wrapUp || count(rocco, RAW.map((x) => x.item)) <= 0) {
    scene.grilling = 0;
    scene.following = 0;
    go(rocco, scene, "asado_end");
    return;
  }
  if (scene.coalLeft <= 0) {
    if (!take(rocco, COALS)) {
      say(rocco, line("asado_out_of_coal"), "think");
      go(rocco, scene, "asado_end");
      return;
    }
    scene.coalLeft = PIECES_PER_COAL;
  }
  scene.grilling = nextRaw(rocco, 0);
  scene.following = scene.grilling;
  const slot = Math.min(4, scene.ready.length + 1);
  const anim = (scene.alternate ? "asado_cycle_b" : "asado_cycle_a") + slot;
  scene.alternate = !scene.alternate;
  go(rocco, scene, anim);
}

function grilled(rocco, scene) {
  const raw = RAW.find((x) => x.meat === scene.grilling);
  if (!raw || !take(rocco, [raw.item])) return;
  scene.coalLeft--;
  // Todas las hechas (se ven las primeras cuatro), y la parrilla queda vacia hasta la proxima (como en Java).
  scene.ready.push(raw.meat);
  scene.grilling = 0;
  addCooked(rocco, raw.cooked);
  scene.made++;
  sound(rocco, "rocco.asado_plate", 0.7);
  updateBits(rocco, scene);
}

function nextTortas(rocco, scene) {
  const wheat = count(rocco, ["minecraft:wheat"]);
  // Si le sacaron trigo, la masa no puede ser mas de lo que queda.
  scene.doughLeft = Math.min(scene.doughLeft, wheat);
  if (scene.wrapUp || wheat <= 0) {
    go(rocco, scene, "tortas_end");
    return;
  }
  go(rocco, scene, scene.alternate ? "tortas_cycle_b" : "tortas_cycle_a");
  scene.alternate = !scene.alternate;
}

export function tickCooking(rocco) {
  const scene = cooking(rocco);
  if (!scene) return;
  const t = now() - scene.stepStart;
  holdFacing(rocco, scene);
  // El que pidio se fue lejisimo: guarda todo tranquilo.
  const o = owner(rocco);
  if (!scene.wrapUp && (!o || o.dimension.id !== rocco.dimension.id || dist2(o.location, rocco.location) > MAX_DISTANCE * MAX_DISTANCE)) {
    scene.wrapUp = true;
  }
  const cycle = scene.step !== scene.kind + "_start" && scene.step !== scene.kind + "_end";
  if (scene.kind === "asado") {
    if (cycle && t === ASADO_GRAB_TICK) {
      scene.following = nextRaw(rocco, 1);
      updateBits(rocco, scene);
    }
    if (cycle && t === ASADO_DONE_TICK) grilled(rocco, scene);
    if (scene.step === "asado_end" && t === END_LINE_TICK) {
      say(rocco, line(scene.made > 0 ? "asado_end" : "cook_stop"), "cheer");
    }
  } else {
    // Pellizca la masa: ahi se achica (si le dieron mas trigo, ahi crece).
    if (cycle && t === TORTAS_GRAB_TICK) {
      const wheat = count(rocco, ["minecraft:wheat"]);
      scene.doughTotal = Math.max(scene.doughTotal, wheat);
      scene.doughLeft = Math.max(0, wheat - 1);
      updateBits(rocco, scene);
    }
    if (cycle && t === TORTAS_DONE_TICK) {
      if (take(rocco, ["minecraft:wheat"])) {
        addCooked(rocco, "rocco:torta_frita");
        scene.made++;
        scene.inBowl++;
      }
      updateBits(rocco, scene);
    }
    if (scene.step === "tortas_end" && t === END_LINE_TICK) {
      say(rocco, line(scene.made > 0 ? "tortas_end" : "cook_stop"), "cheer");
      setFace(rocco, "cheer", 60);
    }
  }
  if (t >= scene.stepTicks) {
    if (scene.step === "asado_end" || scene.step === "tortas_end") {
      finish(rocco, scene);
      setData(rocco, "mate_out", false);
      return;
    }
    if (scene.kind === "asado") nextAsado(rocco, scene);
    else nextTortas(rocco, scene);
  }
}

export function hasMateOut(rocco) {
  return data(rocco, "mate_out", false);
}
