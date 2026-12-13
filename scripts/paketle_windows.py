#!/usr/bin/env python3
"""paketle-windows aşaması (Windows runner): PyInstaller tek dosya exe.
Yazılım dosyaları ve proje üstverisi exe'nin İÇİNE gömülür (ilk kurulum internetsiz çalışsın); video ve PDF gömülmez.
Yalnızca o kartın yükleyicisi gömülür: esptool (--collect-all) YA DA avrdude + avrdude.conf YA DA bossac YA DA dfu-util
(Windows sürümleri PlatformIO araç paketinden indirilir). Sonunda exe --selftest ile sınanır; ardından Inno Setup ile Ad_vX.Y.Z_setup.exe üretilir ve sessiz kurulumla sınanır.
Kullanım: python scripts/paketle_windows.py [out klasörü]"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import subprocess
import sys
import uuid
from pathlib import Path

KOK = Path(__file__).resolve().parent.parent
UYG = KOK / "windows" / "app"
ARAC_PAKETI = {"avrdude": ["tool-avrdude"], "bossac": ["tool-bossac"], "dfu-util": ["tool-dfuutil-arduino", "tool-dfuutil"]}


def arac_indir(yontem: str, hedef: Path):
    """PlatformIO araç paketini indirir, çalıştırılabilir dosyayı ve yanındakileri hedefe kopyalar."""
    hedef.mkdir(parents=True, exist_ok=True)
    cekirdek = Path(os.environ.get("PLATFORMIO_CORE_DIR", Path.home() / ".platformio")) / "packages"
    for paket in ARAC_PAKETI[yontem]:
        subprocess.run([sys.executable, "-m", "platformio", "pkg", "install", "-g", "-t", f"platformio/{paket}"], check=False)
        exe = next(iter((cekirdek / paket).rglob(f"{yontem}.exe")), None) if (cekirdek / paket).exists() else None
        if exe:
            for f in exe.parent.iterdir():
                if f.is_file() and f.suffix.lower() in (".exe", ".dll", ".conf"):
                    shutil.copyfile(f, hedef / f.name)
            conf = next(iter((cekirdek / paket).rglob("avrdude.conf")), None)
            if conf:
                shutil.copyfile(conf, hedef / "avrdude.conf")
            return
    raise SystemExit(f"HATA: {yontem} Windows aracı indirilemedi.")


def paketle(out: Path):
    u = json.loads((out / "ustveri.json").read_text(encoding="utf-8"))
    yontem, ad = u["kart"]["yukleme"]["yontem"], f"{u['ad']}_v{u['surum']}"
    yapi = KOK / "build" / "win"
    shutil.rmtree(yapi, ignore_errors=True)
    gomulu = yapi / "gomulu"
    gomulu.mkdir(parents=True)
    shutil.copyfile(out / "ustveri.json", gomulu / "ustveri.json")
    for dosya in u["dosyalar"].values():
        shutil.copyfile(out / dosya, gomulu / dosya)
    veri = lambda kaynak, hedef: f"{kaynak}{os.pathsep}{hedef}"  # noqa: E731
    komut = [sys.executable, "-m", "PyInstaller", "--noconfirm", "--onefile", "--windowed", "--name", ad,
             "--distpath", str(yapi / "dist"), "--workpath", str(yapi / "work"), "--specpath", str(yapi),
             "--paths", str(UYG), "--collect-all", "webview", "--collect-all", "pythonnet", "--collect-all", "clr_loader",
             "--hidden-import", "serial.tools.list_ports_windows", "--hidden-import", "segno",
             "--add-data", veri(UYG / "web", "web"), "--add-data", veri(KOK / "ui" / "shared", "shared"),
             "--add-data", veri(gomulu, "gomulu"), "--add-data", veri(UYG / "demo", "demo")]
    if yontem == "esptool":
        komut += ["--collect-all", "esptool"]
    else:
        araclar = yapi / "araclar"
        arac_indir(yontem, araclar)
        for f in araclar.iterdir():
            komut += ["--add-data" if f.suffix == ".conf" else "--add-binary", veri(f, "araclar")]
    subprocess.run(komut + [str(UYG / "fabrika_app.py")], check=True)
    exe = out / f"{ad}.exe"
    shutil.copyfile(yapi / "dist" / f"{ad}.exe", exe)
    ozet = hashlib.sha256(exe.read_bytes()).hexdigest()
    (out / f"{ad}.exe.sha256").write_text(f"{ozet}  {ad}.exe\n", encoding="utf-8")
    print(f"Paketlendi: {exe.name} · {exe.stat().st_size // 1024} KB · sha256 {ozet[:16]}…")
    return exe


def kurulum_uret(exe: Path, out: Path) -> Path:
    """Inno Setup ile Ad_vX.Y.Z_setup.exe (kullanıcı klasörüne kurar, Başlat menüsü + masaüstü kısayolu)."""
    u = json.loads((out / "ustveri.json").read_text(encoding="utf-8"))
    iscc = Path(os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)")) / "Inno Setup 6" / "ISCC.exe"
    if not iscc.exists():
        subprocess.run(["choco", "install", "innosetup", "-y", "--no-progress"], check=True)
    kimlik = str(uuid.uuid5(uuid.NAMESPACE_DNS, f"fabrika.{u['ad']}")).upper()
    subprocess.run([str(iscc), "/Q", f"/DUygAd={u['proje_adi']}", f"/DKisaAd={u['ad']}", f"/DSurum={u['surum']}",
                    f"/DAppKimlik={kimlik}", f"/DExeYolu={exe}", f"/DCiktiKlasoru={out}", str(KOK / "windows" / "kurulum.iss")],
                   check=True)
    setup = out / f"{u['ad']}_v{u['surum']}_setup.exe"
    ozet = hashlib.sha256(setup.read_bytes()).hexdigest()
    (out / f"{setup.name}.sha256").write_text(f"{ozet}  {setup.name}\n", encoding="utf-8")
    print(f"Kurulum: {setup.name} · {setup.stat().st_size // 1024} KB · sha256 {ozet[:16]}…")
    return setup


def kurulum_sina(setup: Path, exe_adi: str, out: Path) -> int:
    """Sessiz kurar, kurulan exe'yi --selftest ile sınar, kısayolu denetler, sonra kaldırır."""
    hedef = KOK / "build" / "win" / "kurulu"
    subprocess.run([str(setup), "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", f"/DIR={hedef}"], check=True, timeout=300)
    kurulu = hedef / exe_adi
    rapor = out / "selftest-kurulum.txt"
    kod = subprocess.run([str(kurulu), "--selftest", "--rapor", str(rapor)], timeout=300).returncode if kurulu.exists() else 1
    u = json.loads((out / "ustveri.json").read_text(encoding="utf-8"))
    kisayol = (Path(os.environ["APPDATA"]) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / f"{u['proje_adi']}.lnk").exists()
    print(f"Kurulan exe: {'var' if kurulu.exists() else 'YOK'} · --selftest: {kod} · Başlat menüsü kısayolu: {'var' if kisayol else 'YOK'}")
    kaldir = next(iter(hedef.glob("unins*.exe")), None)
    if kaldir:
        subprocess.run([str(kaldir), "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART"], check=False, timeout=300)
    kaldirildi = not kurulu.exists()
    print(f"Kaldırma: {'tamam' if kaldirildi else 'exe duruyor'}")
    return 0 if kod == 0 and kisayol else 1


def selftest(exe: Path, out: Path) -> int:
    rapor = out / "selftest.txt"
    kod = subprocess.run([str(exe), "--selftest", "--rapor", str(rapor)], timeout=300).returncode
    print(rapor.read_text(encoding="utf-8") if rapor.exists() else "(rapor yok)")
    print(f"--selftest çıkış kodu: {kod}")
    return kod


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    cikti = Path(sys.argv[1] if len(sys.argv) > 1 else KOK / "out").resolve()
    uyg = paketle(cikti)
    kod = selftest(uyg, cikti)
    if kod == 0:
        kod = kurulum_sina(kurulum_uret(uyg, cikti), uyg.name, cikti)
    sys.exit(kod)
