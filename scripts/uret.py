#!/usr/bin/env python3
"""donanim.yaml + kart profili → üretilen dosyalar:
  platformio.ini, firmware/partitions.csv, firmware/src/uretilen/{config.h,moduller.inc,metinler.h}
v0.1.0 kapsamı profildeki yeteneklere göre kendiliğinden belirlenir (Wi-Fi/OTA yoksa firmware/ag hiç derlenmez).
Kullanım: python scripts/uret.py [donanim.yaml] [--repo kullanici/repo]"""
from __future__ import annotations

import argparse
import shutil
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_text
from ortak import (KOK, FabrikaHatasi, VERI_YOLU_I2C, VERI_YOLU_SPI, donanim_oku, etkin_ozellikler, kart_profili,
                   manifest_adresi, modul_pinleri, surum_oku, yayin_reposu)

TUR_KODU = {
    "led": "TUR_CIKIS", "buzzer": "TUR_CIKIS", "role": "TUR_CIKIS", "dijital_cikis": "TUR_CIKIS", "motor": "TUR_CIKIS",
    "dugme": "TUR_DUGME", "dijital_giris": "TUR_GIRIS", "analog": "TUR_ANALOG", "i2c": "TUR_I2C",
    "ekran_oled": "TUR_I2C", "ekran_tft": "TUR_EKRAN", "spi": "TUR_ELLE", "servo": "TUR_SERVO", "hcsr04": "TUR_MESAFE",
}
EEPROM_MIMARILERI = {"avr", "renesas"}


def c_yazi(s: str) -> str:
    return '"' + str(s).replace("\\", "\\\\").replace('"', '\\"') + '"'


