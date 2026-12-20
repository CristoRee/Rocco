// Hablar con Rocco: lo que le escribis (desde el menu o con /rocco:decir) y lo que hace con eso.
//
// Con el paquete "Rocco IA" (solo en un servidor dedicado, ver LEEME) la respuesta la arma la IA;
// si no esta, o tarda mas de lo que corresponde, contesta con sus frases propias, como en Java.
import { system, world } from "@minecraft/server";
import { rt, say, setFace, owner, play, data, setData, writeMemory, state, displayName, roccoOf, ownerId, magicPuff } from "./rocco.js";
import { addTrust } from "./mood.js";
import { reply, line } from "./offline.js";
import { now, normalize, safe, dist2 } from "./util.js";
import {
  stopAll, drinkMate, giveCola, dance, clap, celebrate, wave, sit, sleep, standUp, busy, makeRoom, interrupt,
  comeDown, drinkCola, colaTooSoon,
} from "./activities.js";
import { shareMate } from "./share.js";
import { startAsado, startTortas, stopCooking } from "./cooking.js";
import { inviteTruco } from "./truco/session.js";
import { doWork } from "./work.js";
import { askDown, askForWolf, hopOff } from "./travel.js";
import { callGrave } from "./grave.js";
import { findRocco, lastSeen } from "./finder.js";
import { moveTo } from "./cross.js";
import { eatEnderChest } from "./ender.js";
import { removeBackpack } from "./menu.js";
import { unequipAll, gear } from "./combat.js";
import { P } from "./gen/offline.js";

// ---------------------------------------------------------------- el puente con la IA

const AI_TIMEOUT = 20 * 8;
let aiSeenUntil = 0;
const pending = new Map();
let nextId = 1;

export function aiAvailable() {
  return now() < aiSeenUntil;
}

let aiError = "";

export function aiStatus() {
  return aiAvailable() ? aiError : null;
}

export function onScriptEvent(id, message) {
  if (id === "rocco:ia_hola") {
    aiSeenUntil = now() + 20 * 90;
    aiError = message.startsWith("error:") ? message.slice(6) : "";
    return;
  }
  // Le escribieron en el chat (lo manda el paquete de la IA, que es el unico que lo puede leer).
  if (id === "rocco:ia_chat") {
    let msg;
    try {
      msg = JSON.parse(message);
    } catch {
      return;
    }
    heardInChat(msg.jugador, String(msg.texto || ""));
    return;
  }
  if (id !== "rocco:ia_respuesta") return;
  let answer;
  try {
    answer = JSON.parse(message);
  } catch {
    return;
  }
  const waiting = pending.get(answer.id);
  if (!waiting) return;
  pending.delete(answer.id);
  waiting(answer);
}

function askAi(rocco, playerName, text) {
  return new Promise((resolve) => {
    const id = nextId++;
    const timer = system.runTimeout(() => {
      if (pending.delete(id)) resolve(null);
    }, AI_TIMEOUT);
    pending.set(id, (answer) => {
      system.clearRun(timer);
      resolve(answer);
    });
    const memory = (() => {
      try {
        return JSON.parse(String(rocco.getDynamicProperty("rocco:memory") ?? "[]")).slice(-6);
      } catch {
        return [];
      }
    })();
    const payload = JSON.stringify({
      id,
      jugador: playerName,
      texto: text.slice(0, 400),
      modo: data(rocco, "mode", "chill"),
      nombre: displayName(rocco),
      memoria: memory,
      hora: rocco.dimension.id,
    }).slice(0, 1900);
    safe("pedido a la IA", () => system.sendScriptEvent("rocco:ia_pedido", payload));
  });
}

// ---------------------------------------------------------------- lo que le dijeron

function heardInChat(playerId, text) {
  const player = world.getPlayers().find((p) => p.id === playerId);
  if (!player) return;
  const rocco = roccoOf(player);
  if (!rocco) {
    if (/^\s*@?rocco\b/i.test(text)) callFromAfar(player, text, false);
    return;
  }
  const near = rocco.dimension.id === player.dimension.id && dist2(rocco.location, player.location) < 16 * 16;
  if (!near && !/^\s*@?rocco\b/i.test(text)) return;
  hear(rocco, player, text, false);
}

const CALLS = /\b(come|here|teleport|follow|vem|venha|volta)\b/;

/** Esta en una zona descargada: si lo llamaste se lo busca y viene; si no, te avisa que esta lejos. */
export function callFromAfar(player, text, echo = true) {
  const asked = normalize(text);
  if (!lastSeen(player)) player.sendMessage({ translate: "rocco.command.no_rocco" });
  else if (!P.CALL.test(asked) && !P.FAR_CALL.test(asked) && !CALLS.test(asked)) player.sendMessage({ translate: "rocco.command.far" });
  else {
    player.onScreenDisplay.setActionBar({ translate: "rocco.call.searching" });
    findRocco(player, (rocco) => {
      if (state(rocco) !== "active") return hear(rocco, player, text, echo);
      doVerb(rocco, player, "seguir", "");
      return teleportToOwner(rocco);
    });
  }
}

