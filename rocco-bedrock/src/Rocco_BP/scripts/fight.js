// Las peleas (RoccoCombat.Fight de Java). A quien ataca, y acercarse y tirarle el golpe, lo hace el juego con
// sus metas (data_gen.py); aca va lo demas: la postura, el daño en el tick justo de la animacion, el escudo,
// el arco, la botella rota y el desgaste.
import { system, ItemStack } from "@minecraft/server";
import { cutAnim, owner, ownerId, play, rt, say, setFace, state } from "./rocco.js";
import { line } from "./offline.js";
import { chance, dist2, now, safe, tamed } from "./util.js";
import { equipFrom, gear, gearDetails, showGear, targetsOf, wearPart, weaponDamage } from "./combat.js";
import { goTo, halt, lookTo } from "./walk.js";
import { rest, startErrand } from "./errand.js";
import { count, take } from "./bag.js";
import { inventoryOf } from "./items.js";
import { occupied, stopAll } from "./activities.js";

const CALM_DOWN = 60; // despues de pelear queda en guardia un ratito
const GIVE_UP = 24;
const RANGED_MIN = 6;
const RANGED_MAX = 12;
const REACH = 3.4;
const ARROW_DAMAGE = 4.5; // lo que saca por lo menos una flecha suya
const SMASH_TICK = 23;
const SMASH_DISTANCE = 2.5;
const BOTTLE_CHANCE = 0.4;
const RECOVER = 3; // despues de pegar, lo que tarda en levantar el escudo

const ARROW = (stack) => /^minecraft:.*arrow$/.test(stack.typeId);
const family = (e, name) => !!safe("familia", () => e.getComponent("minecraft:type_family")?.hasTypeFamily(name));
const isMonster = (e) => family(e, "monster");
// El juego no deja que una mascota les pegue a estos (ni aunque los ataques vos): va el script.
const PET_SHY = new Set(["minecraft:creeper", "minecraft:ghast"]);
export const alive = (e) => !!e?.isValid && (safe("vida", () => e.getComponent("minecraft:health")?.currentValue) ?? 0) > 0;

/** Animacion, cuanto dura, en que tick pega y cada cuanto puede volver a pegar. */
function attackOf(id) {
  if (/_axe$/.test(id ?? "")) return { anim: "attack_chop", ticks: 15, hit: 7, every: 20 };
  if (id === "minecraft:trident") return { anim: "attack_thrust", ticks: 12, hit: 6, every: 19 };
  if (/_sword$/.test(id ?? "")) return { anim: "attack_swing", ticks: 12, hit: 5, every: 13 };
  if (id === "rocco:botella_rota") return { anim: "attack_swing", ticks: 12, hit: 5, every: 12 };
  return { anim: "attack_punch", ticks: 9, hit: 3, every: 9 };
}

const hasBow = (rocco) => /bow$/.test(gear(rocco).main ?? "");
const canShoot = (rocco) => hasBow(rocco) && count(inventoryOf(rocco), ARROW) > 0;

/** Peleando, o todavia en guardia despues de pelear. */
export function fighting(rocco) {
  const r = rt(rocco);
  return !!r.fight || now() < (r.calmUntil ?? 0);
}

/** Una frase que no se repite hasta que pase ese tiempo. */
function sayOnce(rocco, category, gap, face) {
  const r = rt(rocco);
  if (now() - (r.lastLine[category] ?? -gap) < gap) return;
  r.lastLine[category] = now();
  say(rocco, line(category), face);
}

// ---------------------------------------------------------------- empezar y terminar

export function startFight(rocco, target, { quiet = false } = {}) {
  const r = rt(rocco);
  if (r.fight?.target === target || r.fight?.target.id === target.id) return r.fight;
  const fresh = !r.fight;
  r.fight = { target, quiet, hitAt: -100, seenAt: now(), bottle: r.fight?.bottle ?? (!gear(rocco).main && chance(BOTTLE_CHANCE)) };
  // Sentado, con el mate o bailando tambien te defiende: deja eso y va.
  if (fresh && !r.errand && !r.trip && occupied(rocco) && !r.scene) stopAll(rocco);
  if (fresh && !quiet) sayOnce(rocco, "combat_start", 400, "angry");
  return r.fight;
}

