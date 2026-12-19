# El retrato de Rocco con cada cara, para su menu (Java lo dibuja vivo; un formulario de Bedrock solo
# acepta imagenes). Sale del mismo modelo y la misma textura.
import os

from PIL import Image

import model_icon
import rocco_data

BODY = ("torso", "head", "jaw", "lid", "head_leaf", "hair_", "arm_left", "arm_right", "leg_left", "leg_right")
VIEW = (12, 24)  # inclinado un poco hacia abajo y de costado


def _shown(name, face):
    if name in ("eyes_" + face, "mouth_" + face, "face_" + face):
        return True
    return name in BODY or name.startswith(("head_leaf", "hair_"))


def _rotate(p, pivot, rotation):
    q = tuple(p[i] - pivot[i] for i in range(3))
    for axis, i, sign in (("x", 0, -1), ("y", 1, -1), ("z", 2, 1)):
        # En el archivo la x esta espejada: x e y giran al reves (como las lee el juego).
        q = model_icon._rotate(q, axis, sign * rotation[i]) if rotation[i] else q
    return tuple(q[i] + pivot[i] for i in range(3))


def _corners(face, o, s):
    x1, y1, z1 = o
    x2, y2, z2 = (o[i] + s[i] for i in range(3))
    return {
        "north": [(x1, y2, z1), (x1, y1, z1), (x2, y1, z1), (x2, y2, z1)],
        "south": [(x2, y2, z2), (x2, y1, z2), (x1, y1, z2), (x1, y2, z2)],
        "east": [(x1, y2, z2), (x1, y1, z2), (x1, y1, z1), (x1, y2, z1)],
        "west": [(x2, y2, z1), (x2, y1, z1), (x2, y1, z2), (x2, y2, z2)],
        "up": [(x1, y2, z2), (x1, y2, z1), (x2, y2, z1), (x2, y2, z2)],
        "down": [(x1, y1, z1), (x1, y1, z2), (x2, y1, z2), (x2, y1, z1)],
    }[face]


def render(model, texture, face, size=64):
    bones = {b["name"]: b for b in model["bones"]}
    tw, th = model["description"]["texture_width"], model["description"]["texture_height"]
    quads = []
    for bone in model["bones"]:
        if not _shown(bone["name"], face):
            continue
        for cube in bone.get("cubes", []):
            for name, f in cube["uv"].items():
                pts = []
                for p in _corners(name, cube["origin"], cube["size"]):
                    if cube.get("rotation"):
                        p = _rotate(p, cube["pivot"], cube["rotation"])
                    b = bone
                    while b:
                        if b.get("rotation"):
                            p = _rotate(p, b["pivot"], b["rotation"])
                        b = bones.get(b.get("parent"))
                    # De frente: el que mira esta del lado de -z, con la x del archivo hacia la derecha.
                    q = model_icon._rotate((p[0], p[1] - 8, -p[2]), "y", -VIEW[1])
                    pts.append(model_icon._rotate(q, "x", VIEW[0]))
                (u, v), (w, h) = f["uv"], f["uv_size"]
                if name in ("up", "down"):  # vienen dados vuelta
                    u, v, w, h = u + w, v + h, -w, -h
                uv = (u * 16 / tw, v * 16 / th, (u + w) * 16 / tw, (v + h) * 16 / th)
                quads.append((pts, uv, model_icon.SHADE[name] * 0.4 + 0.6))
    return model_icon.raster(quads, texture, size, cull=False)


def write_all(geo, texture_path, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    texture = Image.open(texture_path)
    for face in rocco_data.FACES:
        render(geo["minecraft:geometry"][0], texture, face).save(os.path.join(out_dir, "cara_%s.png" % face))
