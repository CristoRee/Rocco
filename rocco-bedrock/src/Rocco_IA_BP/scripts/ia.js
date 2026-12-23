// Rocco IA: el paquete opcional para servidores dedicados (BDS). El pedido lo arma entero el paquete principal
// (brain.js: personalidad, lo que pasa en el mundo, la charla) y llega en pedazos (scriptevent rocco:ia_pedido); aca
// solo se le pregunta a la IA y se devuelve lo que contesto (rocco:ia_respuesta). Tambien deja hablarle en el chat.
//
// La clave NUNCA va en el paquete: el servidor la lee de config/<uuid de este paquete>/secrets.json
// y el proveedor y el modelo de variables.json (ver LEEME).
import { world, system } from "@minecraft/server";
import { http, HttpRequest, HttpHeader, HttpRequestMethod } from "@minecraft/server-net";
import { secrets, variables } from "@minecraft/server-admin";

const PROVIDERS = {
  gemini: { url: "https://generativelanguage.googleapis.com/v1beta", model: "gemma-4-26b-a4b-it" },
  groq: { url: "https://api.groq.com/openai/v1", model: "auto" },
  openrouter: { url: "https://openrouter.ai/api/v1", model: "openrouter/free" },
  openai: { url: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  propio: { url: "", model: "auto" },
};
const TIMEOUT_SECONDS = 9;

function setting(name, fallback) {
  try {
    const v = variables.get(name);
    return v === undefined || v === null || v === "" ? fallback : v;
  } catch {
    return fallback;
  }
}

function provider() {
  const id = String(setting("proveedor", "gemini")).toLowerCase();
  const base = PROVIDERS[id] ?? PROVIDERS.propio;
  return { id, url: String(setting("url", base.url)).replace(/\/+$/, ""), model: String(setting("modelo", base.model)) };
}

function key() {
  try {
    return secrets.get("clave");
  } catch {
    return undefined;
  }
}

let lastError = "";
let autoModel = null;

/** El texto de la personalidad con sus marcadores completos ("@clave" es otro de los bloques). */
function systemPrompt(req) {
  return req.blocks[req.sistema].replace(/\{\{(\w+)\}\}/g, (_, name) => {
    const value = String(req.con[name] ?? "");
    return value.startsWith("@") && req.blocks[value.slice(1)] ? req.blocks[value.slice(1)] : value;
  });
}

// ---------------------------------------------------------------- la llamada

async function chooseModel(p, secret) {
  if (p.model !== "auto") return p.model;
  if (autoModel) return autoModel;
  const req = new HttpRequest(p.url + "/models");
  req.method = HttpRequestMethod.Get;
  req.timeout = TIMEOUT_SECONDS;
  if (secret) req.headers = [new HttpHeader("Authorization", secret)];
  try {
    const res = await http.request(req);
    const ids = (JSON.parse(res.body).data || []).map((m) => m.id).filter((id) => !/whisper|tts|embed|guard|vision/i.test(id));
    autoModel = ids.find((id) => /versatile|70b/i.test(id)) || ids.find((id) => /instruct|chat/i.test(id)) || ids[0] || null;
  } catch {
    autoModel = null;
  }
  return autoModel || "llama-3.3-70b-versatile";
}

// El tope de la respuesta. Si se corta (los modelos que razonan lo gastan pensando), se pide una vez mas con el
// tope alto; si igual se corta, se queda con las frases enteras (como en Java).
const MAX_TOKENS = 400;
const MAX_TOKENS_CUT = { gemini: 2048, other: 1600 };

/** "gemini-3.5-flash" -> 305; lo que no es gemini (gemma, por ejemplo) -> -1. */
function geminiVersion(model) {
  const m = /gemini-(\d+)(?:\.(\d+))?/.exec(model);
  return m ? Number(m[1]) * 100 + Number(m[2] ?? 0) : -1;
}

/** Hasta el ultimo punto, signo de exclamacion o de pregunta que cierra una frase. "" si no termino ninguna. */
function wholeSentences(text) {
  let end = -1;
  for (const m of text.matchAll(/[.!?…]+["'”»)]*(?=\s|$)/g)) end = m.index + m[0].length;
  return end < 8 ? "" : text.slice(0, end).trim();
}

async function ask(req) {
  const first = await askOnce(req, 0);
  if (!first.cut) return first.text;
  const p = provider();
  const again = await askOnce(req, p.id === "gemini" ? MAX_TOKENS_CUT.gemini : MAX_TOKENS_CUT.other);
  if (!again.cut) return again.text;
  const whole = wholeSentences(again.text);
  if (!whole) throw new Error("se quedo sin tokens a mitad de la respuesta");
  return whole;
}

async function askOnce(req, tokens) {
  const p = provider();
  const secret = key();
  if (!secret && p.id !== "propio") throw new Error("falta la clave (config/.../secrets.json, \"clave\")");
  const prompt = systemPrompt(req);
  let request;
  if (p.id === "gemini") {
    request = new HttpRequest(p.url + "/models/" + encodeURIComponent(p.model) + ":generateContent");
    request.method = HttpRequestMethod.Post;
    request.headers = [new HttpHeader("Content-Type", "application/json"), new HttpHeader("x-goog-api-key", secret ?? "")];
    const version = geminiVersion(p.model);
    // Los 3.x razonan (poco, para contestar rapido) y eso sale del tope: arrancan con el doble. Los 2.5 no razonan.
    const generationConfig = version >= 300
      ? { maxOutputTokens: tokens || MAX_TOKENS * 2, thinkingConfig: { thinkingLevel: "low" } }
      : { temperature: 0.9, maxOutputTokens: tokens || MAX_TOKENS };
    if (version >= 205 && version < 300) generationConfig.thinkingConfig = { thinkingBudget: 0 };
    request.body = JSON.stringify({
      systemInstruction: { parts: [{ text: prompt }] },
      contents: [...req.charla.map(([who, text]) => ({ role: who === "j" ? "user" : "model", parts: [{ text }] })), { role: "user", parts: [{ text: req.pregunta }] }],
      generationConfig,
    });
  } else {
    // La clave de estos proveedores se guarda completa como "Bearer ..." (el servidor no deja
    // armarla aca: el secreto no se puede leer, solo mandar tal cual).
    const model = await chooseModel(p, secret);
    request = new HttpRequest(p.url + "/chat/completions");
    request.method = HttpRequestMethod.Post;
    const headers = [new HttpHeader("Content-Type", "application/json")];
    if (secret) headers.push(new HttpHeader("Authorization", secret));
    request.headers = headers;
    request.body = JSON.stringify({
      model,
      messages: [{ role: "system", content: prompt }, ...req.charla.map(([who, text]) => ({ role: who === "j" ? "user" : "assistant", content: text })), { role: "user", content: req.pregunta }],
      temperature: 0.9,
      max_tokens: tokens || MAX_TOKENS,
    });
  }
  request.timeout = TIMEOUT_SECONDS;
  const res = await http.request(request);
  if (res.status < 200 || res.status >= 300) throw new Error("HTTP " + res.status + " " + String(res.body).slice(0, 160));
  const data = JSON.parse(res.body);
  // Lo que piensa no es lo que dice: fuera las partes de razonamiento y los <think> cerrados.
  const raw = p.id === "gemini"
    ? (data.candidates?.[0]?.content?.parts ?? []).filter((x) => !x.thought).map((x) => x.text || "").join("")
    : String(data.choices?.[0]?.message?.content ?? "");
  const text = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
  const finish = p.id === "gemini" ? data.candidates?.[0]?.finishReason : data.choices?.[0]?.finish_reason;
  // Cortada por el tope: un razonamiento sin cerrar no sirve; lo demas, por si hay que conformarse.
  if (finish === "MAX_TOKENS" || finish === "length") return { cut: true, text: /<think>/i.test(text) ? "" : text };
  if (!text) throw new Error("respuesta vacia");
  return { cut: false, text };
}

// ---------------------------------------------------------------- los eventos

const parts = new Map(); // pedido -> sus pedazos

system.afterEvents.scriptEventReceive.subscribe((event) => {
  if (event.id !== "rocco:ia_pedido") return;
  let piece;
  try {
    piece = JSON.parse(event.message);
  } catch {
    return;
  }
  const all = parts.get(piece.id) ?? [];
  all[piece.i] = piece.d;
  parts.set(piece.id, all);
  if (all.filter((x) => x !== undefined).length < piece.n) return;
  parts.delete(piece.id);
  answer(piece.id, JSON.parse(all.join("")));
});

function answer(id, req) {
  const send = (message) => system.sendScriptEvent("rocco:ia_respuesta", JSON.stringify({ id, ...message }));
  ask(req)
    .then((text) => {
      lastError = "";
      send({ ok: true, texto: String(text).slice(0, 1200) });
    })
    .catch((e) => {
      lastError = String(e?.message ?? e).slice(0, 200);
      console.warn("[Rocco IA] " + lastError);
      // Sin respuesta: el paquete principal contesta con sus frases propias.
      send({ ok: false, tipo: "Server", error: lastError });
    });
}

// Hablarle en el chat: si escribis cerca de tu Rocco (o empezas con "rocco"), le llega.
world.beforeEvents.chatSend.subscribe((event) => {
  const player = event.sender;
  const message = event.message;
  if (message.startsWith("/")) return;
  system.run(() => {
    system.sendScriptEvent("rocco:ia_chat", JSON.stringify({ jugador: player.id, texto: message.slice(0, 400) }));
  });
});

// Avisa que esta (el paquete principal muestra "IA conectada" mientras le llegue esto).
system.runInterval(() => {
  system.sendScriptEvent("rocco:ia_hola", lastError ? "error:" + lastError.slice(0, 200) : "ok");
}, 20 * 30);
system.run(() => system.sendScriptEvent("rocco:ia_hola", "ok"));
