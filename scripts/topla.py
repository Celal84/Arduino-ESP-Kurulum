#!/usr/bin/env python3
"""Derleme çıktılarını out/ altına sürümlü adlarla toplar ve proje üstverisini (ustveri.json) yazar.
ESP (esptool): Ad_vX.Y.Z.bin, _factory.bin, boot_app0.bin · AVR: .hex · diğer: .bin
otadata_offset ve app0_offset partitions.csv'den okunur (kullanıcının bilgisayarında bu dosya yoktur).
Kullanım: python scripts/topla.py [donanim.yaml] [--repo k/r] [--yapi .pio/build/fab] [--cikti out]"""
from __future__ import annotations

import argparse
import json
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ortak import (KOK, FabrikaHatasi, donanim_oku, manifest_adresi, parca_listesi, partitions_oku, yayin_reposu)
from uret import plan


def ustveri(d: dict, kod_repo: str, kok: Path = KOK) -> dict:
    p = plan(d, kod_repo)
    profil, oz, ad, surum = p["profil"], p["ozellikler"], p["ad"], p["surum"]
    taban = f"{ad}_v{surum}"
    u = {
        "ad": ad, "proje_adi": d["proje"]["ad"], "aciklama": d["proje"].get("aciklama", ""), "surum": surum,
        "etiket": taban,
        "kart": {k: profil[k] for k in ("id", "ad", "destek", "mimari", "cip", "mantik_voltaji", "yukleme")},
        "ozellikler": {k: bool(oz[k]) for k in ("wifi", "ota", "panel", "ble")},
        "ekran": bool(oz["ekran"]),
        "moduller": [{"id": m[0], "ad": m[1]} for m in p["moduller"]],
        "parcalar": parca_listesi(d, profil),
        "yayin_repo": yayin_reposu(d, kod_repo),
        "manifest_url": manifest_adresi(yayin_reposu(d, kod_repo)),
        "ap_adi": f"{ad}-Kurulum" if oz["wifi"] else "",
        "dosyalar": {},
    }
    if p["esptool"]:
        bolum = partitions_oku(KOK / "firmware" / "partitions" / p["bolumleme"])
        u["otadata_offset"] = hex(bolum["otadata"][0])
        u["app0_offset"] = hex(bolum["app0"][0])
        u["factory_flash_offset"] = hex(profil["factory_flash_offset"])
        u["dosyalar"] = {"yazilim": f"{taban}.bin", "factory": f"{taban}_factory.bin", "boot_app0": "boot_app0.bin"}
    else:
        uzanti = "hex" if profil["yukleme"]["yontem"] == "avrdude" else "bin"
        u["dosyalar"] = {"yazilim": f"{taban}.{uzanti}"}
    return u


def topla(d: dict, kod_repo: str, yapi: Path, cikti: Path) -> dict:
    u = ustveri(d, kod_repo)
    cikti.mkdir(parents=True, exist_ok=True)
    kaynak = {"factory": "factory.bin", "boot_app0": "boot_app0.bin",
              "yazilim": "firmware.hex" if u["dosyalar"]["yazilim"].endswith(".hex") else "firmware.bin"}
    for tur, hedef in u["dosyalar"].items():
        yol = yapi / kaynak[tur]
        if not yol.exists():
            raise FabrikaHatasi(f"Derleme çıktısı yok: {yol}")
        shutil.copyfile(yol, cikti / hedef)
    (cikti / "ustveri.json").write_text(json.dumps(u, ensure_ascii=False, indent=1), encoding="utf-8")
    return u


def main(argv=None):
    a = argparse.ArgumentParser()
    a.add_argument("donanim", nargs="?")
    a.add_argument("--repo", default="kullanici/repo")
    a.add_argument("--yapi", default=str(KOK / ".pio" / "build" / "fab"))
    a.add_argument("--cikti", default=str(KOK / "out"))
    n = a.parse_args(argv)
    try:
        u = topla(donanim_oku(n.donanim), n.repo, Path(n.yapi), Path(n.cikti))
    except FabrikaHatasi as e:
        print(f"HATA: {e}")
        return 1
    print("Toplandı:", ", ".join(u["dosyalar"].values()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
