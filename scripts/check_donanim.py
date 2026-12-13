#!/usr/bin/env python3
"""donanim.yaml denetimi. Kurallar kart profilinden (kartlar.yaml) okunur.
Kullanım: python scripts/check_donanim.py [donanim.yaml]   → hata varsa 1 ile çıkar."""
from __future__ import annotations

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ortak import (FabrikaHatasi, MOTOR_TURLERI, VERI_YOLU_I2C, VERI_YOLU_SPI, donanim_oku, kart_profili,
                   modul_pinleri, pin_coz, pin_coz_guvenli, pin_listesi)


def denetle(d: dict):
    """(hatalar, uyarilar) döndürür. Kart reddedilirse tek hata döner."""
    hatalar, uyarilar = [], []
    try:
        profil = kart_profili((d.get("kart") or {}).get("model"))
    except FabrikaHatasi as e:
        return [str(e)], []

    ad = (d.get("proje") or {}).get("kisa_ad", "")
    if not re.fullmatch(r"[A-Za-z][A-Za-z0-9]{1,30}", ad or ""):
        hatalar.append(f"proje.kisa_ad harf/rakamdan oluşmalı (boşluksuz, Türkçe karaktersiz): {ad!r}")

    if profil["destek"] == "deneysel":
        uyarilar.append(f"{profil['ad']}: DENEYSEL kart. Yalnızca USB; Wi-Fi/OTA üretilmez, kartta denenmedi.")

    # ── İstenen özellik kartta var mı
    y, o = profil["yetenekler"], d.get("ozellikler", {})
    adlar = {"wifi": "Wi-Fi", "ble": "BLE", "klasik_bt": "klasik Bluetooth", "ota": "kablosuz güncelleme (OTA)"}
    for k, yazi in adlar.items():
        if o.get(k) and not y.get(k):
            ek = " (deneysel kartta ilk aşamada kapalı)" if profil["destek"] == "deneysel" else ""
            hatalar.append(f"{profil['ad']} kartında {yazi} yok{ek}. Wi-Fi gerekiyorsa esp32, esp32s3 ya da esp32c3 seç.")
    if o.get("panel") and not y.get("wifi"):
        hatalar.append(f"{profil['ad']} kartında web paneli üretilemez (Wi-Fi yok).")
    if (o.get("ota") or o.get("panel")) and y.get("wifi") and not o.get("wifi"):
        hatalar.append("ozellikler.ota / panel için ozellikler.wifi: true olmalı.")

    kv = float(profil["mantik_voltaji"])
    wifi_acik = bool(o.get("wifi")) and y.get("wifi")
    yasak = {
        "strapping": "açılış (strapping) pini", "usb": "USB pini", "psram": "PSRAM'e ayrılmış pin",
        "seri": "seri port (USB yükleme) pini",
    }
    kullanim = {}        # pin anahtarı -> (modül id, sinyal)
    i2c_yol, spi_yol = {}, {}
    i2c_adres, cs_pin, idler = {}, {}, set()

    for m in d["moduller"]:
        mid = m.get("id", "?")
        if mid in idler or not re.fullmatch(r"[a-z][a-z0-9_]{0,11}", str(mid)):
            hatalar.append(f"Modül id'si benzersiz, küçük harfli ve en çok 12 karakter olmalı: {mid!r}")
        idler.add(mid)
        tur = str(m.get("tur", "")).lower()
        mv = float(m.get("mantik_voltaji", kv))
        muaf = bool(m.get("dayanikli_5v"))
        try:
            pinler = modul_pinleri(profil, m)
        except FabrikaHatasi as e:
            hatalar.append(f"{mid}: {e}")
            continue

        # Motor/servo kartın 5V pininden beslenemez
        guc5 = any(p.tip == "guc" and p.anahtar in ("5V", "VIN", "VBUS") for _t, p, _y in pinler)
        if tur in MOTOR_TURLERI and (m.get("besleme") == "kart_5v" or (guc5 and m.get("besleme") != "harici")):
            hatalar.append(f"{mid}: motor/servo kartın 5V pininden beslenemez; ayrı besleme kullan "
                           f"(besleme: harici, GND'ler ortak).")

        sinyaller = {str(t.get("sinyal", "dijital")).lower() for t, _p, _y in pinler}
        if set(VERI_YOLU_I2C) & sinyaller:
            adres = (m.get("i2c") or {}).get("adres")
            if adres is None:
                hatalar.append(f"{mid}: I2C modülünde i2c.adres zorunlu.")
            elif adres in i2c_adres:
                hatalar.append(f"I2C adres çakışması: 0x{adres:02X} hem {i2c_adres[adres]} hem {mid} modülünde.")
            else:
                i2c_adres[adres] = mid

        for tanim, pin, yon in pinler:
            sinyal = str(tanim.get("sinyal", "dijital")).lower()
            yer = f"{mid}.{sinyal} → {pin.etiket}"
            if pin.tip == "guc":
                continue
            if pin.tip == "icsp":
                if sinyal not in VERI_YOLU_SPI:
                    hatalar.append(f"{yer}: ICSP başlığı yalnızca SPI (mosi/miso/sck) içindir.")
                continue
            a = pin.anahtar

            # Yasak / ayrılmış pinler
            for alan, yazi in yasak.items():
                liste = pin_listesi(profil, alan)
                if liste and a in liste:
                    hatalar.append(f"{yer}: {yazi}, kullanılamaz.")
            yg = pin_listesi(profil, "yalniz_giris")
            if yg and a in yg and yon != "giris":
                hatalar.append(f"{yer}: bu pin yalnızca giriştir; çıkış (LED, röle, I2C vb.) bağlanamaz.")
            ya = pin_listesi(profil, "yalniz_analog")
            if ya and a in ya and sinyal != "analog":
                hatalar.append(f"{yer}: bu pin yalnızca analog giriştir.")
            if sinyal == "analog":
                analog = profil["pinler"].get("analog")
                if profil["pin_bicimi"] == "gpio" and analog is not None and a not in analog:
                    hatalar.append(f"{yer}: bu pinde analog okuma yok.")
                if profil["pin_bicimi"] == "arduino" and not str(a).startswith("A"):
                    hatalar.append(f"{yer}: analog okuma için A pinlerinden biri gerekir.")
                adc2 = pin_listesi(profil, "adc2")
                if wifi_acik and adc2 and a in adc2:
                    hatalar.append(f"{yer}: Wi-Fi açıkken ADC2 pinlerinden analog okuma yapılamaz; ADC1 pini seç.")
            for ozel in ("pwm", "kesme"):
                if sinyal == ozel:
                    liste = pin_listesi(profil, ozel)
                    if liste is None:
                        uyarilar.append(f"{yer}: bu kartın {ozel} pinleri doğrulanmadı.")
                    elif liste != "hepsi" and a not in liste:
                        hatalar.append(f"{yer}: bu pinde {'PWM' if ozel == 'pwm' else 'kesme'} yok. "
                                       f"Uygun pinler: {', '.join(sorted(map(str, liste), key=_sirala))}")

            # Veri yolları paylaşılır; diğer her şey tekil
            if sinyal in VERI_YOLU_I2C:
                _yol(profil, "fixed_i2c", "I2C", sinyal, pin, yer, i2c_yol, hatalar)
            elif sinyal in VERI_YOLU_SPI:
                _yol(profil, "fixed_spi", "SPI", sinyal, pin, yer, spi_yol, hatalar)
            else:
                if sinyal == "cs":
                    cs_pin[a] = mid
                if a in kullanim:
                    hatalar.append(f"Pin çakışması: {pin.etiket} hem {kullanim[a]} hem {mid}.{sinyal} için kullanılıyor.")
                kullanim[a] = f"{mid}.{sinyal}"

            # Voltaj (çift yönlü)
            if abs(mv - kv) > 0.5 and not muaf:
                don = tanim.get("donusturucu")
                yuksekten_dusuge = (mv > kv and yon in ("giris", "cift")) or (kv > mv and yon in ("cikis", "cift"))
                if don not in ("seviye", "bolucu"):
                    if yuksekten_dusuge:
                        hatalar.append(
                            f"{yer}: kart {kv:g}V, modül {mv:g}V mantık kullanıyor; doğrudan bağlanamaz. "
                            f"Seviye dönüştürücü ya da gerilim bölücü ekle (donusturucu: seviye | bolucu).")
                    else:
                        uyarilar.append(f"{yer}: {min(kv, mv):g}V çıkış {max(kv, mv):g}V girişi sürüyor; "
                                        f"çoğu modülde çalışır, çalışmazsa seviye dönüştürücü ekle.")
                elif don == "bolucu" and yon == "cift":
                    hatalar.append(f"{yer}: çift yönlü hatta (I2C) gerilim bölücü olmaz; donusturucu: seviye kullan.")

    # Veri yolu pinleri başka işte kullanılmış mı
    for ad_, yol in (("I2C", i2c_yol), ("SPI", spi_yol)):
        for sinyal, pin in yol.items():
            if pin.tip == "gpio" and pin.anahtar in kullanim:
                hatalar.append(f"Pin çakışması: {pin.etiket} hem {ad_} {sinyal} hem {kullanim[pin.anahtar]} için kullanılıyor.")
    if len(set(cs_pin)) < sum(1 for m in d["moduller"] for p in m.get("pinler", []) if p.get("sinyal") == "cs"):
        hatalar.append("SPI CS pinleri tekil olmalı: her SPI modülüne ayrı CS pini ver.")

    guc = d.get("guc", {})
    if guc.get("kaynak") == "pil" and not guc.get("ters_koruma"):
        uyarilar.append("Pil kullanılıyor: ters bağlantı koruması (diyot ya da P-MOSFET) önerilir; ilk çalıştırma USB'den.")
    return hatalar, uyarilar


