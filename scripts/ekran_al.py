#!/usr/bin/env python3
"""Uygulama ekran görüntüleri: Playwright (headless), arka uç --demo modunda, 420x780, açık ve koyu mod.
Gerçek pencere açılmaz; uygulamanın penceresiyle aynı yerel adres kullanılır.
Kullanım: python scripts/ekran_al.py <çıktı klasörü>"""
from __future__ import annotations

import subprocess
import sys
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
UYG = KOK / "windows" / "app" / "fabrika_app.py"


def tarayici_ac(p):
    for secenek in ({"channel": "chrome"}, {}):       # önce runner'daki hazır Chrome
        try:
            return p.chromium.launch(**secenek)
        except Exception as e:  # noqa: BLE001
            son = e
    raise son


class Arkauc:
    def __init__(self, *bayraklar):
        self.surec = subprocess.Popen([sys.executable, str(UYG), "--sunucu", *bayraklar], stdout=subprocess.PIPE, text=True)
        self.adres = self.surec.stdout.readline().strip()

    def __enter__(self):
        return self.adres

    def __exit__(self, *a):
        self.surec.terminate()


def al(cikti: Path):
    from playwright.sync_api import sync_playwright
    cikti.mkdir(parents=True, exist_ok=True)
    dosyalar = []

    def cek(sayfa, ad, tema):
        sayfa.wait_for_timeout(450)
        yol = cikti / f"{ad}-{tema}.png"
        sayfa.screenshot(path=str(yol))
        dosyalar.append(yol)

    with sync_playwright() as p:
        tarayici = tarayici_ac(p)
        for tema, sema in (("acik", "light"), ("koyu", "dark")):
            with Arkauc("--demo") as adres:
                sayfa = tarayici.new_context(viewport={"width": 420, "height": 780}, color_scheme=sema,
                                             device_scale_factor=2, locale="tr-TR").new_page()
                sayfa.goto(adres)
                sayfa.wait_for_selector("body[data-hazir]")
                sayfa.wait_for_function("document.fonts.ready.then(() => true)")
                sayfa.wait_for_timeout(900)
                cek(sayfa, "ana", tema)
                sayfa.click('[data-ac="s-cihaz"]')
                cek(sayfa, "cihaz", tema)
                sayfa.keyboard.press("Escape")
                sayfa.click('[data-ac="s-test"]')
                for kimlik in sayfa.eval_on_selector_all('#t-liste [data-eylem="test"]', "e => e.map(x => x.id)"):
                    sayfa.click("#" + kimlik)          # satırlar yeniden çizildiği için her seferinde yeniden bulunur
                    sayfa.wait_for_timeout(300)
                cek(sayfa, "test", tema)
                sayfa.keyboard.press("Escape")
                if sayfa.is_visible('[data-ac="s-wifi"]'):
                    sayfa.click('[data-ac="s-wifi"]')
                    cek(sayfa, "wifi", tema)
                    sayfa.keyboard.press("Escape")
                sayfa.wait_for_timeout(350)
                sayfa.click('[data-ac="s-sorun"]')
                cek(sayfa, "sorun", tema)
            with Arkauc("--demo-guncelleme") as adres:
                sayfa = tarayici.new_context(viewport={"width": 420, "height": 780}, color_scheme=sema,
                                             device_scale_factor=2, locale="tr-TR").new_page()
                sayfa.goto(adres)
                sayfa.wait_for_selector(".alt-kutu.acik")
                sayfa.wait_for_function("document.fonts.ready.then(() => true)")
                cek(sayfa, "guncelleme", tema)
        tarayici.close()
    return dosyalar


if __name__ == "__main__":
    for f in al(Path(sys.argv[1] if len(sys.argv) > 1 else "out/ekranlar")):
        print(f.name)