export async function hear(rocco, player, message, echo = true) {
  const text = String(message || "").trim();
  // Se pudo haber ido entre que escribio y ahora (el comando corre un tick despues).
  if (!text || !player.isValid || !rocco.isValid) return;
  // El nombre se guarda ahora: si el jugador se va mientras Rocco piensa, ya no se puede leer.
  const name = player.name;
  if (echo) safe("eco", () => player.sendMessage("§7<" + player.name + "> " + text));
  if (state(rocco) !== "active") {
    if (state(rocco) === "plant") player.sendMessage({ translate: "rocco.chat.asleep" });
    // Llamarlo trae su tumba al lado tuyo.
    else if (ownerId(rocco) === player.id && (P.CALL.test(normalize(text)) || P.FAR_CALL.test(normalize(text)))) callGrave(rocco, player);
    return;
  }
  // Del otro lado de un portal: no te escucha, pero si lo llamaste viene.
  if (rocco.dimension.id !== player.dimension.id) {
    callFromAfar(player, text, false);
    return;
  }
  const normalized = normalize(text);
  // Callarlo o pedirle que hable mas.
  if (P.SHUSH.test(normalized)) {
    setData(rocco, "quiet_until", Date.now() + 20 * 60 * 1000);
    setData(rocco, "chatty_until", 0);
  } else if (P.CHATTY.test(normalized)) {
    setData(rocco, "chatty_until", Date.now() + 30 * 60 * 1000);
    setData(rocco, "quiet_until", 0);
  }
  if (ownerId(rocco) === player.id) addTrust(rocco, 2);
  const offline = reply(rocco, text);
  // Las ordenes se hacen siempre igual (rapido y sin gastar IA), como el atajo de Java.
  if (offline.verb) {
    if (offline.text) say(rocco, offline.text, offline.face);
    doVerb(rocco, player, offline.verb, offline.arg);
    return;
  }
  if (aiAvailable()) {
    const r = rt(rocco);
    r.thinkUntil = now() + AI_TIMEOUT;
    setFace(rocco, "think", AI_TIMEOUT);
    const answer = await askAi(rocco, name, text);
    r.thinkUntil = 0;
    if (!rocco.isValid) return;
    if (answer && answer.texto) {
      say(rocco, answer.texto, answer.cara || "happy");
      if (answer.accion && player.isValid) doVerb(rocco, player, answer.accion, answer.arg || "");
      writeMemory(rocco, name + ": " + text.slice(0, 80) + " | Rocco: " + String(answer.texto).slice(0, 80));
      return;
    }
  }
  say(rocco, offline.text, offline.face);
}

// ---------------------------------------------------------------- las ordenes

/** Estas no cortan lo que esta haciendo: cocinando, "para" termina tranquilo y pedir lo mismo no lo reinicia. */
function keepsGoing(rocco, verb) {
  const r = rt(rocco);
  if (verb === "cofre") return true;
  if (verb === "mate") return r.task === "mate";
  if (verb === "cebar_mate") return r.task === "share";
  return !!r.scene && ["parar", "parar_cocina", "asado", "tortas_fritas"].includes(verb);
}

/** Montado solo sigue con lo que no necesita el piso; para lo demas se baja primero (como en Java). */
const KEEPS_RIDING = new Set(["seguir", "esperar", "quedarse", "parar", "bajar", "montar_lobo", "recordar_lugar", "olvidar_lugar", "receta",
  "teletransportarse", "venir", "aparecer", "cofre", "donde_guardo", "cofre_cosecha", "comprar", "vender"]);
/** Estas no se pueden volando, buceando ni en el barquito. */
const ON_FOOT = new Set(["dar_cola", "mate", "cebar_mate", "bailar", "aplaudir", "saludar", "festejar", "asado", "tortas_fritas", "jugar_truco",
  "truco", "sentarse", "dormir"]);

/** Bedrock no le deja ver a un complemento lo que ofrecen los aldeanos. */
const NO_TRADING = "Con los aldeanos de aca no me entiendo: no me muestran los precios. Comercia vos, que yo te miro las esmeraldas.";

