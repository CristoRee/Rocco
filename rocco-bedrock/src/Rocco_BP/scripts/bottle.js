// La Roco Cola vacia (EmptyColaItem y ThrownColaBottle de Java): clic derecho la tira y se rompe donde pega;
// agachado contra un bloque la rompes en la mano y te queda la botella rota.
import { GameMode, ItemStack } from "@minecraft/server";
import { isRocco } from "./rocco.js";
import { safe } from "./util.js";
import { consumeHeld, giveToPlayer, heldItem } from "./items.js";
import { shatter } from "./fight.js";

const EMPTY = "rocco:roco_cola_empty";
const REACH = 5;

export function useBottle(player) {
  if (heldItem(player)?.typeId !== EMPTY) return;
  // Tocando a Rocco no se tira: eso abre su cofre.
  const looked = safe("mira", () => player.getEntitiesFromViewDirection({ maxDistance: REACH }))?.[0];
  if (looked && isRocco(looked.entity)) return;
  const creative = player.getGameMode() === GameMode.Creative;
  const hit = player.isSneaking ? safe("mira", () => player.getBlockFromViewDirection({ maxDistance: REACH })) : undefined;
  if (hit) {
    if (!creative) consumeHeld(player);
    giveToPlayer(player, new ItemStack("rocco:botella_rota", 1));
    const { block, faceLocation } = hit;
    shatter(player.dimension, { x: block.x + faceLocation.x, y: block.y + faceLocation.y, z: block.z + faceLocation.z }, 0.9);
    return;
  }
  const head = player.getHeadLocation();
  const v = player.getViewDirection();
  const bottle = player.dimension.spawnEntity("rocco:botella_lanzada", { x: head.x + v.x * 0.4, y: head.y - 0.1 + v.y * 0.4, z: head.z + v.z * 0.4 });
  const flight = bottle.getComponent("minecraft:projectile");
  flight.owner = player;
  flight.shoot({ x: v.x * 1.3, y: v.y * 1.3, z: v.z * 1.3 }, { uncertainty: 1 });
  safe("botella", () => player.dimension.playSound("random.bow", player.location, { volume: 0.5, pitch: 0.4 / (Math.random() * 0.4 + 0.8) }));
  if (!creative) consumeHeld(player);
}

export function bottleLanded(event) {
  const { projectile, location, dimension, source } = event;
  const victim = safe("botella", () => event.getEntityHit?.()?.entity);
  if (victim?.isValid) safe("botella", () => victim.applyDamage(1, source?.isValid ? { cause: "projectile", damagingEntity: source } : { cause: "projectile" }));
  shatter(dimension, location, 1.1 + Math.random() * 0.2);
  projectile.remove();
}