function endFight(rocco, won) {
  const r = rt(rocco);
  const f = r.fight;
  r.fight = null;
  r.calmUntil = now() + CALM_DOWN;
  cover(rocco, false);
  // Si le acaban de pegar es que le exploto encima (un creeper): no hay nada que festejar.
  if (!won || f.quiet || now() - (r.lastHitAt ?? -99) < 6) return;
  sayOnce(rocco, gear(rocco).main === "rocco:botella_rota" ? "bottle_win" : "combat_win", 600, "smug");
}

/** El juego le eligio a quien atacar, pero no dice a quien: el que vos golpeaste, el que te golpeo o el monstruo mas cercano. */
export function onTargetPicked(rocco) {
  const r = rt(rocco);
  if (state(rocco) !== "active" || r.walk !== undefined || r.fight) return;
  const recent = (hit) => hit && now() - hit.at < 60 && alive(hit.entity) && hit.entity.dimension.id === rocco.dimension.id;
  let target = [r.ownerHit, r.ownerHurtBy].find(recent)?.entity;
  target ??= safe("cerca", () => rocco.dimension.getEntities({ location: rocco.location, maxDistance: 14, families: ["monster"], excludeTypes: [...PET_SHY], closest: 1 }))?.[0];
  if (target) startFight(rocco, target);
}

/** Lo que le pegaste vos y lo que te pego a vos. */
export function noteOwnerFight(rocco, entity, hurtBy) {
  if (entity.id === rocco.id || entity.typeId.startsWith("rocco:")) return;
  rt(rocco)[hurtBy ? "ownerHurtBy" : "ownerHit"] = { entity, at: now() };
  // Las metas del juego a veces no lo toman (un creeper nunca; otros, si Rocco estaba en otra cosa): va igual.
  system.runTimeout(() => safe("ayudarte", () => {
    if (rocco.isValid && rt(rocco).fight?.target.id !== entity.id) charge(rocco, entity);
  }), PET_SHY.has(entity.typeId) ? 1 : 15);
}

/** A quien puede atacar sin que se lo pidas: las casillas de su menu (RoccoCombat.mayAttack de Java). */
export function mayAttack(rocco, target) {
  if (!alive(target) || target.dimension.id !== rocco.dimension.id || family(target, "rocco") || target.typeId.startsWith("rocco:")) return false;
  if (target.id === ownerId(rocco) || tamed(target)) return false;
  const allowed = targetsOf(rocco);
  if (target.typeId === "minecraft:player") return !!(allowed & 4) && !/creative|spectator/i.test(String(safe("modo", () => target.getGameMode())));
  return !!(allowed & (isMonster(target) ? 1 : 2));
}

/** Va y lo pelea, si puede dejar lo que esta haciendo (sentado, tomando mate o bailando, si; trabajando o cocinando, no). */
function charge(rocco, target) {
  const r = rt(rocco);
  if (state(rocco) !== "active" || r.errand || r.scene || r.trip || !mayAttack(rocco, target)) return false;
  if (r.fight && alive(r.fight.target)) return false;
  if (dist2(target.location, rocco.location) > GIVE_UP * GIVE_UP) return false;
  return startErrand(rocco, owner(rocco), "fight", "fight", (errand) => brawl(rocco, errand, target));
}

/** Cada segundo: un creeper que se te viene encima. A los demas monstruos los busca el juego (hunt_hostiles). */
export function tickThreats(rocco) {
  const r = rt(rocco);
  const boss = owner(rocco);
  if (r.fight || r.errand || r.trip || r.scene || !boss || boss.dimension.id !== rocco.dimension.id || !(targetsOf(rocco) & 1)) return;
  if (/creative|spectator/i.test(String(safe("modo", () => boss.getGameMode())))) return;
  const creepers = safe("cerca", () => rocco.dimension.getEntities({ type: "minecraft:creeper", location: boss.location, maxDistance: 12 })) ?? [];
  const eyes = boss.getHeadLocation();
  const seen = creepers.filter((c) => {
    const to = { x: c.location.x - eyes.x, y: c.location.y + 1 - eyes.y, z: c.location.z - eyes.z };
    const len = Math.hypot(to.x, to.y, to.z);
    return len < 1.5 || !safe("vista", () => rocco.dimension.getBlockFromRay(eyes, to, { maxDistance: len - 0.8, includePassableBlocks: false }));
  });
  seen.sort((a, b) => dist2(a.location, boss.location) - dist2(b.location, boss.location));
  if (seen[0]) charge(rocco, seen[0]);
}

