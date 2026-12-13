"""Windows uygulaması giriş noktası (Ad_vX.Y.Z.exe).
  (boş)            pencere aç (pywebview/WebView2); WebView2 yoksa aynı adres varsayılan tarayıcıda açılır
  --demo           kart bağlı değilken örnek verilerle aç   (--demo-guncelleme: "yeni sürüm var" durumu)
  --sunucu         pencere açmadan yalnızca yerel sunucu (ekran görüntüsü testi aynı adresi kullanır)
  --selftest       pencere AÇMADAN gömülü yükleyici, yerel sunucu, arayüz, yazılım dosyaları ve üstveri denetimi
  --arac esptool … gömülü esptool'u çalıştır (exe kendi kendini çağırır)
  --old-exe/--old-pid  kendini güncelleme sonrası: eski sürecin kapanmasını bekle, eski exe'yi taşımayı öner"""
from __future__ import annotations

import argparse
import json
import logging
import os
import subprocess
import sys
import threading
import urllib.request
from pathlib import Path

DONUK = getattr(sys, "frozen", False)
KOK = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
WEB = KOK / "web"
ORTAK = KOK / "shared" if (KOK / "shared").is_dir() else KOK.parent.parent / "ui" / "shared"
GOMULU = KOK / "gomulu"
ARACLAR = KOK / "araclar"


def esptool_calistir(arg):
    if sys.stdout is None:                       # pencereli exe'de çıktı yoksa esptool çökmesin
        sys.stdout = sys.stderr = open(os.devnull, "w")
    import esptool
    try:
        esptool.main(arg)
    except SystemExit as e:
        return int(e.code or 0) if not isinstance(e.code, str) else 1
    except Exception as e:  # noqa: BLE001
        print(f"A fatal error occurred: {e}")
        return 2
    return 0


def ustveri_oku(demo):
    yol = GOMULU / "ustveri.json"
    if not yol.exists():
        if not demo:
            raise SystemExit("Gömülü üstveri yok; --demo ile çalıştır.")
        yol = KOK / "demo" / "ustveri.json"
    return json.loads(yol.read_text(encoding="utf-8"))


def uygulama_kur(n):
    from fab import sahte
    from fab.seri import SeriYonetici
    from fab.sunucu import Uygulama, sunucu_olustur
    u = ustveri_oku(n.demo)
    ek = {}
    if n.demo:
        kart = sahte.SahteKart(u["ad"], u["surum"], u["kart"]["id"], u["moduller"], takili=not n.demo_kartsiz)
        m = sahte.demo_manifest(u, n.demo_guncelleme)
        ek = dict(seri=SeriYonetici(u["kart"]["yukleme"].get("dtr_reset", True), kart.listele, kart.ac, bekle=lambda s: None),
                  manifest_ac=sahte.SahteAg({u["manifest_url"]: m}), tarayici_ac=lambda a: True,
                  surec_baslat=sahte.SahteSurec(kart, m["yazilim_surumu"], gecikme=0.15), bekle=lambda s: None)
    uyg = Uygulama(u, GOMULU, arac_klasoru=ARACLAR if ARACLAR.is_dir() else None, demo=n.demo,
                   exe_yolu=sys.executable if DONUK else None, **ek)
    return uyg, sunucu_olustur(uyg, WEB, ORTAK, n.port)


