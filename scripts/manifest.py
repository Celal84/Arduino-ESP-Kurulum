#!/usr/bin/env python3
"""yayinla aşaması: tüm çıktıların SHA256'sını hesaplar, manifest.json ve release notunu üretir.
manifest.json bir RELEASE DOSYASIDIR (main'e commit edilmez). Sabit adresi:
  https://github.com/<kullanıcı>/<yayın-repo>/releases/latest/download/manifest.json
Cihazın OTA'sı ve Windows uygulaması yalnızca bu dosyayı okur.
Kullanım: python scripts/manifest.py <out klasörü> --etiket E --yayin-repo k/r [--tarih ISO]"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent


def sha256(yol: Path) -> str:
    h = hashlib.sha256()
    with open(yol, "rb") as f:
        for parca in iter(lambda: f.read(1 << 20), b""):
            h.update(parca)
    return h.hexdigest()


def notlari_oku(yol: Path):
    """surum_notu.md → (neler_degisti[≤3], kartta_denenecekler[])"""
    bolumler, bolum = {}, None
    for satir in yol.read_text(encoding="utf-8").splitlines() if yol.exists() else []:
        if satir.startswith("## "):
            bolum = satir[3:].strip().lower()
        elif bolum and satir.strip().startswith("- "):
            bolumler.setdefault(bolum, []).append(satir.strip()[2:].strip())
    return [n[:70] for n in bolumler.get("neler değişti", [])][:3], bolumler.get("kartta denenecekler", [])


def uret(out: Path, etiket: str, yayin_repo: str, tarih: str | None = None):
    u = json.loads((out / "ustveri.json").read_text(encoding="utf-8"))
    taban_url = f"https://github.com/{yayin_repo}/releases/download/{etiket}/"
    taban = f"{u['ad']}_v{u['surum']}"
    adaylar = dict(u["dosyalar"])
    adaylar.update({"uygulama": f"{taban}.exe", "kurulum": f"{taban}_setup.exe", "video": f"{taban}.mp4", "altyazi": f"{taban}.srt", "kilavuz": f"{taban}_kilavuz.pdf"})
    dosyalar = {}
    for tur, ad in adaylar.items():
        yol = out / ad
        if yol.is_file():
            dosyalar[tur] = {"ad": ad, "url": taban_url + ad, "sha256": sha256(yol), "boyut": yol.stat().st_size}
    for zorunlu in u["dosyalar"]:
        if zorunlu not in dosyalar:
            raise SystemExit(f"HATA: yazılım dosyası eksik: {u['dosyalar'][zorunlu]}")
    notlar, denenecekler = notlari_oku(KOK / "surum_notu.md")
    m = {
        "ad": u["ad"], "proje_adi": u["proje_adi"], "kart": u["kart"]["id"], "etiket": etiket,
        "yazilim_surumu": u["surum"], "uygulama_surumu": u["surum"],
        "tarih": tarih or datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "notlar": notlar, "dosyalar": dosyalar,
        "video_url": dosyalar.get("video", {}).get("url", ""), "kilavuz_url": dosyalar.get("kilavuz", {}).get("url", ""),
    }
    for k in ("otadata_offset", "app0_offset", "factory_flash_offset"):
        if k in u:
            m[k] = u[k]
    (out / "manifest.json").write_text(json.dumps(m, ensure_ascii=False, indent=1), encoding="utf-8")
    (out / "release_notu.md").write_text(release_notu(u, m, denenecekler, out), encoding="utf-8")
    return m


def release_notu(u, m, denenecekler, out: Path) -> str:
    d = m["dosyalar"]
    esp = "factory" in d
    s = [f"# {u['proje_adi']} v{u['surum']}", "", f"Kart: **{u['kart']['ad']}**"
         + (" (DENEYSEL destek: yalnızca USB)" if u["kart"]["destek"] == "deneysel" else ""), "", "## Neler değişti"]
    s += [f"- {n}" for n in m["notlar"]] or ["- (not yazılmadı)"]
    s += ["", "## Kartta denenecekler", "Bu sürüm Actions'ta derlendi; **kartta denenmedi**. Yükledikten sonra denetle:"]
    oto = ["Windows uygulaması kartı görüyor, `Yükle` sonrası karttaki sürüm v" + u["surum"] + " okunuyor"]
    if esp:
        oto.append("Güncelleme (kablodan) sonrası Wi-Fi ayarları korunuyor")
    if u["ozellikler"].get("wifi"):
        oto += [f"`{u['ap_adi']}` kurulum ağı açılıyor, panel `http://{u['ad'].lower()}.local` adresinden geliyor",
                "Paneldeki `Güncelle` düğmesi yeni sürümü indirip kuruyor; çöken sürümde eski sürüme dönülüyor"]
    s += [f"- [ ] {x}" for x in denenecekler + oto]
    s += ["", "## Dosyalar", "| Dosya | Ne işe yarar |", "|---|---|"]
    acik = {"kurulum": "**Önerilen:** Windows kurulum dosyası; uygulamayı kurar, Başlat menüsüne ve masaüstüne kısayol koyar",
            "uygulama": "Kurulumsuz (taşınabilir) Windows uygulaması; uygulamanın kendini güncellemesi de bunu indirir",
            "factory": f"İlk kurulum, tek dosya; karta **{u.get('factory_flash_offset', '0x0')}** adresine yazılır",
            "yazilim": "Güncelleme dosyası (kablosuz güncelleme ve uygulama bunu kullanır)" if esp else "Kart yazılımı",
            "boot_app0": f"Kablodan güncellemede `otadata` ({u.get('otadata_offset')}) için; yazılım `app0` ({u.get('app0_offset')}) adresine",
            "video": "Montaj ve kurulum videosu", "altyazi": "Videonun altyazısı", "kilavuz": "A4 kurulum kılavuzu (PDF)"}
    for tur in ("kurulum", "uygulama", "factory", "yazilim", "boot_app0", "video", "altyazi", "kilavuz"):
        if tur in d:
            s.append(f"| `{d[tur]['ad']}` | {acik[tur]} |")
    s.append("| `manifest.json` | Sürüm bilgisi ve SHA256 değerleri (cihaz ve uygulama bunu okur) |")
    if esp:
        s += ["", "Bölüm düzeni (partitions) bu sürümde değişmedi; güncellemede ayarlar korunur."]
    notu = out / "medya_notu.txt"
    if notu.exists():
        s += ["", f"> Not: {notu.read_text(encoding='utf-8').strip()}"]
    return "\n".join(s) + "\n"


def web_yukleme_sitesi(out: Path, hedef: Path, m: dict):
    """ESP Web Tools sayfası (GitHub Pages): tarayıcı release dosyalarını okuyamadığı için kendi küçük
    manifesti ve factory dosyası Pages'te tutulur. Uygulamayı indiremeyenler için yedek yol."""
    hedef.mkdir(parents=True, exist_ok=True)
    u = json.loads((out / "ustveri.json").read_text(encoding="utf-8"))
    fab = m["dosyalar"]["factory"]["ad"]
    (hedef / fab).write_bytes((out / fab).read_bytes())
    aile = {"esp32": "ESP32", "esp32s2": "ESP32-S2", "esp32s3": "ESP32-S3", "esp32c3": "ESP32-C3", "esp32c6": "ESP32-C6"}[u["kart"]["cip"]]
    (hedef / "web-manifest.json").write_text(json.dumps({
        "name": u["proje_adi"], "version": u["surum"], "new_install_prompt_erase": True,
        "builds": [{"chipFamily": aile, "parts": [{"path": fab, "offset": 0}]}]}, ensure_ascii=False), encoding="utf-8")
    sablon = (KOK / "scripts" / "web_yukleme.html").read_text(encoding="utf-8")
    (hedef / "index.html").write_text(
        sablon.replace("{{AD}}", u["proje_adi"]).replace("{{SURUM}}", u["surum"]).replace("{{KART}}", u["kart"]["ad"])
        .replace("{{EXE}}", (m["dosyalar"].get("kurulum") or m["dosyalar"].get("uygulama") or {}).get("url", "")), encoding="utf-8")
    (hedef / ".nojekyll").write_text("", encoding="utf-8")


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("out")
    a.add_argument("--etiket", required=True)
    a.add_argument("--yayin-repo", required=True)
    a.add_argument("--site")
    n = a.parse_args()
    man = uret(Path(n.out), n.etiket, n.yayin_repo)
    if n.site and "factory" in man["dosyalar"]:
        web_yukleme_sitesi(Path(n.out), Path(n.site), man)
    print(f"manifest.json: v{man['yazilim_surumu']} · {len(man['dosyalar'])} dosya")
    print(re.sub(r"^", "  ", "\n".join(f"{t}: {v['ad']}  {v['sha256'][:12]}…" for t, v in man["dosyalar"].items()), flags=re.M))