def plan(d: dict, kod_repo: str = "kullanici/repo") -> dict:
    """Üretim planı: testlerin de baktığı tek yer."""
    profil = kart_profili(d["kart"]["model"])
    oz = etkin_ozellikler(d, profil)
    ad, surum = d["proje"]["kisa_ad"], surum_oku()[1]
    esptool = profil["yukleme"]["yontem"] == "esptool"
    ekran = oz["ekran"]
    ekran_turu = 0 if not ekran else (1 if ekran["tur"] == "ekran_oled" else 2)
    if ekran_turu == 2 and profil["mimari"] != "esp":
        raise FabrikaHatasi("Renkli (TFT) ekran yalnızca ESP kartlarında desteklenir; OLED (ekran_oled) seç.")

    tanimlar = {
        "FAB_AD": c_yazi(d["proje"]["ad"]), "FAB_KISA_AD": c_yazi(ad), "FAB_SURUM": c_yazi(surum),
        "FAB_KART": c_yazi(profil["id"]), "FAB_WIFI": int(oz["wifi"]), "FAB_OTA": int(oz["ota"]),
        "FAB_PANEL": int(oz["panel"]), "FAB_PSRAM": int(oz["psram"]), "FAB_EKRAN": ekran_turu,
        "FAB_ESP": int(profil["mimari"] == "esp"), "FAB_AVR": int(profil["mimari"] == "avr"),
        "FAB_EEPROM": int(profil["mimari"] in EEPROM_MIMARILERI),
        "FAB_GUNLUK_BOYU": 8 if profil["ram_kb"] < 16 else 32,
        "FAB_PIL": int((d.get("guc") or {}).get("kaynak") == "pil"),
    }
    if oz["wifi"]:
        tanimlar["FAB_AP_ADI"] = c_yazi(f"{ad}-Kurulum")
        tanimlar["FAB_MANIFEST_URL"] = c_yazi(manifest_adresi(yayin_reposu(d, kod_repo)))

    satirlar, i2c, spi = [], {}, {}
    for m in d["moduller"]:
        sinyal_pinleri = []
        for tanim, pin, _yon in modul_pinleri(profil, m):
            s = str(tanim.get("sinyal", "dijital")).lower()
            if pin.tip != "gpio":
                continue
            if s in VERI_YOLU_I2C:
                i2c[s] = pin.kod
            elif s in VERI_YOLU_SPI:
                spi[s] = pin.kod
            else:
                sinyal_pinleri.append((s, pin.kod))
        pinler = [k for _s, k in sinyal_pinleri] + ["255", "255"]
        tur = TUR_KODU.get(str(m.get("tur")), "TUR_ELLE")
        satirlar.append((m["id"], m.get("ad", m["id"]), tur, pinler[0], pinler[1], (m.get("i2c") or {}).get("adres", 0)))
        if m is ekran:
            tanimlar["EKRAN_W"], tanimlar["EKRAN_H"] = int(m.get("genislik", 128)), int(m.get("yukseklik", 64))
            font, gw, gh = check_text.ekran_fontu(m)
            tanimlar.update(EKRAN_FONT=font, EKRAN_HARF_W=gw, EKRAN_SATIR_H=gh)
            tanimlar["EKRAN_SURUCU_" + str(m.get("surucu", "ssd1306")).upper()] = 1
            if ekran_turu == 2:
                pm = dict(sinyal_pinleri)
                for s in ("cs", "dc", "rst", "bl"):
                    tanimlar[f"EKRAN_{s.upper()}"] = pm.get(s, "-1")
                tanimlar["EKRAN_SPI_HZ"] = int(m.get("spi_hz", 20_000_000))
                tanimlar["EKRAN_DONUS"] = int(m.get("donus", 0))
    tanimlar["FAB_I2C"] = int(bool(i2c))
    if i2c and not profil["pinler"].get("fixed_i2c"):
        tanimlar["FAB_I2C_SDA"], tanimlar["FAB_I2C_SCL"] = i2c.get("sda", "-1"), i2c.get("scl", "-1")
    if spi and not profil["pinler"].get("fixed_spi"):
        for s in VERI_YOLU_SPI:
            tanimlar[f"FAB_SPI_{s.upper()}"] = spi.get(s, "-1")

    # ── platformio.ini
    pio = profil["platformio"]
    bayraklar = list(pio.get("build_flags", [])) + ["-DCORE_DEBUG_LEVEL=0"]
    if profil["mimari"] == "esp" and (d["kart"].get("usb_cdc")):
        bayraklar += ["-DARDUINO_USB_MODE=1", "-DARDUINO_USB_CDC_ON_BOOT=1"]
    kutuphaneler, suzgec, betikler = [], ["+<*>"], []
    # src dışındaki klasörler yalnızca gerektiğinde derlemeye girer; kütüphaneleri açıkça verilir
    if profil["mimari"] == "esp":
        suzgec.append("+<../esp/>")
        kutuphaneler.append("Preferences")
    if oz["wifi"]:                      # Wi-Fi'sız kartta firmware/ag derlemeye hiç girmez
        suzgec.append("+<../ag/>")
        kutuphaneler += ["WiFi", "WebServer", "DNSServer", "HTTPClient", "WiFiClientSecure", "Update", "LittleFS",
                         "ESPmDNS"]
        kutuphaneler.append("bblanchon/ArduinoJson@^7.2.0")
        betikler.append("pre:scripts/pio_panel.py")
    if ekran_turu == 1:
        kutuphaneler.append("olikraus/U8g2@^2.35.30")
    elif ekran_turu == 2:
        surucu = str(ekran.get("surucu", "st7789")).lower()
        kutuphaneler += ["adafruit/Adafruit GFX Library@^1.11.11", "olikraus/U8g2_for_Adafruit_GFX@^1.8.0",
                         "adafruit/Adafruit ILI9341@^1.6.1" if surucu == "ili9341"
                         else "adafruit/Adafruit ST7735 and ST7789 Library@^1.10.4"]
    ini = ["; ÜRETİLEN DOSYA — elle düzenleme. Kaynak: donanim.yaml + scripts/kartlar.yaml (scripts/uret.py)",
           "[platformio]", "src_dir = firmware/src", "default_envs = fab", "", "[env:fab]",
           f"platform = {pio['platform']}", f"board = {pio['board']}", f"framework = {pio['framework']}",
           "monitor_speed = 115200", *pio.get("ek", []),
           "build_flags = " + " ".join(bayraklar), "build_src_filter = " + " ".join(suzgec)]
    if esptool:
        ini.append("board_build.partitions = firmware/partitions.csv")
        ini.append("board_build.filesystem = littlefs")
        ini.append(f"custom_bootloader_offset = {profil['bootloader_offset']:#x}")
        betikler.append("post:scripts/pio_birlestir.py")
    if kutuphaneler:
        ini += ["lib_deps ="] + [f"  {k}" for k in kutuphaneler]
    if betikler:
        ini += ["extra_scripts ="] + [f"  {b}" for b in betikler]

    return {"profil": profil, "ozellikler": oz, "ad": ad, "surum": surum, "tanimlar": tanimlar, "moduller": satirlar,
            "ini": "\n".join(ini) + "\n", "kutuphaneler": kutuphaneler, "suzgec": suzgec, "esptool": esptool,
            "bolumleme": profil.get("bolumleme") if esptool else None}


