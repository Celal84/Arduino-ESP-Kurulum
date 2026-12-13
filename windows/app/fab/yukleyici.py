"""Yükleme mantığı — her şey kart profilinden (üstverideki kart.yukleme) okunur.
  • ESP ilk kurulum: _factory.bin → factory_flash_offset (0x0).
  • ESP güncelleme (ayarlar korunur): NVS ve LittleFS'e DOKUNMADAN iki dosya birlikte:
      boot_app0.bin → otadata_offset  +  yeni yazılım → app0_offset
    Adresler manifestten (indirilen sürüm) ya da gömülü üstveriden gelir; partitions.csv kullanıcıda yoktur.
  • Nano: yeni bootloader hızı başarısızsa eski bootloader hızıyla yeniden denenir.
  • reset_1200bps kartlarda yükleme öncesi 1200 bps aç-kapa yapılır, yeni COM portu beklenir."""
from __future__ import annotations

import re
import subprocess
import sys
from pathlib import Path

HATALAR = [  # (çıktıda aranan, Türkçe tek cümle: neden + ne yapmalı)
    (r"could not open port|Access is denied|PermissionError|can't open device|Erişim engellendi",
     "Port meşgul ya da açılamadı; Arduino IDE gibi portu kullanan programları kapatıp yeniden dene."),
    (r"Failed to connect|No serial data received|Timed out waiting for packet|Wrong boot mode",
     "Karta bağlanılamadı; BOOT düğmesini basılı tutarken yeniden dene ve veri kablosu kullandığından emin ol."),
    (r"not in sync|stk500|programmer is not responding|butterfly_recv|timeout communicating",
     "Kart yanıt vermedi; kart modelinin ve portun doğru olduğunu denetleyip kabloyu yeniden tak."),
    (r"No DFU capable|Cannot open DFU device|No device found",
     "Kart yükleme modunda bulunamadı; reset düğmesine iki kez hızlıca basıp yeniden dene."),
    (r"MD5 of file does not match|Verify failed|verification error|content mismatch",
     "Yazılan veri doğrulanamadı; başka bir USB kablosu ve portu ile yeniden dene."),
    (r"A fatal error occurred|No such file|not found", "Yükleme başarısız oldu; kabloyu ve portu denetleyip yeniden dene."),
]
VARSAYILAN_HATA = "Yükleme başarısız oldu; kabloyu ve portu denetleyip yeniden dene."


class YuklemeHatasi(Exception):
    pass


def turkce_hata(cikti: str) -> str:
    for desen, mesaj in HATALAR:
        if re.search(desen, cikti, re.I):
            return mesaj
    return VARSAYILAN_HATA


def komutlar(kart: dict, adresler: dict, dosyalar: dict, port: str, mod: str, hiz=None, conf=None):
    """Çalıştırılacak tek komut: (araç, argümanlar).
    mod: 'kurulum' (ilk kurulum) | 'guncelleme' (ayarlar korunur)
    adresler: {'factory_flash_offset','otadata_offset','app0_offset'}   dosyalar: {'factory','boot_app0','yazilim'} yolları"""
    y = kart["yukleme"]
    yontem = y["yontem"]
    if yontem == "esptool":
        bas = ["--chip", kart["cip"], "--port", port, "--baud", str(hiz or y.get("hiz", 460800)),
               "--before", "default_reset", "--after", "hard_reset", "write_flash"]
        if mod == "kurulum":
            return "esptool", bas + [adresler.get("factory_flash_offset", "0x0"), str(dosyalar["factory"])]
        return "esptool", bas + [adresler["otadata_offset"], str(dosyalar["boot_app0"]),
                                 adresler["app0_offset"], str(dosyalar["yazilim"])]
    if yontem == "avrdude":
        arg = ["-C", str(conf)] if conf else []
        return "avrdude", arg + ["-p", kart["cip"], "-c", y["protokol"], "-P", port, "-b", str(hiz or y["hiz"]),
                                 "-D", "-U", f"flash:w:{dosyalar['yazilim']}:i"]
    if yontem == "bossac":
        if kart["mimari"] == "samd":
            return "bossac", ["-i", "-d", f"--port={port}", "-U", "true", "-i", "-e", "-w", "-v", str(dosyalar["yazilim"]), "-R"]
        return "bossac", ["-d", f"--port={port}", "-U", "-e", "-w", str(dosyalar["yazilim"]), "-R"]
    if yontem == "dfu-util":
        arg = ["-d", y["usb_kimlik"], "-D", str(dosyalar["yazilim"]), "-Q"]
        return "dfu-util", arg + (["-a0"] if kart["mimari"] == "renesas" else [])
    raise YuklemeHatasi(f"Bilinmeyen yükleme yöntemi: {yontem}")


