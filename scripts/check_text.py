#!/usr/bin/env python3
"""Ekran yazıları denetimi: Türkçe karakterler fontta var mı, yazı ekrana sığıyor mu.
Fontlar sabit genişliklidir (U8g2 *_te: U+0020–U+02BD arası tüm harfler, Türkçe dahil)."""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ortak import KOK, FabrikaHatasi, donanim_oku, kart_profili, etkin_ozellikler, surum_oku, yaml_oku

FONT_ARALIGI = (0x20, 0x2BD)


def ekran_fontu(ekran: dict):
    """(u8g2 font adı, harf genişliği, satır yüksekliği) — ekran genişliğine göre."""
    return ("u8g2_font_6x13_te", 6, 13) if int(ekran.get("genislik", 128)) <= 160 else ("u8g2_font_10x20_te", 10, 20)


def metinler(d: dict, surum: str) -> dict:
    ham = yaml_oku(KOK / "firmware" / "metinler.yaml")
    ad = d["proje"].get("ekran_adi") or d["proje"]["ad"]
    return {k: str(v).format(ad=ad, surum=surum) for k, v in ham.items()}


def denetle(d: dict, surum: str = "0.1.0"):
    ekran = etkin_ozellikler(d, kart_profili(d["kart"]["model"]))["ekran"]
    if not ekran:
        return []
    _font, gw, _h = ekran_fontu(ekran)
    sigar = int(ekran.get("genislik", 128)) // gw
    hatalar = []
    for k, yazi in metinler(d, surum).items():
        kotu = [c for c in yazi if not FONT_ARALIGI[0] <= ord(c) <= FONT_ARALIGI[1]]
        if kotu:
            hatalar.append(f"{k}: fontta olmayan karakter {''.join(sorted(set(kotu)))!r} → {yazi!r}")
        if len(yazi) > sigar:
            hatalar.append(f"{k}: ekrana sığmıyor ({len(yazi)} harf, en çok {sigar}) → {yazi!r}. "
                           f"Kısalt ya da proje.ekran_adi ver.")
    return hatalar


def main(argv=None):
    argv = argv if argv is not None else sys.argv[1:]
    try:
        d = donanim_oku(argv[0] if argv else None)
        hatalar = denetle(d, surum_oku()[1])
    except FabrikaHatasi as e:
        hatalar = [str(e)]
    for h in hatalar:
        print(f"HATA: {h}")
    print(f"Ekran yazısı denetimi: {len(hatalar)} hata.")
    return 1 if hatalar else 0


if __name__ == "__main__":
    sys.exit(main())