// ---------------------------------------------------------------- cada tick

export function tickFight(rocco, t) {
  const r = rt(rocco);
  const f = r.fight;
  if (!f) return;
  if (r.errand?.kind === "attack" || r.errand?.kind === "fight") f.seenAt = t;
  if (!alive(f.target)) {
    endFight(rocco, t - f.hitAt < 100);
    return;
  }
  const d = f.target.dimension.id === rocco.dimension.id ? Math.sqrt(dist2(f.target.location, rocco.location)) : Infinity;
  if (d < 10) f.seenAt = Math.max(f.seenAt, f.hitAt);
  if (d > GIVE_UP || t - f.seenAt > 160) {
    endFight(rocco, false);
    return;
  }
  const g = gear(rocco);
  // Con escudo se cubre apenas cayo su golpe y hasta que vuelve a pegar, si lo tiene encima.
  const attack = attackOf(g.main);
  const since = t - f.hitAt;
  cover(rocco, g.off === "minecraft:shield" && d < 3.2 && since >= attack.hit + RECOVER && since < attack.every + 8 && !occupiedByOther(rocco));
  if (r.errand || occupied(rocco) || r.trip) return;
  if (canShoot(rocco)) {
    if (d < RANGED_MAX + 8) startErrand(rocco, owner(rocco), "fight", "fight", (errand) => shootOut(rocco, errand, f));
  } else if (hasBow(rocco)) {
    sayOnce(rocco, "combat_no_arrows", 1200, "angry");
  } else if (f.bottle && !g.main && d > SMASH_DISTANCE && rocco.isOnGround && !rocco.isInWater) {
    startErrand(rocco, owner(rocco), "fight", "fight", (errand) => smash(rocco, errand, f));
  }
}

const occupiedByOther = (rocco) => { const r = rt(rocco); return !!r.task || !!r.scene || !!r.lid || r.pose !== "stand"; };

function cover(rocco, on) {
  const r = rt(rocco);
  if (!!r.blocking === on) return;
  r.blocking = on;
  // Sin esperar a que termine de bajar el arma o de quejarse.
  if (on && /^(attack_|hurt_light)/.test(r.animName ?? "")) cutAnim(rocco);
  safe("escudo", () => rocco.setProperty("rocco:blocking", on));
}

/** Le pegaron en el escudo: no le hace nada y el otro sale para atras. */
export function onBlocked(rocco) {
  safe("escudo", () => rocco.dimension.playSound("item.shield.block", rocco.location, { volume: 1 }));
  const foe = rt(rocco).fight?.target;
  if (!alive(foe) || dist2(foe.location, rocco.location) > 16) return;
  const dx = foe.location.x - rocco.location.x;
  const dz = foe.location.z - rocco.location.z;
  const d = Math.hypot(dx, dz) || 1;
  safe("escudo", () => foe.applyKnockback({ x: (dx / d) * 0.5, z: (dz / d) * 0.5 }, 0.2));
}

/** El bucle de pelea: en guardia, corriendo con el arma, apuntando o detras del escudo. null si no pelea. */
export function stanceAnim(rocco) {
  const r = rt(rocco);
  const t = now();
  if (!fighting(rocco) || r.pose !== "stand" || (r.errand && r.errand.kind !== "attack" && r.errand.kind !== "fight")) return null;
  if (r.faceUntil <= t) setFace(rocco, "serious", 20);
  if (r.aim) return r.aim;
  if (r.blocking) return "shield_block";
  const v = rocco.getVelocity();
  if (Math.hypot(v.x, v.z) > 0.04) r.movedAt = t;
  return t - (r.movedAt ?? -10) < 4 ? "combat_run" : "combat_idle";
}