def _yol(profil, alan, ad, sinyal, pin, yer, yol, hatalar):
    sabit = profil["pinler"].get(alan)
    if sabit and sinyal in sabit:
        beklenen = sabit[sinyal]
        if str(beklenen).upper() == "ICSP":
            if pin.tip != "icsp":
                hatalar.append(f"{yer}: bu kartta SPI yalnızca ICSP başlığındadır (kart_pini: ICSP).")
        elif pin.tip != "gpio" or pin.anahtar != pin_coz_guvenli(profil, beklenen):
            hatalar.append(f"{yer}: bu kartta {ad} {sinyal.upper()} pini sabittir: {beklenen}. Başka pine bağlanamaz.")
    if sinyal in yol and yol[sinyal].anahtar != pin.anahtar:
        hatalar.append(f"{yer}: {ad} {sinyal.upper()} hattı tüm modüllerde aynı pin olmalı ({yol[sinyal].etiket}).")
    yol.setdefault(sinyal, pin)


def _sirala(s):
    m = re.match(r"([A-Z]*)(\d+)", str(s))
    return (m.group(1), int(m.group(2))) if m else (str(s), 0)


def main(argv=None):
    argv = argv if argv is not None else sys.argv[1:]
    try:
        d = donanim_oku(argv[0] if argv else None)
    except FabrikaHatasi as e:
        print(f"HATA: {e}")
        return 1
    hatalar, uyarilar = denetle(d)
    for u in uyarilar:
        print(f"UYARI: {u}")
    for h in hatalar:
        print(f"HATA: {h}")
    print(f"Donanım denetimi: {len(hatalar)} hata, {len(uyarilar)} uyarı.")
    return 1 if hatalar else 0


if __name__ == "__main__":
    sys.exit(main())
