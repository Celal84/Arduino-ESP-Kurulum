"""Faz 1: donanım denetimi — sahte donanim.yaml'larla."""
import pytest
from conftest import KOK, donanim_yap as D, modul_yap as M, oled

import check_donanim
import check_size
import check_text
from ortak import FabrikaHatasi, donanim_oku, kart_profili, kartlar, parca_listesi, pin_coz


def hatalar(d):
    return "\n".join(check_donanim.denetle(d)[0])


def test_ornekler_temiz():
    for yol in [KOK / "donanim.yaml", *sorted((KOK / "tests" / "ornekler").glob("*.yaml"))]:
        assert check_donanim.denetle(donanim_oku(yol))[0] == [], yol.name


def test_ekranli_s3_temiz_ve_yazilar_sigiyor(ekranli_s3):
    assert hatalar(ekranli_s3) == ""
    assert check_text.denetle(ekranli_s3) == []


def test_check_text_tasma_ve_karakter(ekranli_s3):
    ekranli_s3["proje"]["ad"] = "Çok Uzun Bir Proje Adı Ekrana Sığmaz"
    assert any("sığmıyor" in h for h in check_text.denetle(ekranli_s3))
    ekranli_s3["proje"]["ad"] = "Robot 🤖"
    assert any("fontta olmayan" in h for h in check_text.denetle(ekranli_s3))
    ekranli_s3["proje"]["ad"] = "Çğşıİöü Işık"
    assert check_text.denetle(ekranli_s3) == []


def test_hatali_s3_adc2_psram_ve_5v_modul():
    d = D("esp32s3-n16r8", [
        M("pot", "analog", [{"sinyal": "analog", "kart_pini": 12}]),                    # ADC2 + Wi-Fi
        M("led1", "led", [{"sinyal": "dijital", "kart_pini": 36}]),                     # PSRAM pini
        M("mesafe", "hcsr04", [{"sinyal": "trig", "kart_pini": 5}, {"sinyal": "echo", "kart_pini": 6}],
          mantik_voltaji=5),                                                            # 5V çıkış doğrudan pine
    ], wifi=True)
    h = hatalar(d)
    assert "ADC2" in h and "PSRAM" in h
    assert "mesafe.echo" in h and "doğrudan bağlanamaz" in h
    assert "mesafe.trig" not in h          # 3V3 çıkış → 5V giriş yalnızca uyarıdır
    d["moduller"][2]["pinler"][1]["donusturucu"] = "bolucu"
    assert "mesafe.echo" not in hatalar(d)
    assert any("Gerilim bölücü" in p["ad"] for p in parca_listesi(d, kart_profili("esp32s3-n16r8")))


def test_hatali_klasik_esp32_gpio34_led():
    h = hatalar(D("esp32", [M("led1", "led", [{"sinyal": "dijital", "kart_pini": 34}])]))
    assert "yalnızca giriş" in h
    assert hatalar(D("esp32", [M("dugme1", "dugme", [{"sinyal": "dijital", "kart_pini": 34}])])) == ""


def test_hatali_uno():
    d = D("uno", [
        M("led1", "led", [{"sinyal": "dijital", "kart_pini": "D1"}]),                  # seri port pini
        M("dugme1", "dugme", [{"sinyal": "dijital", "kart_pini": 0}]),
        oled("D4", "D5"),                                                               # I2C sabit: A4/A5
        M("sensor", "i2c", [{"sinyal": "sda", "kart_pini": "A4"}, {"sinyal": "scl", "kart_pini": "A5"}],
          i2c={"adres": 0x76}, mantik_voltaji=3.3),                                     # dönüştürücüsüz 3V3 modül
    ])
    h = hatalar(d)
    assert h.count("seri port") == 2
    assert "I2C SDA pini sabittir: A4" in h and "I2C SCL pini sabittir: A5" in h
    assert "sensor.sda" in h and "kart 5V, modül 3.3V" in h


def test_5v_dayanikli_modul_alarm_vermez():
    d = D("uno", [M("sensor", "i2c", [{"sinyal": "sda", "kart_pini": "A4"}, {"sinyal": "scl", "kart_pini": "A5"}],
                    i2c={"adres": 0x76}, mantik_voltaji=3.3, dayanikli_5v=True)])
    assert check_donanim.denetle(d) == ([], [])


def test_i2c_paylasilir_adres_cakismaz_spi_cs_tekil():
    iki = [oled(8, 9), M("sensor", "i2c", [{"sinyal": "sda", "kart_pini": 8}, {"sinyal": "scl", "kart_pini": 9}],
                         i2c={"adres": 0x76})]
    assert hatalar(D("esp32s3", iki)) == ""
    iki[1]["i2c"]["adres"] = 0x3C
    assert "I2C adres çakışması" in hatalar(D("esp32s3", iki))
    spi = lambda mid, cs: M(mid, "spi", [{"sinyal": "mosi", "kart_pini": 11}, {"sinyal": "sck", "kart_pini": 12},
                                         {"sinyal": "cs", "kart_pini": cs}])
    assert hatalar(D("esp32s3", [spi("a", 10), spi("b", 14)])) == ""
    assert "Pin çakışması" in hatalar(D("esp32s3", [spi("a", 10), spi("b", 10)]))
    assert "Pin çakışması" in hatalar(D("esp32s3", [M("l1", "led", [{"sinyal": "dijital", "kart_pini": 4}]),
                                                    M("l2", "led", [{"sinyal": "dijital", "kart_pini": 4}])]))


