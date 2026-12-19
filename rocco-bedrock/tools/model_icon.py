# Dibuja un modelo 3D de item de Java como icono, con el giro de su display "gui": asi en la barra de
# Bedrock se ve igual que en la de Java (Bedrock solo acepta una imagen como icono).
import math

from PIL import Image

SHADE = {"up": 1.0, "down": 0.5, "north": 0.8, "south": 0.8, "west": 0.62, "east": 0.62}


def _corners(face, a, b):
    """Las cuatro esquinas de la cara en el orden de Java: (u1,v1) (u1,v2) (u2,v2) (u2,v1)."""
    (x1, y1, z1), (x2, y2, z2) = a, b
    return {
        "north": [(x2, y2, z1), (x2, y1, z1), (x1, y1, z1), (x1, y2, z1)],
        "south": [(x1, y2, z2), (x1, y1, z2), (x2, y1, z2), (x2, y2, z2)],
        "west": [(x1, y2, z1), (x1, y1, z1), (x1, y1, z2), (x1, y2, z2)],
        "east": [(x2, y2, z2), (x2, y1, z2), (x2, y1, z1), (x2, y2, z1)],
        "up": [(x1, y2, z1), (x1, y2, z2), (x2, y2, z2), (x2, y2, z1)],
        "down": [(x1, y1, z2), (x1, y1, z1), (x2, y1, z1), (x2, y1, z2)],
    }[face]


def _rotate(p, axis, degrees):
    s, c = math.sin(math.radians(degrees)), math.cos(math.radians(degrees))
    x, y, z = p
    if axis == "x":
        return x, y * c - z * s, y * s + z * c
    if axis == "y":
        return x * c + z * s, y, -x * s + z * c
    return x * c - y * s, x * s + y * c, z


def render(model, texture, size=64, oversample=4):
    gui = model.get("display", {}).get("gui", {})
    rot = gui.get("rotation", [0, 0, 0])

    def project(p, spin):
        if spin:
            o = spin["origin"]
            q = _rotate(tuple(p[i] - o[i] for i in range(3)), spin["axis"], spin["angle"])
            p = tuple(q[i] + o[i] for i in range(3))
        q = tuple(v - 8 for v in p)
        for axis, i in (("z", 2), ("y", 1), ("x", 0)):  # el orden de Java
            q = _rotate(q, axis, rot[i])
        return q

    quads = []
    for el in model["elements"]:
        for name, face in el.get("faces", {}).items():
            u1, v1, u2, v2 = face["uv"]
            pts = [project(p, el.get("rotation")) for p in _corners(name, el["from"], el["to"])]
            quads.append((pts, (u1, v1, u2, v2), SHADE[name]))
    return raster(quads, texture, size, oversample)


def raster(quads, texture, size, oversample=4, cull=True):
    """Dibuja caras (4 esquinas ya giradas, recuadro de textura en 16avos, sombra) centradas en un
    cuadrado con un pixel de aire. La que tiene mas z queda adelante."""
    n = size * oversample
    color = [[None] * n for _ in range(n)]
    depth = [[-1e9] * n for _ in range(n)]
    tex = texture.convert("RGBA")
    px = tex.load()
    # Encuadre: el modelo entero centrado, con un pixel de aire.
    xs = [p[0] for q in quads for p in q[0]]
    ys = [p[1] for q in quads for p in q[0]]
    scale = (n - 2 * oversample) / max(max(xs) - min(xs), max(ys) - min(ys))
    cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2

    for pts, (u1, v1, u2, v2), shade in quads:
        (x0, y0, z0), (xv, yv, zv), _, (xu, yu, zu) = pts
        ax, ay, bx, by = xu - x0, yu - y0, xv - x0, yv - y0
        det = ax * by - ay * bx
        if (cull and det >= -1e-9) or abs(det) < 1e-9:  # de espaldas o de canto
            continue
        sx = [n / 2 + (p[0] - cx) * scale for p in pts]
        sy = [n / 2 - (p[1] - cy) * scale for p in pts]
        for j in range(max(0, int(min(sy))), min(n, int(max(sy)) + 2)):
            wy = cy - (j + 0.5 - n / 2) / scale - y0
            for i in range(max(0, int(min(sx))), min(n, int(max(sx)) + 2)):
                wx = cx + (i + 0.5 - n / 2) / scale - x0
                a = (wx * by - wy * bx) / det
                b = (ax * wy - ay * wx) / det
                if not (0 <= a < 1 and 0 <= b < 1):
                    continue
                z = z0 + a * (zu - z0) + b * (zv - z0)
                if z <= depth[j][i]:
                    continue
                u = (u1 + a * (u2 - u1)) * tex.width / 16
                v = (v1 + b * (v2 - v1)) * tex.height / 16
                r, g, bl, al = px[min(tex.width - 1, int(u)), min(tex.height - 1, int(v))]
                if al < 26:
                    continue
                depth[j][i] = z
                color[j][i] = (int(r * shade), int(g * shade), int(bl * shade))

    out = Image.new("RGBA", (size, size))
    for j in range(size):
        for i in range(size):
            hits = [c for y in range(oversample) for x in range(oversample)
                    if (c := color[j * oversample + y][i * oversample + x])]
            if len(hits) * 2 >= oversample * oversample:
                out.putpixel((i, j), tuple(sum(c[k] for c in hits) // len(hits) for k in range(3)) + (255,))
    return out
