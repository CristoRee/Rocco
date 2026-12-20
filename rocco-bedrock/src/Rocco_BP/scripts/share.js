// La ronda de mate, igual que MateShare de Java: ceba y te lo ofrece con el brazo estirado; lo agarras
// con clic derecho, lo tomas (tres sorbos), se lo devolves con clic derecho, se toma uno el y te ofrece
// otro. Si nadie lo agarra, se lo toma el y guarda sus cosas.
import { rt, play, say, setFace, sound, cutAnim } from "./rocco.js";
import { line } from "./offline.js";
import { now, dist2, safe, playerById } from "./util.js";
import { inventoryOf, lentMate, takeLentMate, heldItem, setHeldItem, isLentMate, isMate, hasLentMate } from "./items.js";
import { busy, clearTask, comeNear, wave } from "./activities.js";
import { hostileNear } from "./mood.js";

// paso: [animacion, ticks, en bucle]
const STEPS = {
  start: ["mate_share_start", 125, false],
  offer: ["mate_offer", 40, true],
  give: ["mate_give", 16, false],
  wait: ["mate_wait", 80, true],
  take: ["mate_take", 20, false],
  refill: ["mate_refill", 95, false],
  sip_slow: ["mate_sip_slow", 302, false],
  extend: ["mate_extend", 16, false],
  retract: ["mate_retract", 12, false],
  sip: ["mate_sip", 206, false],
  put_away: ["mate_put_away", 82, false],
};
const SOUNDS = {
  start: { 64: ["rocco.mate_pour", 0.9] },
  refill: { 38: ["rocco.mate_pour", 0.9] },
  sip_slow: {
    16: ["rocco.mate_sip", 0.85], 114: ["rocco.mate_sip", 0.85], 212: ["rocco.mate_sip", 0.85], 235: ["rocco.mate_slurp", 0.9],
    64: ["rocco.mate_sigh", 0.8], 162: ["rocco.mate_sigh", 0.8], 260: ["rocco.mate_sigh", 0.8],
  },
  sip: {
    9: ["rocco.mate_sip", 0.85], 83: ["rocco.mate_sip", 0.85], 157: ["rocco.mate_sip", 0.85], 174: ["rocco.mate_slurp", 0.9],
    46: ["rocco.mate_sigh", 0.8], 120: ["rocco.mate_sigh", 0.8], 194: ["rocco.mate_sigh", 0.8],
  },
  put_away: { 12: ["rocco.mate_sigh", 0.8] },
};
const FOLLOWS = { start: "offer", extend: "offer", give: "wait", take: "refill", refill: "sip_slow", sip_slow: "refill" };
const OFFER_TICKS = 200;
const MISSING_TICKS = 40;
const MAX_DISTANCE = 12;

function shareOf(rocco) {
  const r = rt(rocco);
  return r.task === "share" ? r.taskData : null;
}

function go(rocco, d, step) {
  const [anim, ticks, loops] = STEPS[step];
  d.step = step;
  d.at = now();
  d.faced = undefined;
  if (step === "offer") d.offered = 0;
  if (step === "wait") {
    d.missing = 0;
    d.askedBack = false;
  }
  play(rocco, anim);
  // Los bucles siguen hasta el paso siguiente; los demas se quedan en su ultimo cuadro.
  rt(rocco).animUntil = now() + (loops ? 1e9 : ticks + 5);
}

/** "Pasame un mate": empieza a cebar; si ya esta en eso, te ofrece el proximo. */
export function shareMate(rocco, player) {
  const r = rt(rocco);
  const d = shareOf(rocco);
  if (d) {
    if (["start", "offer", "give", "wait", "take", "extend"].includes(d.step)) return true;
    d.askedAgain = true;
    return true;
  }
  if (busy(rocco)) {
    say(rocco, line("cook_already"), "bored");
    return false;
  }
  if (hostileNear(rocco)) {
    say(rocco, line("cook_danger"), "scared");
    return false;
  }
  comeNear(rocco, player);
  r.task = "share";
  r.taskUntil = Number.MAX_SAFE_INTEGER;
  r.taskData = { player: player.id, next: [], askedAgain: false };
  safe("mate", () => rocco.setProperty("rocco:mate", true));
  safe("quieto", () => rocco.triggerEvent("rocco:busy"));
  setFace(rocco, "happy", 0);
  go(rocco, r.taskData, "start");
  return true;
}

/** Clic derecho en plena ronda. true si lo atendio (no se abre nada mas). */
export function touchShare(rocco, player) {
  const d = shareOf(rocco);
  if (!d || d.player !== player.id) return false;
  if (d.step === "offer") {
    const inv = inventoryOf(player);
    if (heldItem(player) && inv && inv.emptySlotsCount === 0) say(rocco, line("mate_share_no_room"), "smug");
    else go(rocco, d, "give");
  } else if (d.step === "wait" && isMate(heldItem(player))) {
    // El suyo, o uno tuyo si el prestado se perdio.
    if (!isLentMate(heldItem(player)) && !hasLentMate(player)) setHeldItem(player, undefined);
    go(rocco, d, "take");
  }
  return true;
}

/** Tenes un mate suyo y la ronda ya se corto (un bicho, te fuiste, se cerro el mundo): igual te lo recibe. */
export function takeBackMate(rocco, player) {
  if (shareOf(rocco) || !isLentMate(heldItem(player))) return false;
  takeLentMate(inventoryOf(player));
  sound(rocco, "rocco.gift_seed", 0.4);
  say(rocco, line("mate_share_thanks"), "happy");
  if (!busy(rocco)) wave(rocco);
  return true;
}

