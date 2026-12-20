// Rocco para Minecraft Bedrock: aca se conectan los eventos del juego con el resto.
import {
  world, system, Player, CommandPermissionLevel, CustomCommandParamType, CustomCommandStatus,
} from "@minecraft/server";
import { isRocco, displayName, roccoOf, rt, state, ownerId, play, say, setFace, sound, forget } from "./rocco.js";
import { line } from "./offline.js";
import { safe, now, dist2, tamed } from "./util.js";
import { tickAll, tickPresence, tickGifts, forgetPresence, onFirstJoin, onReturn, rememberLeaving, beginAwakening, spawnFor } from "./life.js";
import { openMenu, equipBackpack } from "./menu.js";
import { callFromAfar, hear, onScriptEvent } from "./chat.js";
import { aiStatusMessage } from "./speech.js";
import { trackPlayer } from "./context.js";
import { onRoccoHurt } from "./combat.js";
import { noteOwnerFight, onBlocked, onRoccoHit, onTargetPicked } from "./fight.js";
import { bottleLanded, useBottle } from "./bottle.js";
import { hitBy, followOwner, onDied, onOwnerDied, rise } from "./grave.js";
import { lookForLost } from "./keepup.js";
import { noticeEnderChest } from "./ender.js";
import { findRocco, lastSeen } from "./finder.js";
import { toggleWolf } from "./travel.js";
import { consumeAnim, consumed, isBad, isConsumable } from "./consume.js";
import { eatFood, busy, occupied, stopAll } from "./activities.js";
import { openLid } from "./lid.js";
import { drankCola } from "./burp.js";
import { touchShare, sippedMate, sharingWith, takeBackMate } from "./share.js";
import { touchCooking } from "./cooking.js";
import { trucoOf, trucoMate, trucoMateDrunk, endAllFor, sweepOrphans, horseHealth } from "./truco/session.js";
import { heldItem, setHeldItem, MATES, sipMate, isLentMate } from "./items.js";
import { exchange, forgetLink } from "./bridge.js";

// ---------------------------------------------------------------- comandos

system.beforeEvents.startup.subscribe((event) => {
  const reg = event.customCommandRegistry;
  // Sin comillas tambien: cada palabra es un dato opcional ("/r cebame un mate"). El juego deja 8 como mucho; lo mas
  // largo va entre comillas.
  const words = Array.from({ length: 7 }, (_, i) => ({ name: "palabra" + (i + 2), type: CustomCommandParamType.String }));
  for (const [name, description] of [["rocco:r", "Hablale a tu Rocco. Ej: /r cebame un mate"], ["rocco:decir", "Le decis algo a tu Rocco. Ej: /rocco:decir hola, como andas?"]]) {
    reg.registerCommand(
      {
        name, description,
        permissionLevel: CommandPermissionLevel.Any,
        cheatsRequired: false,
        mandatoryParameters: [{ name: "mensaje", type: CustomCommandParamType.String }],
        optionalParameters: words,
      },
      (origin, ...said) => {
        const player = origin.sourceEntity;
        if (!(player instanceof Player)) return { status: CustomCommandStatus.Failure, message: "Solo un jugador puede hablarle." };
        const text = said.filter((w) => w !== undefined).join(" ");
        system.run(() => {
          const rocco = roccoOf(player);
          if (!rocco) callFromAfar(player, text);
          else hear(rocco, player, text);
        });
        return { status: CustomCommandStatus.Success };
      },
    );
  }
  reg.registerCommand(
    {
      name: "rocco:menu",
      description: "Abre el menu de tu Rocco.",
      permissionLevel: CommandPermissionLevel.Any,
      cheatsRequired: false,
    },
    (origin) => {
      const player = origin.sourceEntity;
      if (!(player instanceof Player)) return { status: CustomCommandStatus.Failure };
      system.run(() => {
        const rocco = roccoOf(player);
        if (!rocco) player.sendMessage({ translate: lastSeen(player) ? "rocco.command.far" : "rocco.command.no_rocco" });
        else openMenu(rocco, player);
      });
      return { status: CustomCommandStatus.Success };
    },
  );
  reg.registerCommand(
    {
      name: "rocco:ia",
      description: "Como anda la IA de Rocco.",
      permissionLevel: CommandPermissionLevel.Any,
      cheatsRequired: false,
    },
    (origin) => {
      const player = origin.sourceEntity;
      if (!(player instanceof Player)) return { status: CustomCommandStatus.Failure };
      system.run(() => {
        player.sendMessage(aiStatusMessage(player));
      });
      return { status: CustomCommandStatus.Success };
    },
  );
  // Lo usa la app de voz e IA, muchas veces por segundo (bridge.js). No hace nada si lo escribis a mano.
  reg.registerCommand(
    {
      name: "rocco:puente",
      description: "Uso interno: la app de voz e IA de Rocco.",
      permissionLevel: CommandPermissionLevel.Any,
      cheatsRequired: false,
      mandatoryParameters: [
        { name: "sesion", type: CustomCommandParamType.String },
        { name: "vuelta", type: CustomCommandParamType.Integer },
        { name: "datos", type: CustomCommandParamType.String },
      ],
    },
    (origin, session, seq, chunk) => {
      const player = bridgePlayer(origin);
      if (!player) return { status: CustomCommandStatus.Failure, message: "R0" };
      return { status: CustomCommandStatus.Success, message: exchange(player, session, seq, chunk) };
    },
  );
  // Si perdiste a tu Rocco (o queres uno nuevo): brota otra vez al lado tuyo.
  reg.registerCommand(
    {
      name: "rocco:brotar",
      description: "Hace brotar a tu Rocco al lado tuyo (si no tenes uno).",
      permissionLevel: CommandPermissionLevel.GameDirectors,
      cheatsRequired: false,
    },
    (origin) => {
      const player = origin.sourceEntity;
      if (!(player instanceof Player)) return { status: CustomCommandStatus.Failure };
      system.run(() => {
        const already = () => player.sendMessage({ translate: "rocco.command.already" });
        // Puede estar en una zona descargada: brota otro solo si de verdad ya no esta.
        if (!findRocco(player, already, () => spawnFor(player))) spawnFor(player);
      });
      return { status: CustomCommandStatus.Success };
    },
  );
});

