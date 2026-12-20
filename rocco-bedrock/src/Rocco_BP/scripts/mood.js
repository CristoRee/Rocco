// Lo que se ve de su animo: la cara de fondo, lo dolido que queda despues de un golpe, su nombre con
// los corazones arriba de la cabeza y la amistad. Todo con las reglas de RoccoEntity de Java.
import { rt, data, setData, state, owner, setFace, displayName } from "./rocco.js";
import { randInt, dist2, safe } from "./util.js";
import { busy } from "./activities.js";

// ---------------------------------------------------------------- nombre y corazones

const HEART = "♥";

/** Los corazones de hoja: uno cada 2 de vida; medio corazon en verde claro. Solo si no esta lleno. */
function hearts(rocco) {
  const h = rocco.getComponent("minecraft:health");
  if (!h || h.currentValue >= h.effectiveMax || h.currentValue <= 0) return "";
  const points = Math.ceil(h.currentValue);
  const total = Math.ceil(h.effectiveMax / 2);
  let out = "";
  let last = "";
  for (let i = 0; i < total; i++) {
    const filled = points - i * 2;
    const color = filled >= 2 ? "§a" : filled === 1 ? "§e" : "§8";
    out += (color === last ? "" : color) + HEART;
    last = color;
  }
  return out + "§r\n";
}

/** El cartel de arriba de la cabeza. Si le cambiaron el nombre con una etiqueta, se queda con ese. */
export function refreshTag(rocco) {
  const r = rt(rocco);
  const current = rocco.nameTag ?? "";
  if (r.tag === undefined) {
    // Primera vez: un nombre puesto con la version anterior se respeta.
    const plain = current.split("\n").pop().replace(/§./g, "").trim();
    if (plain && plain !== "Rocco" && data(rocco, "name", undefined) === undefined) setData(rocco, "name", plain.slice(0, 32));
  } else if (current !== r.tag) {
    const plain = current.split("\n").pop().replace(/§./g, "").trim();
    if (plain) setData(rocco, "name", plain.slice(0, 32));
  }
  const next = state(rocco) === "active" ? hearts(rocco) + displayName(rocco) : "";
  if (next !== current) safe("nombre", () => { rocco.nameTag = next; });
  r.tag = next;
}

// ---------------------------------------------------------------- amistad

const STAGES = [[0, "stranger"], [20, "acquaintance"], [90, "friend"], [300, "best_friend"]];

export function addTrust(rocco, points) {
  setData(rocco, "trust", Math.min(1000, data(rocco, "trust", 0) + points));
}

/** { stage, progress }: la etapa y cuanto falta para la que sigue (0 a 1). */
export function bond(rocco) {
  const trust = data(rocco, "trust", 0);
  let i = 0;
  while (i + 1 < STAGES.length && trust >= STAGES[i + 1][0]) i++;
  if (i === STAGES.length - 1) return { stage: STAGES[i][1], progress: 1 };
  const from = STAGES[i][0];
  return { stage: STAGES[i][1], progress: Math.min(1, (trust - from) / (STAGES[i + 1][0] - from)) };
}

// ---------------------------------------------------------------- la cara

export function hostileNear(rocco, radius = 8) {
  const found = safe("bichos", () => rocco.dimension.getEntities({ location: rocco.location, maxDistance: radius, families: ["monster"] }));
  return !!found && found.some((e) => Math.abs(e.location.y - rocco.location.y) <= 4);
}

/** Despues de un golpe queda triste un rato, despues enojado y al final serio, hasta que se le pasa. */
export function hurtMood(rocco) {
  const r = rt(rocco);
  r.moodSteps = [["sad", randInt(400, 600)], ["angry", randInt(300, 400)], ["serious", 200]];
  r.moodUntil = 0;
}

/** Una vez por segundo. Devuelve sin tocar nada si otra cosa manda en su cara (una orden, la charla...). */
export function tickMood(rocco, t) {
  const r = rt(rocco);
  if (r.hitsUntil && r.hitsUntil <= t) {
    r.hitsUntil = 0;
    r.recentHits = 0;
  }
  if (r.hurtPending && t >= r.hurtPending) {
    r.hurtPending = 0;
    hurtMood(rocco);
  }
  const free = !r.faceUntil && r.pose !== "sleep" && !r.lid;
  if (r.moodSteps?.length && free && t >= (r.moodUntil ?? 0)) {
    const [face, ticks] = r.moodSteps.shift();
    setFace(rocco, face, ticks);
    r.moodUntil = t + ticks;
    return;
  }
  if (!free || busy(rocco) || r.animUntil > t || t < (r.moodUntil ?? 0)) return;
  const face = ambientFace(rocco, r);
  if (face !== r.ambient) {
    r.ambient = face;
    setFace(rocco, face, 0);
  }
}

function ambientFace(rocco, r) {
  const h = rocco.getComponent("minecraft:health");
  if ((h && h.currentValue < h.effectiveMax * 0.35) || hostileNear(rocco)) {
    r.bored = 0;
    return "scared";
  }
  const at = rocco.location;
  const moved = !r.moodAt || dist2(at, r.moodAt) > 0.04;
  r.moodAt = { x: at.x, y: at.y, z: at.z };
  r.bored = moved ? 0 : (r.bored ?? 0) + 1;
  if (r.bored > 120 && (r.bored - 121) % 90 < 20) return "bored";
  if (r.cute > 0) {
    r.cute--;
    return "cheer";
  }
  r.cuteWait = (r.cuteWait ?? randInt(25, 60)) - 1;
  if (r.cuteWait <= 0) {
    r.cuteWait = randInt(25, 60);
    r.cute = randInt(2, 4);
    return "cheer";
  }
  return "happy";
}

/** Cada segundo: cerca tuyo, la amistad crece (un punto por minuto). */
export function tickBond(rocco) {
  const o = owner(rocco);
  if (o && o.dimension.id === rocco.dimension.id && dist2(o.location, rocco.location) < 32 * 32) addTrust(rocco, 1 / 60);
}

