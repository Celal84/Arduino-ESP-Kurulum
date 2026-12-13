"""Faz 2: firmware üretimi ve kaynak kod incelemesi."""
import re

from conftest import KOK, donanim_yap as D, modul_yap as M

import pio_panel
import topla
import uret
from ortak import donanim_oku, kartlar, partitions_oku

SRC = KOK / "firmware" / "src"


def yorumsuz(yol):
    s = yol.read_text(encoding="utf-8")
    s = re.sub(r"/\*.*?\*/", "", s, flags=re.S)
    return re.sub(r"//[^\n]*", "", s)


def test_uno_wifi_ota_parcalari_uretilmez(uno_led):
    p = uret.plan(uno_led)
    assert p["suzgec"] == ["+<*>"] and p["kutuphaneler"] == []
    assert "pio_panel" not in p["ini"] and "pio_birlestir" not in p["ini"] and "partitions" not in p["ini"]
    c = uret.config_h(p)
    assert "#define FAB_WIFI 0" in c and "#define FAB_OTA 0" in c and "#define FAB_EEPROM 1" in c
    assert "FAB_MANIFEST_URL" not in c and "FAB_AP_ADI" not in c
    assert "board = uno" in p["ini"]


def test_s3_wifi_parcalari_uretilir(ekranli_s3):
    p = uret.plan(ekranli_s3, "Celal84/Deneme")
    assert p["suzgec"] == ["+<*>", "+<../esp/>", "+<../ag/>"] and "pre:scripts/pio_panel.py" in p["ini"]
    c = uret.config_h(p)
    assert "#define FAB_WIFI 1" in c and "#define FAB_PSRAM 1" in c
    assert "https://github.com/Celal84/Deneme/releases/latest/download/manifest.json" in c
    assert "custom_bootloader_offset = 0x0" in p["ini"] and "-DBOARD_HAS_PSRAM" in p["ini"]
    assert "EKRAN_FONT u8g2_font_6x13_te" in c


def test_deneysel_kartta_wifi_uretilmez():
    p = uret.plan(D("esp32c6", []))
    assert p["suzgec"] == ["+<*>", "+<../esp/>"] and "WiFi" not in p["kutuphaneler"] and p["esptool"]


def test_cekirdek_kodda_string_ve_arduinojson_yok():
    """AVR'de derlenen her dosya (ag/ dışı): String sınıfı ve ArduinoJson yasak; sabit tampon + F()."""
    dosyalar = [f for f in SRC.rglob("*") if f.suffix in (".cpp", ".h") and "uretilen" not in f.parts]
    assert len(dosyalar) >= 6
    for f in dosyalar:
        s = yorumsuz(f)
        assert not re.search(r"\bString\b", s), f.name
        assert "ArduinoJson" not in s, f.name
    assert 'F("' in yorumsuz(SRC / "seri_menu.cpp") and "char tampon[33]" in yorumsuz(SRC / "seri_menu.cpp")


def test_seri_protokol_komutlari():
    s = yorumsuz(SRC / "seri_menu.cpp")
    for k in ('"VER"', '"LIST"', '"TEST"', '"LOG"', "OK:VER ", "OK:LIST ", "OK:TEST ", "ERR:TEST ", "ERR:KOMUT"):
        assert k in s
    assert "OK:LOG " in yorumsuz(SRC / "gunluk.cpp")


def test_panel_firmware_icine_gomulu_ve_littlefs_bagimsiz(tmp_path):
    html = pio_panel.tek_dosya(KOK)
    assert "<link" not in html and "src=" not in html          # tek dosya: CSS ve JS içeride
    assert "font-face" not in html                              # panelde yazı tipi gömülmez
    panel = yorumsuz(KOK / "firmware" / "ag" / "panel.cpp")
    assert "PANEL_GZ" in panel and "Content-Encoding" in panel and "LittleFS" not in panel
    assert "serveStatic" not in panel


def test_ota_kod_incelemesi():
    s = yorumsuz(KOK / "firmware" / "ag" / "ota.cpp")
    assert "setCACertBundle" in s and "_binary_x509_crt_bundle_start" in s       # yerleşik kök sertifika paketi
    assert "setCACert(" not in s and "setInsecure" not in s                        # tek sertifika / doğrulamasız yok
    assert s.count("HTTPC_STRICT_FOLLOW_REDIRECTS") == 2
    assert "mbedtls_sha256_update" in s and "Update.abort()" in s
    assert s.index("strcasecmp(hesaplanan, ozet)") < s.index("Update.end(true)")   # önce özet, sonra geçerli say
    assert "xTaskCreate(gorev" in s                                                # indirme ayrı görevde
    assert "esp_ota_mark_app_valid_cancel_rollback" in s and "verifyRollbackLater" in s
    assert '"blocked"' in s
    panel = yorumsuz(KOK / "firmware" / "ag" / "panel.cpp")
    assert "indir()" not in panel and "ota_indir_iste()" in panel                  # istek yalnızca bayrak kaldırır


def test_bolumleme_tablolari():
    boyut = {"fab_4MB.csv": 4, "fab_8MB.csv": 8, "fab_16MB.csv": 16}
    for ad, mb in boyut.items():
        b = partitions_oku(KOK / "firmware" / "partitions" / ad)
        assert set(b) == {"nvs", "otadata", "app0", "app1", "spiffs", "coredump"}
        assert b["otadata"][0] == 0xE000 and b["app0"][0] == 0x10000 and b["nvs"][0] == 0x9000
        sirali = sorted(b.values())
        for (o1, s1), (o2, _s2) in zip(sirali, sirali[1:]):
            assert o1 + s1 <= o2, ad
        assert sirali[-1][0] + sirali[-1][1] <= mb * 1024 * 1024
        assert b["app0"][1] == b["app1"][1]
    for kid, p in kartlar()["kartlar"].items():
        if p["yukleme"]["yontem"] == "esptool":
            assert boyut[p["bolumleme"]] * 1024 <= p["flash_kb"], kid


def test_ustveri():
    u = topla.ustveri(donanim_oku(KOK / "tests" / "ornekler" / "smoke-s3.yaml"), "Celal84/X")
    assert u["otadata_offset"] == "0xe000" and u["app0_offset"] == "0x10000" and u["factory_flash_offset"] == "0x0"
    assert u["dosyalar"] == {"yazilim": "SmokeS3_v0.1.0.bin", "factory": "SmokeS3_v0.1.0_factory.bin", "boot_app0": "boot_app0.bin"}
    u = topla.ustveri(donanim_oku(KOK / "tests" / "ornekler" / "smoke-uno.yaml"), "Celal84/X")
    assert u["dosyalar"] == {"yazilim": "SmokeUno_v0.1.0.hex"} and "otadata_offset" not in u and u["ap_adi"] == ""


def test_tft_yalniz_esp():
    import pytest
    from ortak import FabrikaHatasi
    tft = M("ekran", "ekran_tft", [{"sinyal": "cs", "kart_pini": "D10"}], surucu="st7789", genislik=240, yukseklik=320)
    with pytest.raises(FabrikaHatasi):
        uret.plan(D("uno", [tft]))