/** Una sola vez por mundo: el chat comun no le llega (Bedrock no lo deja leer) y nadie lo avisaba. */
function tellHowToTalk(player) {
  const key = "rocco:told_talk:" + player.id;
  const rocco = roccoOf(player);
  if (!rocco || state(rocco) === "plant" || world.getDynamicProperty(key)) return;
  world.setDynamicProperty(key, true);
  player.sendMessage({ translate: "rocco.talk.how" });
}

/** Quien conecto la app: el que escribio /connect. */
function bridgePlayer(origin) {
  for (const e of [origin.sourceEntity, origin.initiator]) if (e instanceof Player) return e;
  const all = world.getPlayers();
  return all.length === 1 ? all[0] : undefined;
}

// ---------------------------------------------------------------- entrar y salir

world.afterEvents.playerSpawn.subscribe((event) => {
  const player = event.player;
  if (!event.initialSpawn) {
    // Reapareciste: si te seguia, viene con vos.
    system.runTimeout(() => {
      if (player.isValid) safe("alcanzarte", () => followOwner(player));
    }, 10);
    return;
  }
  safe("regalo", () => onReturn(player));
  system.runTimeout(() => {
    if (!player.isValid) return;
    // Si se fue a mitad de un truco, que no le quede escondida la vida de la montura.
    horseHealth(player, true);
    safe("brotar", () => onFirstJoin(player));
    safe("como hablarle", () => tellHowToTalk(player));
    // Entraste lejos de el: si te seguia, viene; si cuida la casa, se despierta su zona para que siga.
    safe("alcanzarte", () => {
      if (!roccoOf(player) && lastSeen(player)?.h) findRocco(player, () => {});
      else followOwner(player);
    });
  }, 60);
});

world.beforeEvents.playerLeave.subscribe((event) => {
  const id = event.player.id;
  forgetPresence(id);
  forgetLink(id);
  system.run(() => {
    safe("hora", () => world.setDynamicProperty("rocco:left:" + id, Date.now()));
  });
});

// ---------------------------------------------------------------- tocar a Rocco

// Tocarlo llega por dos lados: el evento de script (trae al jugador) y el evento de la entidad
// (su componente minecraft:interact). El de script no siempre se dispara (con los jugadores
// simulados del servidor nunca), asi que el de la entidad hace de respaldo: busca al jugador que
// lo esta mirando de cerca. Se atiende una sola vez por toque.
const SIPS = ["rocco.player_sip1", "rocco.player_sip2", "rocco.player_sip3"];
const lastTouch = new Map();