// ---------------------------------------------------------------- pegar

/** Rocco le tiro el golpe (entityHitEntity): su animacion, y en el tick justo el daño de verdad. */
export function onRoccoHit(rocco, target) {
  const r = rt(rocco);
  const f = startFight(rocco, target);
  f.seenAt = now();
  if (r.task || r.scene || f.queued) return;
  // Un hacha es mas lenta que lo que el juego espera entre golpe y golpe: ese golpe sale cuando le toca.
  const wait = f.hitAt + attackOf(gear(rocco).main).every - now();
  if (wait <= 0) {
    strike(rocco, target, f, true);
    return;
  }
  f.queued = true;
  system.runTimeout(() => {
    f.queued = false;
    if (rocco.isValid && r.fight === f && !r.errand && alive(target)) strike(rocco, target, f, false);
  }, wait);
}

function strike(rocco, target, f, pushed) {
  const attack = attackOf(gear(rocco).main);
  f.hitAt = now();
  cover(rocco, false);
  swing(rocco, attack);
  system.runTimeout(() => land(rocco, target, attack, pushed), attack.hit);
}

function swing(rocco, attack) {
  play(rocco, attack.anim);
  setFace(rocco, "angry", 20);
}

/** 'pushed': el juego ya lo empujo al tocarlo; un segundo empujon lo mandaba por el aire. */
function land(rocco, target, attack, pushed = false) {
  if (!rocco.isValid || state(rocco) !== "active" || !alive(target) || target.dimension.id !== rocco.dimension.id) return;
  if (dist2(target.location, rocco.location) > (REACH + 0.6) ** 2) return;
  const main = gear(rocco).main;
  const magic = gearDetails(rocco, "main").e ?? [];
  const damage = weaponDamage(main, magic, target);
  const left = target.getComponent("minecraft:health").currentValue;
  const boss = owner(rocco);
  // El golpe final va a tu nombre: asi suelta experiencia, como en Java.
  const last = left <= damage && boss && target.typeId !== "minecraft:player" && dist2(boss.location, rocco.location) < 48 * 48;
  // Los creepers ignoran a Rocco, como en Java: el golpe no lleva su firma, asi no se dan vuelta a explotarle.
  const anonymous = target.typeId === "minecraft:creeper" && !last;
  const flying = target.getVelocity();
  const hurt = safe("golpe", () => target.applyDamage(damage, anonymous ? { cause: "entityAttack" } : { cause: "entityAttack", damagingEntity: last ? boss : rocco }));
  if (anonymous && hurt && target.isValid) {
    const away = { x: target.location.x - rocco.location.x, z: target.location.z - rocco.location.z };
    const d = Math.hypot(away.x, away.z) || 1;
    safe("empujon", () => target.applyKnockback({ x: (away.x / d) * 0.45, z: (away.z / d) * 0.45 }, 0.32));
  }
  if (pushed && target.isValid && target.typeId !== "minecraft:player") {
    safe("empujon", () => {
      target.clearVelocity();
      target.applyImpulse(flying);
    });
  }
  safe("golpe", () => rocco.dimension.playSound(attack.anim === "attack_punch" ? "game.player.attack.strong" : "game.player.attack.sweep", target.location, { volume: 0.7, pitch: 0.9 + Math.random() * 0.2 }));
  if (!hurt) return;
  const fire = magic.find(([id]) => /fire_aspect/.test(id))?.[1];
  if (fire && target.isValid) safe("fuego", () => target.setOnFire(fire * 4, true));
  wearWeapon(rocco);
}

/** El arma se gasta al pegar, como la tuya. La botella rota dura 40 golpes y se hace pedazos. */
function wearWeapon(rocco) {
  const id = gear(rocco).main;
  if (!wearPart(rocco, "main", 1)) return;
  if (id !== "rocco:botella_rota") {
    say(rocco, line("combat_weapon_broke"), "sad");
    return;
  }
  shatter(rocco.dimension, { x: rocco.location.x, y: rocco.location.y + 0.5, z: rocco.location.z }, 1);
  say(rocco, line("bottle_broke"), "sad");
}

