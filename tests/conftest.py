import sys
from pathlib import Path

import pytest

KOK = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(KOK / "scripts"))
sys.path.insert(0, str(KOK / "windows" / "app"))


def modul_yap(mid, tur, pinler, **ek):
    return {"id": mid, "ad": mid, "tur": tur, "pinler": pinler, **ek}


def donanim_yap(model, moduller, **ozellik):
    return {"sablon": False, "proje": {"ad": "Deneme", "kisa_ad": "Deneme"}, "kart": {"model": model},
            "ozellikler": ozellik, "guc": {"kaynak": "usb"}, "moduller": moduller, "parcalar": []}


def oled(sda, scl, **ek):
    return modul_yap("ekran", "ekran_oled", [{"sinyal": "sda", "kart_pini": sda}, {"sinyal": "scl", "kart_pini": scl}],
                     i2c={"adres": 0x3C}, genislik=128, yukseklik=64, surucu="ssd1306", **ek)


@pytest.fixture
def ekranli_s3():
    return donanim_yap("esp32s3-n16r8", [modul_yap("led1", "led", [{"sinyal": "dijital", "kart_pini": 4}]), oled(8, 9)],
                       wifi=True, panel=True, ota=True)


@pytest.fixture
def uno_led():
    return donanim_yap("uno", [modul_yap("led1", "led", [{"sinyal": "dijital", "kart_pini": "D8"}]),
                               modul_yap("dugme1", "dugme", [{"sinyal": "dijital", "kart_pini": "D2"}])])