def selftest(rapor_yolu):
    """Pencere açmadan denetim. Hepsi tamamsa 0 ile çıkar."""
    from fab import sunucu as sm
    from fab import yukleyici
    satirlar, hata = [], False

    def adim(ad, kosul, ayrinti=""):
        nonlocal hata
        hata |= not kosul
        satirlar.append(f"{'TAMAM' if kosul else 'HATA '}  {ad}  {ayrinti}".rstrip())

    try:
        u = json.loads((GOMULU / "ustveri.json").read_text(encoding="utf-8"))
        adim("proje üstverisi", all(k in u for k in ("ad", "surum", "kart", "dosyalar", "manifest_url")), f"{u.get('ad')} v{u.get('surum')}")
        for tur, ad in u["dosyalar"].items():
            yol = GOMULU / ad
            adim(f"yazılım dosyası: {tur}", yol.is_file() and yol.stat().st_size > 0, ad)
        if u["kart"]["yukleme"]["yontem"] == "esptool":
            adim("adresler", u.get("factory_flash_offset") == "0x0" and "otadata_offset" in u and "app0_offset" in u)
        for ad in ("index.html", "app.js", "app.css", "fonts/Inter.woff2"):
            adim(f"arayüz: {ad}", (WEB / ad).is_file())
        for ad in ("ios-settings.css", "gezinme.js"):
            adim(f"ortak: {ad}", (ORTAK / ad).is_file())
        yontem = u["kart"]["yukleme"]["yontem"]
        komut = yukleyici.arac_komutu(yontem, ARACLAR) + {"esptool": ["version"], "avrdude": ["-?"], "bossac": ["--help"],
                                                           "dfu-util": ["--version"]}[yontem]
        s = subprocess.run(komut, capture_output=True, timeout=60, stdin=subprocess.DEVNULL,
                           creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        cikti = (s.stdout + s.stderr).decode("utf-8", "replace")
        adim(f"gömülü yükleyici ({yontem})", yontem.split("-")[0] in cikti.lower() or "usage" in cikti.lower() or s.returncode == 0,
             cikti.strip().splitlines()[0][:70] if cikti.strip() else f"çıkış {s.returncode}")
        if yontem == "avrdude":
            adim("avrdude.conf", (ARACLAR / "avrdude.conf").is_file())
        uyg = sm.Uygulama(u, GOMULU)
        sunucu = sm.sunucu_olustur(uyg, WEB, ORTAK)
        threading.Thread(target=sunucu.serve_forever, daemon=True).start()
        taban = f"http://127.0.0.1:{sunucu.server_address[1]}"
        with urllib.request.urlopen(f"{taban}/api/durum?k={uyg.anahtar}", timeout=5) as y:
            adim("yerel sunucu", json.loads(y.read())["proje"]["kisa_ad"] == u["ad"], taban)
        try:
            urllib.request.urlopen(f"{taban}/api/durum", timeout=5)
            adim("anahtarsız istek reddi", False)
        except urllib.error.HTTPError as e:
            adim("anahtarsız istek reddi", e.code == 403)
        with urllib.request.urlopen(f"{taban}/?k={uyg.anahtar}", timeout=5) as y:
            adim("gömülü arayüz sunuluyor", b"<html" in y.read()[:400].lower())
        sunucu.shutdown()
    except Exception as e:  # noqa: BLE001
        adim("beklenmeyen hata", False, repr(e))
    metin = "\n".join(satirlar) + f"\nSONUÇ: {'HATA' if hata else 'TAMAM'}\n"
    if rapor_yolu:
        Path(rapor_yolu).write_text(metin, encoding="utf-8")
    try:
        print(metin)
    except Exception:  # noqa: BLE001  (pencereli exe'de stdout olmayabilir)
        pass
    return 1 if hata else 0


def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv[:1] == ["--arac"]:
        return esptool_calistir(argv[2:]) if argv[1:2] == ["esptool"] else 2
    a = argparse.ArgumentParser(add_help=False)
    for bayrak in ("--demo", "--demo-guncelleme", "--demo-kartsiz", "--sunucu", "--selftest"):
        a.add_argument(bayrak, action="store_true")
    a.add_argument("--rapor")
    a.add_argument("--port", type=int, default=0)
    a.add_argument("--old-exe")
    a.add_argument("--old-pid", type=int)
    n, _ = a.parse_known_args(argv)
    if n.selftest:
        return selftest(n.rapor)
    n.demo = n.demo or n.demo_guncelleme or n.demo_kartsiz
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(message)s",
                        filename=str(Path(os.environ.get("TEMP", ".")) / "fabrika-uygulama.log") if DONUK else None)

    from fab import guncelleme as gun
    from fab.sunucu import adres
    uyg, sunucu = uygulama_kur(n)
    threading.Thread(target=sunucu.serve_forever, daemon=True).start()
    url = adres(sunucu, uyg)
    if n.old_exe:                                # kendini güncelleme: eski süreç kapansın, sonra taşımayı öner
        def eski():
            if DONUK:
                gun.kisayollari_guncelle(Path(n.old_exe), Path(sys.executable))
            if not n.old_pid or gun.surec_bekle(n.old_pid, 5.0):
                uyg._degistir(eski_exe=n.old_exe)
        threading.Thread(target=eski, daemon=True).start()
    uyg.basla()                                  # port izleme + güncelleme denetimi arka planda; arayüz beklemez
    if n.sunucu:
        print(url, flush=True)
        try:
            threading.Event().wait()
        except KeyboardInterrupt:
            pass
        return 0
    baslik = f"{uyg.u['proje_adi']} v{uyg.u['surum']}"
    try:
        import webview
        pencere = webview.create_window(baslik, url, width=420, height=780, min_size=(360, 560), resizable=True)
        pencere.events.closing += lambda: uyg.kapanabilir()
        uyg.kapat = pencere.destroy
        webview.start()                          # JS köprüsü (js_api) verilmez
    except Exception as e:  # noqa: BLE001  WebView2 yok → aynı adres varsayılan tarayıcıda
        logging.info("Pencere açılamadı, tarayıcıya geçiliyor: %s", e)
        import webbrowser
        bitti = threading.Event()
        uyg.kapat = bitti.set
        webbrowser.open(url)
        try:
            bitti.wait()
        except KeyboardInterrupt:
            pass
    uyg.durdur()
    return 0


if __name__ == "__main__":
    sys.exit(main())
