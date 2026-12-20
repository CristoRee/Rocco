// El azar de la simulacion sale de una semilla: si algo falla, se repite igual con SEMILLA=<numero>.
const seed = Number(process.env.SEMILLA) || (Date.now() % 1e9);
let a = seed >>> 0;
Math.random = () => {
  a = (a + 0x6d2b79f5) >>> 0;
  let t = Math.imul(a ^ (a >>> 15), a | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
process.on("exit", (code) => { if (code) console.log("Semilla: " + seed + " (para repetirlo: SEMILLA=" + seed + ")"); });
