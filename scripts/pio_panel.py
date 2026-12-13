"""Derleme öncesi: firmware/panel (HTML + ortak CSS + JS) → tek dosya → gzip → C dizisi (PROGMEM).
Panel LittleFS'e konmaz; tek .bin hem ilk kurulumda hem OTA'da arayüzü de günceller."""
import gzip
import re
from pathlib import Path

try:
    Import("env")  # noqa: F821  (PlatformIO)
    KOK = Path(env["PROJECT_DIR"])  # noqa: F821
    PIO = True
except NameError:
    KOK = Path(__file__).resolve().parent.parent
    PIO = False


def tek_dosya(kok: Path) -> str:
    panel = kok / "firmware" / "panel"
    html = (panel / "index.html").read_text(encoding="utf-8")

    def css(m):
        return "<style>" + (panel / m.group(1)).resolve().read_text(encoding="utf-8") + "</style>"

    def js(m):
        return "<script>" + (panel / m.group(1)).resolve().read_text(encoding="utf-8") + "</script>"

    html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', css, html)
    html = re.sub(r'<script src="([^"]+)"></script>', js, html)
    return html


def uret(kok: Path = KOK) -> int:
    veri = gzip.compress(tek_dosya(kok).encode("utf-8"), 9, mtime=0)
    satirlar = [", ".join(str(b) for b in veri[i:i + 24]) for i in range(0, len(veri), 24)]
    hedef = kok / "firmware" / "src" / "uretilen" / "panel_gz.h"
    hedef.parent.mkdir(parents=True, exist_ok=True)
    hedef.write_text("// ÜRETİLEN DOSYA — web paneli (gzip)\n#pragma once\n#include <Arduino.h>\n"
                     f"const size_t PANEL_GZ_BOYUT = {len(veri)};\n"
                     "const uint8_t PANEL_GZ[] PROGMEM = {\n  " + ",\n  ".join(satirlar) + "\n};\n",
                     encoding="utf-8", newline="\n")
    return len(veri)


if PIO or __name__ == "__main__":
    print(f"Panel gömüldü: {uret()} bayt (gzip)")
