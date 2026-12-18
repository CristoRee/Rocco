# Limpieza de los modelos para Bedrock.
#
# Bedrock dibuja las caras finitas (las placas de los ojos y la boca miden 0,06) con la textura
# achicada (mipmaps): una cara de 4 pixeles transparentes que esta al lado de pixeles verdes o
# marrones en el atlas termina pintando una linea de ese color. En Java no pasa.
#  - Las caras que son transparentes en todas las texturas con las que se dibuja el modelo no
#    aportan nada: se sacan.
#  - A las demas se les achica el recuadro de la textura un poquito (INSET pixeles por lado) para
#    que el redondeo no agarre el pixel vecino en los bordes.
from PIL import Image

INSET = 0.02
FACES = ("north", "east", "south", "west", "up", "down")


def _rect(uv, size):
    x1, y1 = uv
    x2, y2 = x1 + size[0], y1 + size[1]
    return min(x1, x2), min(y1, y2), max(x1, x2), max(y1, y2)


def _transparent(image, rect, scale):
    sx, sy = scale
    x1, y1, x2, y2 = rect
    left, top = int(x1 * sx), int(y1 * sy)
    right = max(left + 1, int(-(-x2 * sx // 1)))
    bottom = max(top + 1, int(-(-y2 * sy // 1)))
    left, top = max(0, left), max(0, top)
    right, bottom = min(image.width, right), min(image.height, bottom)
    if right <= left or bottom <= top:
        return True
    alpha = image.crop((left, top, right, bottom)).getchannel("A")
    return alpha.getextrema()[1] == 0


def _inset(face):
    uv, size = face["uv"], face["uv_size"]
    out = dict(face)
    new_uv, new_size = list(uv), list(size)
    for i in range(2):
        if abs(size[i]) > 4 * INSET:
            sign = 1 if size[i] > 0 else -1
            new_uv[i] = round(uv[i] + sign * INSET, 4)
            new_size[i] = round(size[i] - sign * 2 * INSET, 4)
    out["uv"], out["uv_size"] = new_uv, new_size
    return out


def clean(geo, texture_paths):
    """Devuelve (caras sacadas, caras ajustadas). Modifica geo en el lugar."""
    images = [Image.open(p).convert("RGBA") for p in texture_paths]
    removed = adjusted = 0
    for model in geo["minecraft:geometry"]:
        desc = model["description"]
        tw, th = desc["texture_width"], desc["texture_height"]
        for bone in model.get("bones", []):
            keep = []
            for cube in bone.get("cubes", []):
                uv = cube.get("uv")
                keep.append(cube)
                if not isinstance(uv, dict):
                    continue
                for name in FACES:
                    face = uv.get(name)
                    if face is None or "uv" not in face:
                        continue
                    rect = _rect(face["uv"], face["uv_size"])
                    if all(_transparent(im, rect, (im.width / tw, im.height / th)) for im in images):
                        del uv[name]
                        removed += 1
                    else:
                        uv[name] = _inset(face)
                        adjusted += 1
                if not uv:
                    keep.pop()  # un cubo sin ninguna cara visible no hace falta
            if "cubes" in bone:
                bone["cubes"] = keep
    return removed, adjusted