// Antes de que pase nada: si corresponde abrir el cofre (parado, libre y sin agacharse) se deja seguir
// y el juego abre su pantalla de cofre; si no, se corta y se hace lo que toque (menu, comida, mate...).
world.beforeEvents.playerInteractWithEntity.subscribe((event) => {
  const { target: rocco, player, itemStack } = event;
  if (!isRocco(rocco)) {
    if (rocco.typeId !== "minecraft:wolf") return;
    if (player.isSneaking && !itemStack) touchWolf(event);
    else if (itemStack?.typeId === "minecraft:bone" && !tamed(rocco)) rememberTamer(rocco, player);
    return;
  }
  // Con una etiqueta con nombre, se lo pone el juego. Sin nombre no hace nada: es como tocarlo con cualquier cosa.
  if (itemStack?.typeId === "minecraft:name_tag" && itemStack.nameTag) return;
  const again = now() - (lastTouch.get(rocco.id) ?? -100) < 4;
  lastTouch.set(rocco.id, now());
  if (opensChest(rocco, player, itemStack)) {
    if (!again) system.run(() => safe("tapa", () => openLid(rocco, player)));
    return;
  }
  event.cancel = true;
  if (!again) system.run(() => safe("tocar", () => interact(rocco, player)));
});

/** El juego no dice de quien es un lobo ya domado: se anota cuando el hueso funciona. */
function rememberTamer(wolf, player) {
  const id = player.id;
  system.runTimeout(() => safe("lobo", () => {
    if (wolf.isValid && tamed(wolf)) wolf.setDynamicProperty("rocco:tamer", id);
  }), 3);
}

/** Agachado y con la mano vacia, a un lobo tuyo con Rocco cerca: le das (o le sacas) permiso para subirse. */
function touchWolf(event) {
  const { target: wolf, player } = event;
  if (!tamed(wolf) || (wolf.getDynamicProperty("rocco:tamer") ?? player.id) !== player.id) return;
  const rocco = roccoOf(player);
  if (!rocco || rocco.dimension.id !== wolf.dimension.id || dist2(rocco.location, wolf.location) > 16 * 16) return;
  event.cancel = true;
  if (now() - (lastTouch.get(wolf.id) ?? -100) < 4) return;
  lastTouch.set(wolf.id, now());
  system.run(() => safe("lobo", () => {
    const allowed = toggleWolf(rocco, wolf);
    const name = wolf.nameTag ? { text: wolf.nameTag } : { translate: "entity.wolf.name" };
    player.onScreenDisplay.setActionBar({ translate: allowed ? "rocco.wolf.allowed" : "rocco.wolf.denied", with: { rawtext: [name] } });
  }));
}

function opensChest(rocco, player, held) {
  if (state(rocco) !== "active" || player.isSneaking) return false;
  if (ownerId(rocco) && ownerId(rocco) !== player.id) return false;
  if (held && (held.typeId.startsWith("rocco:mochila_") || isConsumable(held) || isLentMate(held))) return false;
  const r = rt(rocco);
  // Flotando tambien se puede; volando, buceando, remando o montado no.
  if (r.trip && r.trip.kind !== "surface") return false;
  return !occupied(rocco) || r.lid?.step === "open";
}

