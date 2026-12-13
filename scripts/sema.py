#!/usr/bin/env python3
"""Şema motoru: donanim.yaml → sabit ızgaralı SVG.
Kartın fiziksel çizimi DEĞİL, mantıksal bağlantı şeması: solda kart kutusu (yalnızca kullanılan pinler,
kartın üstünde yazan adlarıyla), sağda modüller, arada renkli kablolar. Seviye dönüştürücü / gerilim bölücü
varsa ortada ayrı kutu olarak görünür. Aynı SVG videoda 1080p PNG, PDF'te vektör olarak kullanılır."""
from __future__ import annotations

import sys
from html import escape
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ortak import RENKLER, RENK_ADI, donanim_oku, kart_profili, modul_pinleri

UYARI = "Kabloyu kartın üstünde yazan pin adına göre takın."
FONT = "DejaVu Sans, Noto Sans, sans-serif"
SATIR, W = 46, 1280
KART_X, KART_W, MOD_X, MOD_W, DON_X, DON_W = 50, 250, 860, 370, 500, 190


def kablolar(d: dict, profil: dict):
    """Tüm kablolar sırayla: [{modul, modul_adi, modul_pini, kart_pini, renk, renk_adi, sinyal, donusturucu, sira}]"""
    sonuc = []
    for m in d["moduller"]:
        for tanim, pin, _yon in modul_pinleri(profil, m):
            renk = str(tanim.get("renk", "gri"))
            sonuc.append({"modul": m["id"], "modul_adi": m.get("ad", m["id"]), "sinyal": str(tanim.get("sinyal", "dijital")),
                          "modul_pini": str(tanim.get("modul_pini") or tanim.get("sinyal", "")).strip() or "pin",
                          "kart_pini": pin.etiket, "renk": RENKLER.get(renk, "#8e8e93"), "renk_adi": RENK_ADI.get(renk, renk),
                          "donusturucu": tanim.get("donusturucu"), "sira": len(sonuc)})
    return sonuc