/** Vidrios y ruido de vidrio roto. */
export function shatter(dimension, at, pitch) {
  safe("vidrio", () => dimension.playSound("random.glass", at, { volume: 1, pitch }));
  safe("vidrio", () => dimension.spawnParticle("rocco:glass_shard", at));
}

/** Pelea por orden ("ataca a la vaca"): se acerca y le pega hasta que no quede o se le escape. */
export function* brawl(rocco, errand, target) {
  // Pegarle hace que le peguen: no tiene que soltar la pelea por eso.
  errand.fighting = true;
  // Si se lo ordenaste ya contesto "voy": que no grite ademas lo suyo.
  const f = startFight(rocco, target, { quiet: errand.kind === "attack" });
  const until = now() + 20 * 60;
  try {
    while (alive(target) && now() < until) {
      if (target.dimension.id !== rocco.dimension.id || dist2(target.location, rocco.location) > 40 * 40) break;
      if (canShoot(rocco)) {
        yield* shootOut(rocco, errand, f);
        continue;
      }
      if (hasBow(rocco)) sayOnce(rocco, "combat_no_arrows", 1200, "angry");
      if (f.bottle && !gear(rocco).main && dist2(target.location, rocco.location) > SMASH_DISTANCE ** 2) yield* smash(rocco, errand, f);
      if (!(yield* goTo(rocco, target, 2, { seconds: 12, blink: false }))) {
        if (!alive(target) || !(yield* goTo(rocco, target, 2, { seconds: 3 }))) break;
      }
      lookTo(rocco, target.location);
      const attack = attackOf(gear(rocco).main);
      cover(rocco, false);
      swing(rocco, attack);
      f.hitAt = now();
      yield* rest(attack.hit);
      land(rocco, target, attack);
      yield* rest(Math.max(attack.ticks, attack.every) - attack.hit);
    }
  } finally {
    errand.fighting = false;
  }
}

// ---------------------------------------------------------------- arco y ballesta

function* shootOut(rocco, errand, f) {
  errand.fighting = true;
  const r = rt(rocco);
  const { target } = f;
  const until = now() + 20 * 60;
  const sees = () => {
    const from = rocco.getHeadLocation();
    const to = { x: target.location.x - from.x, y: target.location.y + 0.9 - from.y, z: target.location.z - from.z };
    const len = Math.hypot(to.x, to.y, to.z);
    return !safe("vista", () => rocco.dimension.getBlockFromRay(from, to, { maxDistance: Math.max(0.1, len - 0.5), includePassableBlocks: false }));
  };
  try {
    while (alive(target) && canShoot(rocco) && now() < until && target.dimension.id === rocco.dimension.id) {
      const d = Math.sqrt(dist2(target.location, rocco.location));
      if (d > GIVE_UP) return;
      if (d > RANGED_MAX || !sees()) {
        const before = now();
        yield* goTo(rocco, target, RANGED_MAX - 4, { seconds: 3, blink: false });
        if (now() - before < 2) yield* goTo(rocco, target, 3, { seconds: 2, blink: false });
        if (now() - before < 2) yield;
        if (alive(target) && sees()) continue;
        if (now() - f.hitAt > 400 && now() - f.seenAt > 200) return;
        continue;
      }
      if (d < RANGED_MIN && !f.cornered) {
        const away = { x: rocco.location.x + ((rocco.location.x - target.location.x) / (d || 1)) * 4, y: rocco.location.y, z: rocco.location.z + ((rocco.location.z - target.location.z) / (d || 1)) * 4 };
        yield* goTo(rocco, away, 1, { seconds: 1.2, blink: false });
        // Si no pudo alejarse, tira igual de cerca.
        f.cornered = alive(target) && Math.sqrt(dist2(target.location, rocco.location)) < d + 0.5;
        if (!alive(target)) return;
      } else f.cornered = false;
      halt(rocco);
      yield* shoot(rocco, target, f);
    }
  } finally {
    r.aim = undefined;
    errand.fighting = false;
  }
}