export function doVerb(rocco, player, verb, arg) {
  if (rt(rocco).trip?.kind === "ride" && !KEEPS_RIDING.has(verb)) hopOff(rocco);
  if (ON_FOOT.has(verb) && !comeDown(rocco)) return;
  if (!keepsGoing(rocco, verb)) interrupt(rocco);
  switch (verb) {
    case "seguir":
      if (rt(rocco).pose !== "stand") standUp(rocco);
      setData(rocco, "follow", true);
      rt(rocco).errand?.cancel("order");
      // De viaje no hace falta: cuando vuelve a caminar toma las metas que correspondan.
      if (!rt(rocco).trip) safe("seguir", () => rocco.triggerEvent("rocco:follow"));
      return;
    case "esperar":
    case "quedarse":
      setData(rocco, "follow", false);
      rt(rocco).errand?.cancel("order");
      if (!rt(rocco).trip) safe("quedarse", () => rocco.triggerEvent("rocco:stay"));
      return;
    case "cofre":
      // Un complemento no puede abrir un cofre por su cuenta: se abre al tocarlo.
      safe("aviso", () => player.onScreenDisplay.setActionBar({ translate: "rocco.menu.chest_hint" }));
      return;
    case "parar":
      if (stopCooking(rocco)) return;
      stopAll(rocco, { keepTrip: true });
      return;
    case "parar_cocina":
      if (!stopCooking(rocco)) say(rocco, line("cook_not_cooking"), "bored");
      return;
    case "teletransportarse":
    case "venir":
    case "aparecer":
      teleportToOwner(rocco);
      return;
    case "montar_lobo":
      if (rt(rocco).trip) say(rocco, line("travel_busy"), "bored");
      else if (!askForWolf(rocco)) say(rocco, line("wolf_none"), "bored");
      else {
        rt(rocco).errand?.cancel("order");
        say(rocco, line("wolf_ack"), "cheer");
      }
      return;
    case "bajar":
      if (!askDown(rocco)) say(rocco, line("ride_down_none"), "bored");
      return;
    case "comer_cofre_ender":
      eatEnderChest(rocco, player);
      return;
    case "comprar":
    case "vender":
      say(rocco, NO_TRADING, "bored");
      return;
    case "tomar_roco_cola":
      if (rt(rocco).trip || rocco.isInWater) say(rocco, line("celebrate_cant"), "bored");
      else if (colaTooSoon(rocco)) say(rocco, line("cola_cooldown"), "smug");
      else if (makeRoom(rocco)) {
        say(rocco, line(arg === "coca" ? "cola_coca" : "cola_request"), "happy");
        drinkCola(rocco);
      }
      return;
    case "dar_cola":
      giveCola(rocco, player);
      return;
    case "mate":
      if (!drinkMate(rocco)) say(rocco, line("cook_already"), "smug");
      return;
    case "cebar_mate":
      shareMate(rocco, player);
      return;
    case "bailar":
    case "aplaudir":
    case "saludar":
      if (!makeRoom(rocco)) return;
      if (rt(rocco).pose !== "stand") standUp(rocco);
      if (verb === "bailar") dance(rocco);
      else if (verb === "aplaudir") clap(rocco);
      else wave(rocco);
      return;
    case "festejar":
      if (!makeRoom(rocco)) return;
      if (rt(rocco).pose !== "stand") standUp(rocco);
      if (!celebrate(rocco)) say(rocco, line("celebrate_cant"), "bored");
      return;
    case "asado":
      startAsado(rocco, player);
      return;
    case "tortas_fritas":
      startTortas(rocco, player);
      return;
    case "jugar_truco":
    case "truco":
      inviteTruco(rocco, player);
      return;
    case "sentarse":
      if (!makeRoom(rocco)) return;
      if (rt(rocco).pose === "sleep") standUp(rocco);
      sit(rocco);
      return;
    case "dormir":
      if (!makeRoom(rocco)) return;
      sleep(rocco);
      return;
    case "levantarse":
      standUp(rocco);
      return;
    case "quitar_mochila":
      removeBackpack(rocco, player);
      return;
    case "desequipar": {
      const worn = Object.keys(gear(rocco)).length > 0;
      unequipAll(rocco, player);
      say(rocco, line(worn ? "unequip_done" : "unequip_nothing"), worn ? "happy" : "bored");
      return;
    }
    default:
      doWork(rocco, player, verb, arg);
  }
}

export function teleportToOwner(rocco) {
  const o = owner(rocco);
  if (!o) return;
  if (rt(rocco).trip?.kind === "ride") return;
  if (busy(rocco)) stopAll(rocco);
  magicPuff(rocco.dimension, rocco.location);
  const dir = o.getViewDirection();
  const at = { x: o.location.x - dir.x * 1.5, y: o.location.y, z: o.location.z - dir.z * 1.5 };
  moveTo(rocco, o.dimension, at, (there) => system.runTimeout(() => {
    if (!there.isValid) return;
    magicPuff(there.dimension, there.location);
    say(there, line("teleport_arrived"), "smug");
    play(there, "wave");
  }, 2));
}
