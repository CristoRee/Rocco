# Arma la app de voz e IA (app/src, C#) con el compilador que trae Windows: un solo .exe chico, sin instalar nada.
#   python rocco-bedrock/tools/app_build.py [--consola]
import glob
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
BEDROCK = os.path.dirname(HERE)
APP = os.path.join(BEDROCK, "app")
OUT = os.path.join(BEDROCK, "build")
CSC = r"C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
NAME = "Rocco Voz e IA.exe"
REFERENCES = ["System.dll", "System.Core.dll", "System.Drawing.dll", "System.Windows.Forms.dll", "System.Net.Http.dll", "System.Security.dll", "System.Web.Extensions.dll"]


def used_texts():
    """Los textos que la app pasa por Tr.T("..."), para que no falte ninguna traduccion."""
    found = set()
    for path in glob.glob(os.path.join(APP, "src", "*.cs")):
        for m in re.finditer(r'Tr\.T\("((?:[^"\\]|\\.)*)"', open(path, encoding="utf-8-sig").read()):
            found.add(json.loads('"' + m.group(1) + '"'))
    return found


def build():
    missing = []
    for lang in ("en", "pt"):
        table = json.load(open(os.path.join(APP, "textos", lang + ".json"), encoding="utf-8"))
        missing += ["%s: %s" % (lang, t) for t in sorted(used_texts() - set(table))]
    if missing:
        raise SystemExit("faltan traducciones en app/textos:\n  " + "\n  ".join(missing))
    os.makedirs(OUT, exist_ok=True)
    exe = os.path.join(OUT, NAME)
    command = [CSC, "/nologo", "/target:winexe", "/optimize+", "/platform:anycpu", "/codepage:65001", "/out:" + exe, "/win32icon:" + os.path.join(APP, "rocco.ico"),
               "/win32manifest:" + os.path.join(APP, "app.manifest"), "/resource:%s,rocco.png" % os.path.join(APP, "rocco.png")]
    command += ["/resource:%s,textos.%s.json" % (os.path.join(APP, "textos", lang + ".json"), lang) for lang in ("en", "pt")]
    command += ["/reference:" + r for r in REFERENCES]
    command += sorted(glob.glob(os.path.join(APP, "src", "*.cs")))
    done = subprocess.run(command, capture_output=True, text=True, encoding="cp1252", errors="replace")
    print(done.stdout.strip())
    if done.returncode:
        raise SystemExit("la app no compila")
    return exe


def package():
    """El .exe y un .zip con el y las instrucciones, para publicarlo al lado del .mcaddon."""
    import zipfile
    try:
        exe = build()
    except PermissionError:
        print("la app esta abierta: no se rearmo")
        return None
    path = os.path.join(OUT, "Rocco-Voz-e-IA-1.0.0.zip")
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.write(exe, NAME)
        zf.write(os.path.join(APP, "LEEME.txt"), "LEEME.txt")
    print("app:", path)
    return path


if __name__ == "__main__":
    if "--faltan" in sys.argv:
        print("\n".join(sorted(used_texts())))
    else:
        print("app:", build())