const level = (rocco, name) => (gearDetails(rocco, "main").e ?? []).find(([id]) => id.includes(name))?.[1] ?? 0;

/** Tensa, apunta un momento y suelta. */
function* shoot(rocco, target, f) {
  const r = rt(rocco);
  const crossbow = gear(rocco).main === "minecraft:crossbow";
  const noise = (id, volume = 1, pitch = 1) => safe("sonido", () => rocco.dimension.playSound(id, rocco.location, { volume, pitch }));
  lookTo(rocco, target.location);
  play(rocco, crossbow ? "crossbow_charge" : "bow_draw");
  if (crossbow) noise("crossbow.loading.start", 0.6);
  for (let i = 0; i < (crossbow ? 25 : 20); i++) {
    if (alive(target)) lookTo(rocco, target.location);
    yield;
  }
  if (crossbow) noise("crossbow.loading.end", 0.6);
  r.aim = crossbow ? "crossbow_aim" : "bow_aim";
  for (let i = 0; i < 8; i++) {
    if (alive(target)) lookTo(rocco, target.location);
    yield;
  }
  r.aim = undefined;
  if (!alive(target)) return;
  const [ammo] = take(inventoryOf(rocco), ARROW, 1);
  if (!ammo) return;
  if (level(rocco, "infinity") && ammo.typeId === "minecraft:arrow") inventoryOf(rocco).addItem(ammo);
  play(rocco, crossbow ? "crossbow_shoot" : "bow_release");
  setFace(rocco, "angry", 20);
  const from = { x: rocco.location.x, y: rocco.location.y + 0.8, z: rocco.location.z };
  const to = { x: target.location.x - from.x, y: target.location.y + 0.7 - from.y, z: target.location.z - from.z };
  const flat = Math.hypot(to.x, to.z);
  const len = Math.hypot(flat, to.y) || 1;
  from.x += (to.x / len) * 0.8;
  from.z += (to.z / len) * 0.8;
  safe("flecha", () => {
    const arrow = rocco.dimension.spawnEntity("minecraft:arrow", from);
    const flight = arrow.getComponent("minecraft:projectile");
    // Si esta flecha lo remata, va a tu nombre: suelta experiencia.
    const boss = owner(rocco);
    const last = (target.getComponent("minecraft:health")?.currentValue ?? 99) <= ARROW_DAMAGE;
    flight.owner = last && boss && target.typeId !== "minecraft:player" ? boss : rocco;
    // Un poco para arriba segun la distancia, por la caida.
    const speed = 2.4;
    flight.shoot({ x: (to.x / len) * speed, y: (to.y / len) * speed + flat * 0.022, z: (to.z / len) * speed });
    if (level(rocco, "flame")) arrow.setOnFire(5, false);
  });
  noise(crossbow ? "crossbow.shoot" : "random.bow", 1, 1 / (Math.random() * 0.4 + 0.8));
  f.hitAt = now();
  wearWeapon(rocco);
  yield* rest(crossbow ? 18 : 12);
}

// ---------------------------------------------------------------- la botella rota

/** Revienta una Roco Cola vacia contra el piso (si no tiene, la saca igual de la cabeza) y pelea con el pico. */
function* smash(rocco, errand, f) {
  errand.fighting = true;
  f.bottle = false;
  halt(rocco);
  const face = () => alive(f.target) && lookTo(rocco, f.target.location);
  face();
  take(inventoryOf(rocco), (s) => s.typeId === "rocco:roco_cola_empty", 1);
  const ticks = play(rocco, "bottle_smash");
  say(rocco, line("bottle_decide"), "smug");
  for (let i = 0; i < ticks; i++) {
    face();
    if (i === SMASH_TICK && !gear(rocco).main) equipFrom(rocco, undefined, new ItemStack("rocco:botella_rota", 1), true);
    if (i === SMASH_TICK + 6) say(rocco, line("bottle_smashed"), "smug");
    yield;
  }
  errand.fighting = false;
}
