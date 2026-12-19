// La tapa de la cabeza: Rocco es un cofre. Al tocarlo se abre el cofre de verdad del juego (su
// componente minecraft:inventory) y el levanta la tapa, mareado, hasta que cerras. Como en Java.
//
// Bedrock no avisa cuando un jugador cierra un cofre de una entidad. Con el cofre abierto no se puede
// girar ni caminar: el primer movimiento de la camara, un paso o agacharse quiere decir que lo cerro.
import { rt, play, setFace, calmFace, sound, data, cutAnim, owner } from "./rocco.js";
import { now, randInt, dist2, safe, playerById } from "./util.js";
import { settle } from "./bag.js";

const CLOSE_TICKS = 28;
const FACE_TICK = 23;

function chill(rocco) {
  return data(rocco, "mode", "chill") === "chill";
}

export function openLid(rocco, player) {
  const r = rt(rocco);
  if (r.lid?.step !== "open") {
    r.lid = { step: "open", garden: chill(rocco) };
    play(rocco, r.lid.garden ? "lid_open_chill" : "lid_open");
    // Sigue solo con el bucle de mareado: nadie mas pide una animacion hasta que cierre.
    r.animUntil = Number.MAX_SAFE_INTEGER;
    setFace(rocco, "dizzy", Number.MAX_SAFE_INTEGER);
    safe("quieto", () => rocco.triggerEvent("rocco:busy"));
    sound(rocco, "rocco.lid_open", 0.8);
    if (r.lid.garden) sound(rocco, "rocco.leaf_grow", 0.4);
    if (data(rocco, "pack", 0) > 0) sound(rocco, "rocco.backpack_open", 0.7);
  }
  r.lid.player = player.id;
  r.lid.since = now();
  r.lid.look = undefined;
  r.lid.goo = now() + randInt(40, 80);
}

export function closeLid(rocco, fast = false) {
  const r = rt(rocco);
  if (!r.lid || (r.lid.step === "closing" && !fast)) return;
  settle(rocco);
  if (fast) {
    r.lid = null;
    cutAnim(rocco);
    setFace(rocco, calmFace(rocco), 0);
    safe("suelto", () => rocco.triggerEvent("rocco:free"));
    return;
  }
  r.lid.step = "closing";
  r.lid.until = now() + CLOSE_TICKS;
  play(rocco, r.lid.garden ? "lid_close_chill" : "lid_close");
  sound(rocco, "rocco.lid_close", 0.8);
  if (data(rocco, "pack", 0) > 0) sound(rocco, "rocco.backpack_close", 0.7);
}

function stillOpen(player, lid, rocco) {
  if (!player || player.dimension.id !== rocco.dimension.id) return false;
  if (dist2(player.location, rocco.location) > 8 * 8) return false;
  // Los primeros ticks la pantalla todavia se esta abriendo.
  if (now() - lid.since < 8) return true;
  const look = safe("mirada", () => player.getRotation()) ?? { x: 0, y: 0 };
  if (!lid.look) {
    lid.look = look;
    return true;
  }
  const move = safe("paso", () => player.inputInfo.getMovementVector()) ?? { x: 0, y: 0 };
  const turned = Math.abs(look.x - lid.look.x) > 0.01 || Math.abs(look.y - lid.look.y) > 0.01;
  return !turned && !move.x && !move.y && !player.isSneaking && !player.isJumping;
}

export function tickLid(rocco, t) {
  const r = rt(rocco);
  const lid = r.lid;
  if (!lid) return;
  if (lid.step === "open") {
    if (!lid.garden && t >= lid.goo) {
      lid.goo = t + randInt(40, 80);
      sound(rocco, "rocco.goo", 0.3);
    }
    if (!stillOpen(playerById(lid.player) ?? owner(rocco), lid, rocco)) closeLid(rocco);
    return;
  }
  if (!lid.faced && t >= lid.until - CLOSE_TICKS + FACE_TICK) {
    lid.faced = true;
    setFace(rocco, calmFace(rocco), 0);
  }
  if (t >= lid.until) {
    r.lid = null;
    cutAnim(rocco);
    safe("suelto", () => rocco.triggerEvent("rocco:free"));
  }
}