def config_h(p: dict) -> str:
    s = ["// ÜRETİLEN DOSYA — elle düzenleme (scripts/uret.py)", "#pragma once"]
    s += [f"#define {k} {v}" for k, v in p["tanimlar"].items()]
    s.append(f"#define FAB_MODUL_SAYISI {len(p['moduller'])}")
    return "\n".join(s) + "\n"


def moduller_inc(p: dict) -> str:
    s = ["// ÜRETİLEN DOSYA — yalnızca testler.cpp içine alınır"]
    for i, (mid, ad, *_r) in enumerate(p["moduller"]):
        s.append(f"static const char M{i}_ID[] PROGMEM = {c_yazi(mid)};")
        s.append(f"static const char M{i}_AD[] PROGMEM = {c_yazi(ad)};")
    s.append("static const FabModul FAB_MODULLER[] PROGMEM = {")
    for i, (_mid, _ad, tur, p1, p2, adres) in enumerate(p["moduller"]):
        s.append(f"  {{M{i}_ID, M{i}_AD, {tur}, {p1}, {p2}, 0x{int(adres):02X}}},")
    if not p["moduller"]:
        s.append("  {nullptr, nullptr, 0, 255, 255, 0},")
    s.append("};")
    return "\n".join(s) + "\n"


def metinler_h(d: dict, p: dict) -> str:
    s = ["// ÜRETİLEN DOSYA — ekran yazıları (firmware/metinler.yaml); F() ile flash'ta tutulur", "#pragma once"]
    s += [f"#define METIN_{k.upper()} {c_yazi(v)}" for k, v in check_text.metinler(d, p["surum"]).items()]
    return "\n".join(s) + "\n"


def yaz(d: dict, kod_repo: str, kok: Path = KOK) -> dict:
    p = plan(d, kod_repo)
    hedef = kok / "firmware" / "src" / "uretilen"
    hedef.mkdir(parents=True, exist_ok=True)
    (hedef / "config.h").write_text(config_h(p), encoding="utf-8", newline="\n")
    (hedef / "moduller.inc").write_text(moduller_inc(p), encoding="utf-8", newline="\n")
    (hedef / "metinler.h").write_text(metinler_h(d, p), encoding="utf-8", newline="\n")
    (kok / "platformio.ini").write_text(p["ini"], encoding="utf-8", newline="\n")
    if p["bolumleme"]:
        shutil.copyfile(KOK / "firmware" / "partitions" / p["bolumleme"], kok / "firmware" / "partitions.csv")
    return p


def main(argv=None):
    a = argparse.ArgumentParser()
    a.add_argument("donanim", nargs="?")
    a.add_argument("--repo", default="kullanici/repo")
    n = a.parse_args(argv)
    try:
        p = yaz(donanim_oku(n.donanim), n.repo)
    except FabrikaHatasi as e:
        print(f"HATA: {e}")
        return 1
    oz = p["ozellikler"]
    print(f"Üretildi: {p['ad']} v{p['surum']} · {p['profil']['ad']} · Wi-Fi={'var' if oz['wifi'] else 'yok'} "
          f"OTA={'var' if oz['ota'] else 'yok'} ekran={'var' if oz['ekran'] else 'yok'} · {len(p['moduller'])} modül")
    return 0


if __name__ == "__main__":
    sys.exit(main())
