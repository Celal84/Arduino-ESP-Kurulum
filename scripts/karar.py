#!/usr/bin/env python3
"""Workflow kararı (GITHUB_OUTPUT'a yazar).
  ŞABLON KORUMASI: donanim.yaml yoksa ya da "sablon: true" ise yalnızca pytest çalışır; derleme ve release yok.
  Release: sürümün etiketi (Ad_vX.Y.Z ya da elle verilen etiket) henüz yoksa alınır (git diff'e bakılmaz).
Ortam: DONANIM, ETIKET (isteğe bağlı), PRERELEASE, GITHUB_REPOSITORY"""
from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ortak import KOK, FabrikaHatasi, donanim_oku, kart_profili, surum_oku, yayin_reposu


def etiket_var(etiket: str) -> bool:
    r = subprocess.run(["git", "ls-remote", "--tags", "origin", f"refs/tags/{etiket}"], capture_output=True, text=True, cwd=KOK)
    return bool(r.stdout.strip())


def karar(ortam: dict, etiket_var_mi=etiket_var) -> dict:
    yol = KOK / (ortam.get("DONANIM") or "donanim.yaml")
    if not yol.exists():
        return {"sablon": "true", "release": "false", "neden": f"{yol.name} yok"}
    d = donanim_oku(yol)
    if d.get("sablon", False):
        return {"sablon": "true", "release": "false", "neden": "sablon: true"}
    profil = kart_profili(d["kart"]["model"])
    dosya_adi, surum = surum_oku()
    ad = d["proje"]["kisa_ad"]
    elle = (ortam.get("ETIKET") or "").strip()
    if not elle and dosya_adi != ad:
        raise FabrikaHatasi(f"version dosyasındaki ad ({dosya_adi}) ile donanim.yaml proje.kisa_ad ({ad}) aynı olmalı.")
    etiket = elle or f"{ad}_v{surum}"
    repo = ortam.get("GITHUB_REPOSITORY", "kullanici/repo")
    yayin = yayin_reposu(d, repo)
    return {
        "sablon": "false", "ad": ad, "surum": surum, "etiket": etiket, "taban": f"{ad}_v{surum}",
        "release": "false" if etiket_var_mi(etiket) else "true",
        "prerelease": "true" if str(ortam.get("PRERELEASE", "")).lower() == "true" else "false",
        "yontem": profil["yukleme"]["yontem"], "yayin_repo": yayin, "ayri_yayin": "true" if yayin != repo else "false",
        "web_yukleme": "true" if profil["yukleme"].get("tarayici") else "false",
    }


if __name__ == "__main__":
    try:
        k = karar(dict(os.environ))
    except FabrikaHatasi as e:
        print(f"::error::{e}")
        sys.exit(1)
    with open(os.environ.get("GITHUB_OUTPUT", os.devnull), "a", encoding="utf-8") as f:
        for a, v in k.items():
            f.write(f"{a}={v}\n")
            print(f"{a}={v}")