def test_sabit_spi_ve_leonardo_icsp():
    assert "SPI MOSI pini sabittir" in hatalar(D("uno", [M("sd", "spi", [{"sinyal": "mosi", "kart_pini": "D7"}])]))
    assert "ICSP" in hatalar(D("leonardo", [M("sd", "spi", [{"sinyal": "mosi", "kart_pini": "D11"}])]))
    assert hatalar(D("leonardo", [M("sd", "spi", [{"sinyal": "mosi", "kart_pini": "ICSP"}])])) == ""


def test_nano_a6_yalniz_analog_pwm_kesme():
    assert "yalnızca analog" in hatalar(D("nano", [M("l", "led", [{"sinyal": "dijital", "kart_pini": "A6"}])]))
    assert hatalar(D("nano", [M("p", "analog", [{"sinyal": "analog", "kart_pini": "A6"}])])) == ""
    assert "PWM yok" in hatalar(D("uno", [M("l", "led", [{"sinyal": "pwm", "kart_pini": "D4"}])]))
    assert "kesme yok" in hatalar(D("uno", [M("b", "dugme", [{"sinyal": "kesme", "kart_pini": "D4"}])]))


def test_motor_kartin_5v_pininden_beslenemez():
    servo = M("servo1", "servo", [{"sinyal": "pwm", "kart_pini": "D9"}, {"sinyal": "guc", "kart_pini": "5V"}])
    assert "ayrı besleme" in hatalar(D("uno", [servo]))
    servo["besleme"] = "harici"
    servo["pinler"].pop()
    assert hatalar(D("uno", [servo])) == ""


def test_ozellik_kartta_yoksa_hata():
    assert "Wi-Fi yok" in hatalar(D("uno", [], wifi=True))
    assert "klasik Bluetooth yok" in hatalar(D("esp32s3", [], klasik_bt=True))
    assert hatalar(D("esp32", [], klasik_bt=True, wifi=True)) == ""
    assert "deneysel" in hatalar(D("esp32c6", [], wifi=True))


@pytest.mark.parametrize("model", ["esp8266", "esp32-h2", "ESP32-P4", "raspberry pi 4", "stm32"])
def test_destek_disi_kart_reddedilir(model):
    h, _ = check_donanim.denetle(D(model, []))
    assert len(h) == 1 and ("Destek dışı" in h[0] or "profillerde yok" in h[0])
    with pytest.raises(FabrikaHatasi):
        kart_profili(model)


def test_profiller_tutarli():
    k = kartlar()["kartlar"]
    tam = {i for i, p in k.items() if p["destek"] == "tam"}
    assert {"esp32", "esp32s2", "esp32s3", "esp32c3", "uno", "nano", "nano-eski", "mega", "leonardo", "micro"} <= tam
    for i, p in k.items():
        assert p["max_ram_pct"] == (75 if p["mimari"] == "avr" else 85), i
        assert p["yukleme"]["yontem"] in ("esptool", "avrdude", "bossac", "dfu-util"), i
        if p["yukleme"]["yontem"] == "esptool":
            assert p["factory_flash_offset"] == 0x0, i                       # factory her ESP'de 0x0
            assert p["bootloader_offset"] == (0x1000 if p["cip"] in ("esp32", "esp32s2") else 0x0), i
        if p["destek"] == "deneysel":
            assert not p["yetenekler"]["wifi"] and not p["yetenekler"]["ota"], i
    assert k["uno"]["pinler"]["fixed_i2c"] == {"sda": "A4", "scl": "A5"}
    assert k["mega"]["pinler"]["fixed_i2c"] == {"sda": "D20", "scl": "D21"}
    assert k["leonardo"]["pinler"]["fixed_i2c"] == {"sda": "D2", "scl": "D3"}
    assert k["leonardo"]["yukleme"]["reset_1200bps"] and not k["uno"]["yukleme"]["reset_1200bps"]


def test_pin_cozumleme():
    uno, s3 = kart_profili("uno"), kart_profili("esp32s3")
    assert pin_coz(uno, "A4").anahtar == pin_coz(uno, 18).anahtar == "A4"
    assert pin_coz(uno, "d4").kod == "4" and pin_coz(uno, "A0").kod == "A0"
    assert pin_coz(s3, "GPIO4").anahtar == 4
    assert pin_coz(kart_profili("nano-esp32"), "D4").kod == "D4"
    with pytest.raises(FabrikaHatasi):
        pin_coz(s3, 27)          # flash pini
    with pytest.raises(FabrikaHatasi):
        pin_coz(uno, "D14" if False else "A9")


def test_boyut_denetimi():
    log = ("RAM:   [========  ]  80.1% (used 1640 bytes from 2048 bytes)\n"
           "Flash: [====      ]  40.0% (used 12902 bytes from 32256 bytes)\n")
    h, _ = check_size.denetle(log, kart_profili("uno"))
    assert len(h) == 1 and "%75" in h[0]
    assert check_size.denetle(log, kart_profili("esp32"))[0] == []