def arac_komutu(arac: str, arac_klasoru: Path | None):
    """Gömülü yükleyicinin çalıştırma satırı. esptool, exe'nin kendisi üzerinden (--arac) çalışır."""
    if arac == "esptool":
        if getattr(sys, "frozen", False):
            return [sys.executable, "--arac", "esptool"]
        return [sys.executable, "-m", "esptool"]
    ad = arac + (".exe" if sys.platform == "win32" else "")
    if arac_klasoru and (Path(arac_klasoru) / ad).exists():
        return [str(Path(arac_klasoru) / ad)]
    return [ad]


def _yuzde(satir: str, durum: dict):
    m = re.search(r"\((\d+)\s*%\)", satir) or re.search(r"\]\s*(\d+)%", satir) or re.search(r"(\d+)%\s", satir)
    if m:
        return int(m.group(1))
    if "#" in satir and "|" in satir:                 # avrdude: Writing | ######## | 100%
        durum["kare"] = min(50, satir.count("#"))
        return durum["kare"] * 2
    return None


def calistir(komut, satir_geldi, ilerleme, baslat=None):
    """Komutu çalıştırır, çıktıyı satır satır aktarır. (çıkış kodu, tüm çıktı)"""
    baslat = baslat or (lambda k: subprocess.Popen(
        k, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)))
    surec = baslat(komut)
    cikti, durum, parca = [], {}, b""
    while True:
        b = surec.stdout.read(1)
        if not b:
            break
        if b in (b"\n", b"\r"):
            satir = parca.decode("utf-8", "replace")
            parca = b""
            if satir.strip():
                cikti.append(satir)
                satir_geldi(satir)
                y = _yuzde(satir, durum)
                if y is not None:
                    ilerleme(y)
        else:
            parca += b
    return surec.wait(), "\n".join(cikti)


def yukle(seri, kart, adresler, dosyalar, port, mod, satir_geldi, ilerleme, arac_klasoru=None, baslat=None):
    """Tam yükleme akışı. Dönen değer: yüklemeden sonra kullanılacak port. Hata: YuklemeHatasi (Türkçe tek cümle)."""
    y = kart["yukleme"]
    ekran_acikti = seri.yukleme_basla()               # açık bağlantılar kapatılır
    try:
        yukleme_portu = port
        if y.get("reset_1200bps"):
            satir_geldi("# 1200 bps sıfırlama, yeni port bekleniyor…")
            yukleme_portu = seri.dokun_1200(port)
        conf = Path(arac_klasoru) / "avrdude.conf" if arac_klasoru and y["yontem"] == "avrdude" else None
        hizlar = [y.get("hiz")] + ([y["eski_hiz"]] if y.get("eski_hiz") else [])
        son_cikti = ""
        for i, hiz in enumerate(hizlar):
            arac, arg = komutlar(kart, adresler, dosyalar, yukleme_portu, mod, hiz=hiz, conf=conf)
            if i:
                satir_geldi(f"# Diğer bootloader hızıyla yeniden deneniyor ({hiz})…")
            kod, son_cikti = calistir(arac_komutu(arac, arac_klasoru) + arg, satir_geldi, ilerleme, baslat)
            if kod == 0:
                ilerleme(100)
                return port, ekran_acikti
        raise YuklemeHatasi(turkce_hata(son_cikti))
    finally:
        seri.yukleme_bitti()
