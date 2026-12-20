# El prompt de la IA para Bedrock, armado con los mismos textos y las mismas reglas que
# PersonalityPromptBuilder de Java (rocco/personality/v3, de Bruno: aca solo se leen). Salen los
# dos modos de fabrica (Chill y Sin filtro), cada uno con voz (etiquetas de emocion) y sin voz. Lo que cambia
# en cada pedido (imitaciones y AHORA MISMO) queda marcado y lo completa brain.js.
import json
import os
import re

COMMENT = re.compile(r"^[ \t]*#(?:[ \t].*)?$")
PLACEHOLDER = re.compile(r"\{\{(\w+)\}\}")
ONLY_PREFIX = re.compile(r"^\s*(?:-|\d+\.)?\s*$")
VOICE_TAG = re.compile(r"\s*\[[a-zA-Z ]{2,24}\]")

PROFILES = {
    "chill": dict(origin="chill", treatment="amable", swearing="suaves", sarcasm="suave", ego="engreido",
                  dark_humor="si_lo_piden", dark_side=False, jealousy="tiernos", length="normal", questions="normal",
                  facts="normal", life_advice=True, fourth_wall="muy_rara", fears=True, potato=True),
    "sin_filtro": dict(origin="sin_filtro", treatment="burlon", swearing="normales", sarcasm="afilado", ego="engreido",
                       dark_humor="libre", dark_side=True, jealousy="dramaticos", length="normal", questions="normal",
                       facts="normal", life_advice=True, fourth_wall="muy_rara", fears=True, potato=True),
}
# RoccoExpression.selectable(), en orden.
SELECTABLE = ["happy", "bored", "serious", "scared", "sad", "angry", "smug", "psycho", "dizzy", "mewing", "cheer", "wow"]


def read(folder, name):
    text = open(os.path.join(folder, name), encoding="utf-8").read().replace("\r\n", "\n")
    return "\n".join(line for line in text.split("\n") if not COMMENT.match(line)).strip()


def sections(text):
    out = {}
    name = None
    body = []
    for line in text.split("\n"):
        if line.startswith("### "):
            if name is not None:
                out[name] = "\n".join(body).strip()
            name = line[4:].strip()
            body = []
        elif name is not None:
            body.append(line)
    if name is not None:
        out[name] = "\n".join(body).strip()
    return out


def pairs(text):
    out = {}
    for line in text.split("\n"):
        at = line.find("=")
        if at > 0:
            out[line[:at].strip()] = line[at + 1:].strip()
    return out


def fill(template, values):
    out = []
    for line in template.split("\n"):
        if not PLACEHOLDER.search(line):
            out.append(line)
            continue
        any_empty = False

        def repl(m):
            nonlocal any_empty
            v = values.get(m.group(1), "")
            if not v.strip():
                any_empty = True
            return v

        result = PLACEHOLDER.sub(repl, line)
        if any_empty and ONLY_PREFIX.match(result):
            continue
        out.append(result.rstrip())
    return re.sub(r"\n{3,}", "\n\n", "\n".join(out)).strip()


def examples(text, allows_psycho, voice):
    groups = []
    for line in text.split("\n"):
        if line.startswith("Player:") or not groups:
            groups.append([])
        groups[-1].append(line)
    out = []
    for g in groups:
        joined = "\n".join(g)
        if not allows_psycho and "@psycho" in joined:
            continue
        # Sin voz las etiquetas no sirven, y verlas en los ejemplos haria que las escriba igual.
        out.append(joined if voice else VOICE_TAG.sub("", joined))
    return "\n".join(out).strip()


# Los verbos de RoccoActions.OFFERED_VERBS que tambien existen en Bedrock (sin comercio ni musica).
NOT_HERE = {"comprar", "vender", "poner_musica", "parar_musica", "pausar_musica", "seguir_musica", "volumen"}


def offered_verbs(java_resources):
    source = os.path.join(java_resources, "..", "java", "com", "cristoree", "rocco", "ai", "RoccoActions.java")
    code = open(source, encoding="utf-8").read()
    listed = re.search(r"OFFERED_VERBS = List\.of\((.*?)\);", code, re.S).group(1)
    return [v for v in re.findall(r'"(\w+)"', listed) if v not in NOT_HERE]