function toucher(rocco) {
  let best;
  let bestScore = Infinity;
  for (const p of world.getPlayers()) {
    if (p.dimension.id !== rocco.dimension.id) continue;
    const head = p.getHeadLocation();
    const to = { x: rocco.location.x - head.x, y: rocco.location.y + 0.7 - head.y, z: rocco.location.z - head.z };
    const d = Math.hypot(to.x, to.y, to.z);
    if (d > 7) continue;
    const v = p.getViewDirection();
    const cos = (v.x * to.x + v.y * to.y + v.z * to.z) / (d || 1);
    // Mirandolo de frente pesa mucho mas que estar cerca.
    const score = d * (2 - cos);
    if (score < bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

function onTouchedEvent(rocco) {
  const at = now();
  system.runTimeout(() => {
    if (!rocco.isValid || (lastTouch.get(rocco.id) ?? -100) >= at - 1) return;
    const player = toucher(rocco);
    if (!player) return;
    lastTouch.set(rocco.id, now());
    safe("tocar", () => interact(rocco, player));
  }, 1);
}

function interact(rocco, player) {
  const s = state(rocco);
  if (s === "plant") {
    beginAwakening(rocco, player);
    return;
  }
  if (s === "awakening" || s === "rising" || s === "dying") return;
  if (s === "grave") {
    rise(rocco, player);
    return;
  }
  if (ownerId(rocco) && ownerId(rocco) !== player.id) {
    player.sendMessage({ rawtext: [{ text: "<" + displayName(rocco) + "> " + line("menu_not_yours") }] });
    return;
  }
  const held = heldItem(player);
  if (held && !player.isSneaking) {
    if (held.typeId.startsWith("rocco:mochila_")) {
      setHeldItem(player, undefined);
      equipBackpack(rocco, player, held);
      return;
    }
    // Comida: deja lo liviano que estuviera haciendo (bailar, un mate solo, una cola) y come.
    // En una escena larga o mientras te ceba mate, no: ahi se abre el menu.
    if (isConsumable(held) && canStopForFood(rocco)) {
      if (busy(rocco)) stopAll(rocco);
      feed(rocco, player, held);
      return;
    }
  }
  if (takeBackMate(rocco, player)) return;
  if (!player.isSneaking) {
    // Con el mate en el medio, agarra el que te ofrece o se lo devolves; cocinando, te pasa lo que hay.
    if (touchShare(rocco, player) || touchCooking(rocco, player) || trucoOf(rocco)) return;
  }
  openMenu(rocco, player);
}

const LIGHT_TASKS = new Set(["mate", "dance", "cola", "wave", "clap", "celebrate", "give", "eat"]);

function canStopForFood(rocco) {
  const r = rt(rocco);
  if (r.scene || (r.trip && r.trip.kind !== "surface")) return false;
  return !r.task || LIGHT_TASKS.has(r.task);
}

function feed(rocco, player, held) {
  const bad = isBad(held);
  const one = held.clone();
  if (held.amount <= 1) setHeldItem(player, undefined);
  else {
    held.amount -= 1;
    setHeldItem(player, held);
  }
  const anim = consumeAnim(one);
  eatFood(rocco, bad, one.typeId, anim);
  if (anim.startsWith("food")) sound(rocco, "rocco.chew", 0.8);
  system.runTimeout(() => {
    if (!rocco.isValid) return;
    one.amount = 1;
    consumed(rocco, one);
    if (anim.startsWith("food")) say(rocco, line("eat"), bad ? "sad" : "bliss");
  }, 30);
}

// ---------------------------------------------------------------- peleas y la tumba

world.afterEvents.entityHitEntity.subscribe((event) => {
  const attacker = event.damagingEntity;
  if (isRocco(event.hitEntity)) safe("le pegan", () => hitBy(event.hitEntity, attacker));
  if (attacker?.typeId === "minecraft:player" && event.hitEntity?.isValid) {
    const mine = safe("tu pelea", () => roccoOf(attacker));
    if (mine) noteOwnerFight(mine, event.hitEntity, false);
    return;
  }
  // Caminando a un trabajo "persigue" un marcador invisible (walk.js): eso no es una pelea.
  if (!isRocco(attacker) || event.hitEntity?.typeId.startsWith("rocco:meta_")) return;
  const r = rt(attacker);
  r.lastHitAt = now();
  safe("golpe", () => onRoccoHit(attacker, event.hitEntity));
});

world.afterEvents.entityHurt.subscribe((event) => {
  const hurt = event.hurtEntity;
  if (hurt?.typeId === "minecraft:player" && event.damageSource?.damagingEntity?.isValid) {
    const mine = safe("tu pelea", () => roccoOf(hurt));
    if (mine) noteOwnerFight(mine, event.damageSource.damagingEntity, true);
    return;
  }
  if (!isRocco(hurt)) return;
  rt(hurt).lastHitAt = now();
  // El golpe mortal lo frena el damage_sensor (evento rocco:died). Esto es el respaldo: medio corazon.
  if (atFloor(hurt)) {
    system.run(() => safe("tumba", () => onDied(hurt)));
    return;
  }
  safe("lastimado", () => onRoccoHurt(hurt, event.damage, event.damageSource));
});

world.afterEvents.entityHealthChanged.subscribe((event) => {
  const rocco = event.entity;
  if (event.newValue <= 1 && isRocco(rocco) && state(rocco) === "active") system.run(() => safe("tumba", () => onDied(rocco)));
}, { entityTypes: ["rocco:rocco"] });

function atFloor(rocco) {
  const health = rocco.getComponent("minecraft:health");
  return !!health && health.currentValue <= 1 && state(rocco) === "active";
}

// Te moriste o cruzaste un portal: si te estaba siguiendo, aparece con vos.
world.afterEvents.entityDie.subscribe((event) => {
  const player = event.deadEntity;
  if (player?.isValid) safe("te moriste", () => onOwnerDied(player));
}, { entityTypes: ["minecraft:player"] });

world.afterEvents.playerDimensionChange.subscribe((event) => {
  const player = event.player;
  system.runTimeout(() => {
    if (player.isValid) safe("alcanzarte", () => followOwner(player));
  }, 20);
});

world.afterEvents.playerPlaceBlock.subscribe((event) => {
  safe("cofre de ender", () => noticeEnderChest(event.player, event.block));
}, { blockTypes: ["minecraft:ender_chest"] });

world.afterEvents.dataDrivenEntityTrigger.subscribe((event) => {
  const rocco = event.entity;
  if (!isRocco(rocco)) return;
  if (event.eventId === "rocco:interacted") onTouchedEvent(rocco);
  else if (event.eventId === "rocco:died") system.run(() => safe("tumba", () => onDied(rocco)));
  else if (event.eventId === "rocco:target_on") system.run(() => rocco.isValid && safe("pelea", () => onTargetPicked(rocco)));
  else if (event.eventId === "rocco:blocked") system.run(() => rocco.isValid && safe("escudo", () => onBlocked(rocco)));
}, { entityTypes: ["rocco:rocco"], eventTypes: ["rocco:died", "rocco:interacted", "rocco:target_on", "rocco:blocked"] });

world.afterEvents.entityRemove.subscribe((event) => {
  if (event.typeId === "rocco:rocco") forget(event.removedEntityId);
});

// ---------------------------------------------------------------- tomar mate y Roco Cola

world.afterEvents.itemCompleteUse.subscribe((event) => {
  const player = event.source;
  const id = event.itemStack?.typeId;
  if (!player || !id) return;
  if (MATES.includes(id)) {
    const stack = event.itemStack;
    system.run(() => {
      const rocco = roccoOf(player);
      const lost = isLentMate(stack) && !trucoMate(player) && !(rocco && sharingWith(rocco, player));
      const sips = sipMate(player, stack, lost);
      if (!sips) return;
      safe("sorbo", () => player.dimension.playSound(SIPS[sips - 1], player.location, { volume: 0.6 }));
      if (sips < 3) return;
      // El ultimo sorbo te deja con pilas por un ratito.
      safe("mate", () => player.addEffect("haste", 200, { amplifier: 0, showParticles: false }));
      if (trucoMateDrunk(player)) return;
      if (rocco) sippedMate(rocco, player, sips);
    });
    return;
  }
  if (id === "rocco:roco_cola" || id === "rocco:roco_cola_half") {
    system.run(() => {
      safe("cola", () => {
        player.addEffect("speed", 20 * 30, { amplifier: 0 });
        player.addEffect("haste", 20 * 30, { amplifier: 0 });
      });
      drankCola(player);
    });
  }
});

// La Roco Cola vacia: se tira, o agachado contra un bloque queda la botella rota.
world.afterEvents.itemUse.subscribe((event) => {
  if (event.itemStack?.typeId === "rocco:roco_cola_empty") safe("botella", () => useBottle(event.source));
});
world.afterEvents.projectileHitBlock.subscribe((event) => {
  if (event.projectile?.isValid && event.projectile.typeId === "rocco:botella_lanzada") safe("botella", () => bottleLanded(event));
});
world.afterEvents.projectileHitEntity.subscribe((event) => {
  if (event.projectile?.isValid && event.projectile.typeId === "rocco:botella_lanzada") safe("botella", () => bottleLanded(event));
});

// ---------------------------------------------------------------- la IA (paquete aparte)

system.afterEvents.scriptEventReceive.subscribe((event) => {
  if (event.id.startsWith("rocco:")) safe("IA", () => onScriptEvent(event.id, event.message));
});

// ---------------------------------------------------------------- el reloj

system.runInterval(() => tickAll(), 1);
system.runInterval(() => world.getPlayers().forEach((p) => safe("paseo", () => trackPlayer(p))), 20);
system.runInterval(() => safe("buscarlo", () => lookForLost()), 100);
system.runInterval(() => safe("presencia", () => tickPresence()), 1200);
system.runInterval(() => safe("regalo", () => tickGifts()), 40);
system.runInterval(() => safe("piezas sueltas", () => sweepOrphans()), 200);

world.afterEvents.playerLeave?.subscribe((event) => {
  system.run(() => {
    for (const p of world.getPlayers()) if (p.id === event.playerId) endAllFor(p);
  });
});

console.warn("[Rocco] listo");
export { setFace };