def sema_svg(d: dict, profil: dict, vurgu: int | None = None, baslik: bool = True) -> str:
    """vurgu: yalnızca bu sıradaki kablo canlı, diğerleri soluk (videoda kablo kablo anlatım)."""
    kb = kablolar(d, profil)
    kart_pinleri = []
    for k in kb:
        if k["kart_pini"] not in kart_pinleri:
            kart_pinleri.append(k["kart_pini"])
    ust = 110 if baslik else 30
    # Modül kutuları: her modül pin sayısı kadar satır + başlık satırı, aralarında yarım satır boşluk
    y, modul_y, pin_y = ust, {}, {}
    for m in d["moduller"]:
        n = sum(1 for k in kb if k["modul"] == m["id"])
        modul_y[m["id"]] = (y, n)
        for i, k in enumerate([k for k in kb if k["modul"] == m["id"]]):
            pin_y[k["sira"]] = y + SATIR * (i + 1) + SATIR // 2
        y += SATIR * (n + 1) + SATIR // 2
    kart_h = SATIR * (len(kart_pinleri) + 1)
    yukseklik = max(y, ust + kart_h + SATIR // 2) + 60
    kart_ust = ust + max(0, (yukseklik - 60 - ust - kart_h) // 2)
    kart_pin_y = {p: kart_ust + SATIR * (i + 1) + SATIR // 2 for i, p in enumerate(kart_pinleri)}

    s = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {yukseklik}" font-family="{FONT}" font-size="20">',
         f'<rect width="{W}" height="{yukseklik}" fill="#ffffff"/>']
    if baslik:
        s.append(f'<text x="{W // 2}" y="46" text-anchor="middle" font-size="30" font-weight="bold" fill="#111">'
                 f'{escape(d["proje"]["ad"])} — bağlantı şeması</text>')
        s.append(f'<text x="{W // 2}" y="80" text-anchor="middle" font-size="20" fill="#b3261e">{UYARI}</text>')
    # Kablolar (kutuların altında kalsın diye önce)
    donusturuculu = [k for k in kb if k["donusturucu"]]
    for k in kb:
        y1, y2 = kart_pin_y[k["kart_pini"]], pin_y[k["sira"]]
        soluk = vurgu is not None and k["sira"] != vurgu
        x1, x2 = KART_X + KART_W, MOD_X
        if k["donusturucu"]:
            ym = (y1 + y2) // 2
            yol = (f"M{x1},{y1} C{x1 + 90},{y1} {DON_X - 90},{y2} {DON_X},{y2} "
                   f"M{DON_X + DON_W},{y2} L{x2},{y2}")
            _ = ym
        else:
            yol = f"M{x1},{y1} C{x1 + 220},{y1} {x2 - 220},{y2} {x2},{y2}"
        s.append(f'<path d="{yol}" fill="none" stroke="#ffffff" stroke-width="{11 if not soluk else 0}"/>')
        s.append(f'<path d="{yol}" fill="none" stroke="{k["renk"]}" stroke-width="{7 if not soluk else 4}" '
                 f'stroke-linecap="round" opacity="{0.16 if soluk else 1}"/>')
    # Dönüştürücü kutuları
    for k in donusturuculu:
        y2 = pin_y[k["sira"]]
        ad = "Seviye dönüştürücü" if k["donusturucu"] == "seviye" else "Gerilim bölücü"
        s.append(f'<rect x="{DON_X}" y="{y2 - 19}" width="{DON_W}" height="38" rx="8" fill="#fff4e0" stroke="#f08a24" stroke-width="2"/>')
        s.append(f'<text x="{DON_X + DON_W // 2}" y="{y2 + 6}" text-anchor="middle" font-size="16" fill="#8a4b00">{ad}</text>')
    # Kart kutusu
    s.append(f'<rect x="{KART_X}" y="{kart_ust}" width="{KART_W}" height="{kart_h}" rx="14" fill="#1f3a5f"/>')
    s.append(f'<text x="{KART_X + KART_W // 2}" y="{kart_ust + 31}" text-anchor="middle" font-size="16" font-weight="bold" fill="#fff">'
             f'{escape(_kisalt(profil["ad"].split(" (")[0], 26))}</text>')
    for p, py in kart_pin_y.items():
        canli = vurgu is None or any(k["sira"] == vurgu and k["kart_pini"] == p for k in kb)
        s.append(f'<rect x="{KART_X + KART_W - 112}" y="{py - 17}" width="112" height="34" rx="7" fill="{"#ffd54a" if canli and vurgu is not None else "#e9eef5"}"/>')
        s.append(f'<text x="{KART_X + KART_W - 56}" y="{py + 7}" text-anchor="middle" font-weight="bold" fill="#111">{escape(p)}</text>')
    # Modül kutuları
    for m in d["moduller"]:
        my, n = modul_y[m["id"]]
        s.append(f'<rect x="{MOD_X}" y="{my}" width="{MOD_W}" height="{SATIR * (n + 1)}" rx="14" fill="#f2f2f7" stroke="#c7c7cc" stroke-width="2"/>')
        s.append(f'<text x="{MOD_X + MOD_W // 2}" y="{my + 31}" text-anchor="middle" font-size="18" font-weight="bold" fill="#111">{escape(_kisalt(m.get("ad", m["id"]), 34))}</text>')
        for k in [k for k in kb if k["modul"] == m["id"]]:
            py = pin_y[k["sira"]]
            canli = vurgu is not None and k["sira"] == vurgu
            s.append(f'<rect x="{MOD_X}" y="{py - 17}" width="122" height="34" rx="7" fill="{"#ffd54a" if canli else "#ffffff"}" stroke="#c7c7cc"/>')
            s.append(f'<text x="{MOD_X + 61}" y="{py + 6}" text-anchor="middle" font-size="17" fill="#111">{escape(_kisalt(k["modul_pini"], 11))}</text>')
            s.append(f'<text x="{MOD_X + 132}" y="{py + 6}" font-size="16" fill="#555">{escape(k["renk_adi"])} kablo</text>')
    s.append("</svg>")
    return "\n".join(s)


def _kisalt(yazi: str, n: int) -> str:
    yazi = str(yazi)
    return yazi if len(yazi) <= n else yazi[: n - 1] + "…"


if __name__ == "__main__":
    veri = donanim_oku(sys.argv[1] if len(sys.argv) > 1 else None)
    cikti = Path(sys.argv[2] if len(sys.argv) > 2 else "sema.svg")
    cikti.write_text(sema_svg(veri, kart_profili(veri["kart"]["model"])), encoding="utf-8")
    print(f"Şema yazıldı: {cikti}")
