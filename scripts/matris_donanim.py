#!/usr/bin/env python3
"""Derleme denemesi için kart başına sahte donanim.yaml üretir (LED + düğme, isteğe bağlı ekran).
Pinler profilden seçilir: yasak/ayrılmış olmayan ilk uygun pinler.
Kullanım: python scripts/matris_donanim.py <kart>[:oled|:tft] <çıktı.yaml>   |   --liste (JSON matris)"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ortak import kart_profili, kartlar

EK = ["esp32s3-n16r8:oled", "esp32:tft", "esp32s3-n16r8:tft", "uno:oled", "esp32c3:oled"]


def bos_pinler(profil):
    pl = profil["pinler"]
    yasak = set()
    for alan in ("strapping", "usb", "seri", "psram", "yalniz_giris", "yalniz_analog"):
        yasak |= {str(x).upper() for x in (pl.get(alan) or [])}
    for alan in ("fixed_i2c", "fixed_spi", "varsayilan_i2c", "varsayilan_spi"):
        yasak |= {str(x).upper() for x in (pl.get(alan) or {}).values()}
    if profil["pin_bicimi"] == "gpio":
        adaylar = [str(n) for n in pl["gecerli"]]
    else:
        adaylar = [f"D{n}" for n in range(2, pl["dijital_sayisi"])]
    return [a for a in adaylar if a not in yasak]


def uret(secim: str) -> dict:
    kart, _, ekran = secim.partition(":")
    profil = kart_profili(kart)
    y = profil["yetenekler"]
    pinler = bos_pinler(profil)
    d = {"sablon": False, "proje": {"ad": "Matris Deneme", "kisa_ad": "Matris"}, "kart": {"model": kart},
         "ozellikler": {"wifi": y["wifi"], "panel": y["wifi"], "ota": y["ota"]}, "guc": {"kaynak": "usb"},
         "moduller": [
             {"id": "led1", "ad": "LED", "tur": "led", "pinler": [{"sinyal": "dijital", "kart_pini": pinler[0]}]},
             {"id": "dugme1", "ad": "Düğme", "tur": "dugme", "pinler": [{"sinyal": "dijital", "kart_pini": pinler[1]}]}],
         "parcalar": []}
    pl = profil["pinler"]
    if ekran == "oled":
        i2c = pl.get("fixed_i2c") or pl["varsayilan_i2c"]
        d["moduller"].append({"id": "ekran", "ad": "OLED", "tur": "ekran_oled", "surucu": "ssd1306", "genislik": 128,
                              "yukseklik": 64, "i2c": {"adres": 0x3C}, "dayanikli_5v": True,
                              "pinler": [{"sinyal": "sda", "kart_pini": i2c["sda"]}, {"sinyal": "scl", "kart_pini": i2c["scl"]}]})
    elif ekran == "tft":
        spi = pl["varsayilan_spi"]
        d["moduller"].append({"id": "ekran", "ad": "TFT", "tur": "ekran_tft", "surucu": "st7789", "genislik": 240,
                              "yukseklik": 320, "pinler": [
                                  {"sinyal": "mosi", "kart_pini": spi["mosi"]}, {"sinyal": "sck", "kart_pini": spi["sck"]},
                                  {"sinyal": "cs", "kart_pini": pinler[2]}, {"sinyal": "dc", "kart_pini": pinler[3]},
                                  {"sinyal": "rst", "kart_pini": pinler[4]}, {"sinyal": "bl", "kart_pini": pinler[5]}]})
    return d


if __name__ == "__main__":
    if sys.argv[1] == "--liste":
        k = kartlar()["kartlar"]
        suzgec = sys.argv[2] if len(sys.argv) > 2 else ""
        print(json.dumps([{"kart": i, "destek": k[i.split(':')[0]]["destek"]} for i in list(k) + EK if suzgec in i]))
    else:
        Path(sys.argv[2]).write_text(yaml.safe_dump(uret(sys.argv[1]), allow_unicode=True, sort_keys=False), encoding="utf-8")