def action_block(java_resources, actions):
    docs = pairs(actions["verbs"])
    out = [actions["header"]]
    for verb in offered_verbs(java_resources):
        doc = docs[verb]
        bar = doc.find(" | ")
        out.append("- %s -> %s" % ((verb, doc) if bar < 0 else (doc[:bar].strip(), doc[bar + 3:].strip())))
    out.append(actions["rules"])
    return "\n".join(out)


def build(java_resources):
    folder = os.path.join(java_resources, "rocco", "personality", "v3")
    core = read(folder, "core.txt")
    traits = sections(read(folder, "traits.txt"))
    faces_meaning = pairs(read(folder, "faces.txt"))
    ex = {"chill": read(folder, "examples_chill.txt"), "sin_filtro": read(folder, "examples_sin_filtro.txt")}
    actions = sections(read(folder, "actions.txt"))
    spontaneous = sections(read(folder, "spontaneous.txt"))
    block = action_block(java_resources, actions)
    prompts = {}
    for mode, p in PROFILES.items():
        shown = []
        for f in SELECTABLE:
            if f == "psycho" and not p["dark_side"]:
                continue
            meaning = faces_meaning.get(f)
            shown.append("@" + f + (" (" + meaning + ")" if meaning else ""))
        for voice in (True, False):
            v = {
                "origin": traits.get("origin." + p["origin"], ""),
                "treatment": traits.get("treatment." + p["treatment"], ""),
                "swearing": traits.get("swearing." + p["swearing"], ""),
                "sarcasm": traits.get("sarcasm." + p["sarcasm"], ""),
                "ego": traits.get("ego." + p["ego"], ""),
                "dark_humor": traits.get("dark_humor." + p["dark_humor"], ""),
                "dark_side": traits.get("dark_side.raro", "") if p["dark_side"] else "",
                "jealousy": traits.get("jealousy." + p["jealousy"], ""),
                "length": traits.get("length." + p["length"], ""),
                "questions": traits.get("questions." + p["questions"], ""),
                "facts": traits.get("facts." + p["facts"], ""),
                "life_advice": traits.get("life_advice.on", "") if p["life_advice"] else "",
                "fourth_wall": traits.get("fourth_wall." + p["fourth_wall"], ""),
                "potato": traits.get("potato.on", "") if p["potato"] else "",
                "fears": traits.get("fears.on", "") if p["fears"] else "",
                # El dialecto de fabrica de Java (LATINO).
                "dialect": traits.get("dialect.latino", ""),
                "nickname": "",
                "impressions": "{{impressions}}",
                "examples": examples(ex["chill" if p["treatment"] == "amable" else "sin_filtro"], p["dark_side"], voice),
                "actions": block,
                "faces": ", ".join(shown),
                "voice_tags": traits.get("voice_tags.on" if voice else "voice_tags.off", ""),
                "right_now": "{{right_now}}",
            }
            prompts[mode + ("_voz" if voice else "_mudo")] = fill(core, v)
    first = traits["impressions.muy_raras"]
    return {
        "PROMPTS": prompts,
        "IMPRESSIONS": {"compact": first + "\n" + traits["impressions.compact"], "full": first + "\n" + read(folder, "impressions.txt")},
        "ABOUT_SELF": actions["about_self"],
        "SPONT_NOTE": spontaneous["note"],
        "SPONT_IDEAS": pairs(spontaneous["ideas"]),
    }


def write(java_resources, out_file):
    out = build(java_resources)
    os.makedirs(os.path.dirname(out_file), exist_ok=True)
    with open(out_file, "w", encoding="utf-8", newline="\n") as f:
        f.write("// Generado por tools/prompt_gen.py desde rocco/personality/v3: no editar a mano.\n")
        for name, value in out.items():
            f.write("export const %s = %s;\n" % (name, json.dumps(value, ensure_ascii=False, indent=1)))
    return {k: len(v) for k, v in out["PROMPTS"].items()}
