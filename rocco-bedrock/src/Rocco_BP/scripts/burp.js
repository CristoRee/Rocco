// Tomar una Roco Cola (RoccoBurp de Java): refresca y, a los 2,5 segundos, sale un eructo gigante que
// empuja a los que tenes adelante, sin hacerles daño. Sale de la boca en un cono: la nube del principio,
// viento, hojas, y las hojas que se arrancan de los arboles que esten en el cono. Rocco, si anda libre, reacciona.
import { MolangVariableMap, system } from "@minecraft/server";
import { allRoccos, burst, play, say, state } from "./rocco.js";
import { line } from "./offline.js";
import { safe } from "./util.js";
import { busy } from "./activities.js";
import { findBlocks } from "./storage.js";

const DELAY = 50;
const LIFE = 24;
const RANGE = 6;
const CONE_COS = Math.cos((40 * Math.PI) / 180);
const HEARS = 10;
const LEAVES = ["oak", "spruce", "birch", "jungle", "acacia", "dark_oak", "mangrove", "cherry", "pale_oak", "azalea"].map((w) => "minecraft:" + w + "_leaves")
  .concat("minecraft:azalea_leaves_flowered");

export function drankCola(player) {
  safe("refresca", () => player.dimension.playSound("rocco.cola_refresh", player.location));
  const l = player.location;
  burst(player.dimension, "rocco:refresh_sparkle_one", { x: l.x, y: l.y + 1, z: l.z }, 14, [0.4, 0.5, 0.4]);
  system.runTimeout(() => {
    if (player.isValid) safe("eructo", () => burp(player));
  }, DELAY);
}

const minus = (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const size = (v) => Math.hypot(v.x, v.y, v.z);
const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;

function burp(player) {
  const dim = player.dimension;
  const look = player.getViewDirection();
  const head = player.getHeadLocation();
  const ahead = { x: head.x + look.x * 2, y: head.y + look.y * 2, z: head.z + look.z * 2 };
  dim.playSound("rocco.player_burp", head, { volume: 1.6, pitch: 0.95 + Math.random() * 0.1 });
  dim.playSound("rocco.burp_gust", ahead, { volume: 1.2 });

  /** Que tan adelante esta: undefined si no esta en el cono. */
  const inCone = (entity) => {
    const to = minus({ x: entity.location.x, y: entity.location.y + 0.7, z: entity.location.z }, head);
    const d = size(to);
    return d > 0.001 && d <= RANGE && dot(look, to) / d > CONE_COS ? d : undefined;
  };
  for (const mob of dim.getEntities({ location: player.location, maxDistance: RANGE + 2 })) {
    if (mob.id === player.id || mob.typeId.startsWith("rocco:") || !mob.getComponent("minecraft:health")) continue;
    const d = inCone(mob);
    if (d === undefined) continue;
    const force = 0.5 + 1.4 * (1 - d / RANGE);
    shoveAway(mob, { x: look.x * force, y: 0.3 + 0.2 * force, z: look.z * force });
  }
  for (const rocco of allRoccos()) {
    if (rocco.dimension.id !== dim.id || state(rocco) !== "active" || size(minus(rocco.location, player.location)) > HEARS) continue;
    if (busy(rocco)) continue;
    if (inCone(rocco) !== undefined) shoveAway(rocco, { x: look.x * 0.4, y: 0.2, z: look.z * 0.4 });
    play(rocco, "react_burp");
    system.runTimeout(() => {
      if (rocco.isValid) say(rocco, line("burp_react"), "smug");
    }, 14);
  }
  safe("temblor", () => player.runCommand("camerashake add @s 0.15 0.6 rotational"));

  const vars = new MolangVariableMap();
  vars.setFloat("variable.look_x", look.x);
  vars.setFloat("variable.look_y", look.y);
  vars.setFloat("variable.look_z", look.z);
  let age = 0;
  const timer = system.runInterval(() => {
    if (!player.isValid || ++age > LIFE) {
      system.clearRun(timer);
      return;
    }
    const h = player.getHeadLocation();
    const mouth = { x: h.x + look.x * 0.4, y: h.y - 0.15 + look.y * 0.4, z: h.z + look.z * 0.4 };
    safe("viento", () => {
      if (age === 1) dim.spawnParticle("rocco:burp_puff", mouth, vars);
      dim.spawnParticle("rocco:burp_wind", mouth, vars);
      dim.spawnParticle("rocco:burp_leaf", mouth, vars);
    });
  }, 1);
  safe("hojas", () => {
    let torn = 0;
    for (const at of findBlocks(dim, head, LEAVES, RANGE, RANGE)) {
      const center = { x: at.x + 0.5, y: at.y + 0.5, z: at.z + 0.5 };
      const to = minus(center, head);
      const d = size(to);
      if (d < 1 || d > RANGE || dot(look, to) / d < 0.75) continue;
      dim.spawnParticle("rocco:burp_leaf", center, vars);
      if (++torn >= 12) break;
    }
  });
}

/** Un empujon de Java (bloques por tick, se suma a lo que ya llevaba). */
function shoveAway(entity, push) {
  safe("empujon", () => {
    if (entity.typeId === "minecraft:player") entity.applyKnockback({ x: push.x * 2, z: push.z * 2 }, push.y);
    else entity.applyImpulse(push);
  });
}