/** Esta esperando que ese jugador le devuelva el mate (o se lo esta pasando). */
export function sharingWith(rocco, player) {
  const d = shareOf(rocco);
  return !!d && d.player === player.id;
}

/** El jugador tomo un sorbo del mate de Rocco (quedan 3 por mate). */
export function sippedMate(rocco, player, sips) {
  const d = shareOf(rocco);
  if (!d || d.player !== player.id || d.step !== "wait" || sips < 3 || d.askedBack) return;
  d.askedBack = true;
  say(rocco, line("mate_share_empty"), "happy");
}

/** danger: un golpe o un bicho cerca corta sin animacion. Si no, guarda sus cosas tranquilo. */
export function stopShare(rocco, danger) {
  const d = shareOf(rocco);
  if (!d) return false;
  const player = playerById(d.player);
  const playerHadIt = d.step === "wait" || d.step === "give";
  if (player) takeLentMate(inventoryOf(player));
  d.askedAgain = false;
  d.next = [];
  if (danger) finish(rocco);
  else if (d.step !== "put_away") {
    if (playerHadIt) {
      d.next.push("put_away");
      go(rocco, d, "take");
    } else go(rocco, d, "put_away");
  }
  return true;
}

function finish(rocco) {
  clearTask(rocco);
  cutAnim(rocco);
  safe("mate", () => rocco.setProperty("rocco:mate", false));
  safe("libre", () => rocco.triggerEvent("rocco:free"));
  setFace(rocco, "happy", 0);
}

export function tickShare(rocco) {
  const d = shareOf(rocco);
  if (!d) return;
  const t = now() - d.at;
  const player = playerById(d.player);
  if (t % 10 === 0 && hostileNear(rocco)) {
    stopShare(rocco, true);
    return;
  }
  const leaving = d.step === "put_away" || (d.step === "take" && d.next.includes("put_away"));
  const gone = !player || player.dimension.id !== rocco.dimension.id || dist2(player.location, rocco.location) > MAX_DISTANCE * MAX_DISTANCE;
  if (gone && !leaving) {
    stopShare(rocco, false);
    return;
  }
  if (player && !gone && t % 4 === 0) faceTo(rocco, player.location);
  const s = SOUNDS[d.step]?.[t];
  if (s) sound(rocco, s[0], s[1]);
  faces(rocco, d, t);

  if (d.step === "start" && t === 100) say(rocco, line("mate_share_offer"), "happy");
  if (d.step === "give" && t === 2 && player) giveMate(rocco, d, player);
  if (d.step === "take" && t === 7 && player && takeLentMate(inventoryOf(player)) && !d.next.includes("put_away")) {
    say(rocco, line("mate_share_thanks"), "happy");
  }

  const [, ticks, loops] = STEPS[d.step];
  if (!loops) {
    if (t >= ticks) advance(rocco, d);
    return;
  }
  if (d.step === "offer" && ++d.offered >= OFFER_TICKS) {
    say(rocco, line("mate_share_alone"), "smug");
    d.next = ["sip", "refill", "sip", "put_away"];
    go(rocco, d, "retract");
  } else if (d.step === "wait" && player && t % 5 === 0) {
    d.missing = hasLentMate(player) ? 0 : d.missing + 5;
    if (d.missing >= MISSING_TICKS) stopShare(rocco, false);
  }
}

function advance(rocco, d) {
  const done = d.step;
  if (done === "put_away") {
    const again = d.askedAgain ? playerById(d.player) : undefined;
    finish(rocco);
    if (again) shareMate(rocco, again);
    return;
  }
  if (d.askedAgain && ["retract", "sip", "sip_slow", "refill"].includes(done)) {
    d.askedAgain = false;
    d.next = done === "sip" || done === "sip_slow" ? ["refill", "extend", "offer"] : ["extend", "offer"];
    say(rocco, line("mate_share_offer"), "happy");
  }
  let following = d.next.shift();
  if (!following) {
    following = FOLLOWS[done] ?? "put_away";
    // Te lo saco: se toma uno el y te ofrece otro.
    if (done === "take") d.next = ["sip_slow", "refill", "extend", "offer"];
  }
  go(rocco, d, following);
}

function giveMate(rocco, d, player) {
  const mate = lentMate();
  if (!heldItem(player)) {
    setHeldItem(player, mate);
    return;
  }
  const left = safe("dar mate", () => inventoryOf(player)?.addItem(mate));
  if (left) d.next = ["take", "put_away"];
}

function faces(rocco, d, t) {
  let bliss = false;
  if (d.step === "wait") bliss = t % 80 < 36;
  else if (d.step === "sip_slow") bliss = (t >= 12 && t < 88) || (t >= 110 && t < 186) || (t >= 208 && t < 284);
  else if (d.step === "sip") bliss = true;
  else if (d.step === "put_away") bliss = t < 40;
  if (d.faced === bliss) return;
  d.faced = bliss;
  setFace(rocco, bliss ? "bliss" : "happy", 0);
}

/** Gira de a poco hacia un punto (parado, cebando o trabajando). */
export function faceTo(rocco, at) {
  const l = rocco.location;
  const dx = at.x - l.x;
  const dz = at.z - l.z;
  if (dx * dx + dz * dz < 0.01) return;
  safe("girar", () => rocco.setRotation({ x: 0, y: (Math.atan2(-dx, dz) * 180) / Math.PI }));
}

