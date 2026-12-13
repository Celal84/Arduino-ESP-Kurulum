#!/usr/bin/env python3
"""Derleme sonrası boyut denetimi: flash sınırı ve statik RAM (profildeki max_ram_pct).
Kullanım: pio run | tee build.log ; python scripts/check_size.py build.log [donanim.yaml]"""
from __future__ import annotations

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ortak import donanim_oku, kart_profili

DESEN = r"{}:\s+\[[= ]*\]\s+([\d.]+)%\s+\(used (\d+) bytes from (\d+) bytes\)"


def denetle(log: str, profil: dict):
    hatalar, ozet = [], {}
    for ad in ("RAM", "Flash"):
        m = re.search(DESEN.format(ad), log)
        if not m:
            hatalar.append(f"Derleme çıktısında {ad} satırı bulunamadı.")
            continue
        ozet[ad] = (float(m.group(1)), int(m.group(2)), int(m.group(3)))
    if "RAM" in ozet and ozet["RAM"][0] > profil["max_ram_pct"]:
        hatalar.append(f"Statik RAM %{ozet['RAM'][0]:.1f}; bu kartta sınır %{profil['max_ram_pct']} "
                       f"({ozet['RAM'][1]} / {ozet['RAM'][2]} bayt). Yazıları F() ile flash'a taşı ya da modül azalt.")
    if "Flash" in ozet and ozet["Flash"][1] > ozet["Flash"][2]:
        hatalar.append(f"Yazılım flash'a sığmıyor ({ozet['Flash'][1]} / {ozet['Flash'][2]} bayt).")
    return hatalar, ozet


def main(argv=None):
    argv = argv if argv is not None else sys.argv[1:]
    log = Path(argv[0]).read_text(encoding="utf-8", errors="replace")
    profil = kart_profili(donanim_oku(argv[1] if len(argv) > 1 else None)["kart"]["model"])
    hatalar, ozet = denetle(log, profil)
    for ad, (pct, k, t) in ozet.items():
        print(f"{ad}: %{pct:.1f} ({k} / {t} bayt)")
    for h in hatalar:
        print(f"HATA: {h}")
    return 1 if hatalar else 0


if __name__ == "__main__":
    sys.exit(main())
