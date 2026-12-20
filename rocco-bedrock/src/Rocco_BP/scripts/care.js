// Cuando esta lastimado come, toma una pocion o una manzana dorada por su cuenta, segun lo que le permitiste en
// su pantalla de equipo (RoccoLife.tickConsumables de Java). Lo que le pidas por chat lo hace igual.
import { data, owner, rt, setData } from "./rocco.js";
import { now, safe } from "./util.js";
import { carried } from "./bag.js";
import { occupied } from "./activities.js";
import { startErrand } from "./errand.js";
import { fighting } from "./fight.js";
import { potionOf } from "./consume.js";
import { eatOwn, ownFood, sip } from "./chores_fight.js";

export const FOOD = 1;
export const POTIONS = 2;
export const GOLDEN = 4;

const FOOD_EVERY = 200;
const POTION_EVERY = 100;
const GOLDEN_EVERY = 600;

export const usesOf = (rocco) => data(rocco, "uses", FOOD);
export const toggleUse = (rocco, use) => setData(rocco, "uses", usesOf(rocco) ^ use);

const burning = (rocco) => !!safe("fuego", () => rocco.getComponent("minecraft:onfire"));
const has = (rocco, effect) => !!safe("efecto", () => rocco.getEffect(effect));

/** Una vez por segundo. En una pelea no se pone a comer: solo la pocion de curacion o de fuego, o la manzana. */
export function tickCare(rocco) {
  const r = rt(rocco);
  const health = rocco.getComponent("minecraft:health");
  if (!health || occupied(rocco) || r.trip) return;
  const ratio = health.currentValue / health.effectiveMax;
  const fire = burning(rocco);
  if (ratio >= 0.6 && !fire) return;
  const t = now();
  const uses = usesOf(rocco);
  const inFight = fighting(rocco) || t - (r.lastHurtAt ?? -100) < 100;

  if (uses & POTIONS && t >= (r.nextPotion ?? 0)) {
    const potions = carried(rocco).map((c) => ({ ...c, potion: potionOf(c.stack) })).filter((c) => c.potion);
    const kind = (name) => potions.find((c) => c.potion.kind === name);
    const pick = (fire && !has(rocco, "fire_resistance") && kind("fire"))
      || (ratio < 0.4 && kind("heal"))
      || (!inFight && ratio < 0.5 && !has(rocco, "regeneration") && kind("regen"));
    if (pick) {
      r.nextPotion = t + POTION_EVERY;
      startErrand(rocco, owner(rocco), "eat", "eat", (errand) => sip(rocco, errand, pick));
      return;
    }
  }
  if (uses & GOLDEN && inFight && ratio < 0.35 && t >= (r.nextGolden ?? 0)) {
    const apple = ["minecraft:golden_apple", ...(ratio < 0.2 ? ["minecraft:enchanted_golden_apple"] : [])]
      .find((id) => carried(rocco).some((c) => c.stack.typeId === id));
    if (apple) {
      r.nextGolden = t + GOLDEN_EVERY;
      startErrand(rocco, owner(rocco), "eat", "eat", (errand) => eatOwn(rocco, errand, apple));
      return;
    }
  }
  if (uses & FOOD && !inFight && t >= (r.nextFood ?? 0) && data(rocco, "saturation", 0) < 4) {
    const food = ownFood(rocco);
    if (!food) return;
    r.nextFood = t + FOOD_EVERY;
    startErrand(rocco, owner(rocco), "eat", "eat", (errand) => eatOwn(rocco, errand, food));
  }
}
