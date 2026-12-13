"""Ortak yardımcılar: donanim.yaml + kartlar.yaml okuma, pin çözümleme, sürüm, parça listesi.
Kart bilgisi yalnızca kartlar.yaml'dan gelir; buraya kart sabiti gömülmez."""
from __future__ import annotations

import difflib
import math
import re
from dataclasses import dataclass
from pathlib import Path

import yaml

KOK = Path(__file__).resolve().parent.parent
KARTLAR_YOLU = Path(__file__).resolve().parent / "kartlar.yaml"

GUC_PINLERI = {"5V", "3V3", "3.3V", "GND", "VIN", "VBUS", "VCC", "BAT"}
VERI_YOLU_I2C = ("sda", "scl")
VERI_YOLU_SPI = ("mosi", "miso", "sck")
MOTOR_TURLERI = {"servo", "motor", "dc_motor", "step_motor"}
VARSAYILAN_YON = {
    "sda": "cift", "scl": "cift", "mosi": "cikis", "sck": "cikis", "cs": "cikis", "trig": "cikis",
    "pwm": "cikis", "dc": "cikis", "rst": "cikis", "bl": "cikis", "miso": "giris", "echo": "giris", "analog": "giris", "kesme": "giris",
}
TUR_YONU = {"led": "cikis", "buzzer": "cikis", "role": "cikis", "dijital_cikis": "cikis", "servo": "cikis",
            "motor": "cikis", "dugme": "giris", "dijital_giris": "giris"}
RENKLER = {  # kablo rengi -> şema rengi
    "kirmizi": "#e5372a", "siyah": "#1c1c1e", "sari": "#f2b90f", "yesil": "#2fa84f", "mavi": "#2a7de1",
    "turuncu": "#f08a24", "mor": "#8e44ad", "beyaz": "#b8bcc4", "gri": "#8e8e93", "kahverengi": "#8b5a2b",
    "pembe": "#e84d8a",
}
RENK_ADI = {"kirmizi": "kırmızı", "siyah": "siyah", "sari": "sarı", "yesil": "yeşil", "mavi": "mavi",
            "turuncu": "turuncu", "mor": "mor", "beyaz": "beyaz", "gri": "gri", "kahverengi": "kahverengi",
            "pembe": "pembe"}


class FabrikaHatasi(Exception):
    """Kullanıcıya Türkçe gösterilecek hata."""


def yaml_oku(yol):
    with open(yol, encoding="utf-8") as f:
        return yaml.safe_load(f)


_kartlar_onbellek = None


def kartlar():
    global _kartlar_onbellek
    if _kartlar_onbellek is None:
        _kartlar_onbellek = yaml_oku(KARTLAR_YOLU)
    return _kartlar_onbellek


def kart_profili(model: str) -> dict:
    """Profili döndürür. Destek dışı ya da bilinmeyen kartta nedenini ve en yakın kartı söyleyen hata fırlatır."""
    veri = kartlar()
    m = str(model or "").strip().lower()
    if m in veri["kartlar"]:
        p = dict(veri["kartlar"][m])
        p["id"] = m
        return p
    sade = re.sub(r"[^a-z0-9]", "", m)
    for anahtar, neden in veri.get("destek_disi", {}).items():
        if sade.startswith(anahtar) or anahtar in sade:
            raise FabrikaHatasi(f"Destek dışı kart: {model}. {neden}")
    yakin = difflib.get_close_matches(m, list(veri["kartlar"]), n=1, cutoff=0.3)
    oneri = f" En yakın desteklenen kart: {yakin[0]}." if yakin else ""
    raise FabrikaHatasi(f"Kart profillerde yok: {model}.{oneri} Desteklenenler: {', '.join(veri['kartlar'])}")


@dataclass(frozen=True)
class Pin:
    tip: str          # gpio | guc | icsp
    anahtar: object   # çakışma denetimi için benzersiz anahtar (ESP: int, Arduino: "D4"/"A0")
    kod: str          # C kodundaki karşılığı
    etiket: str       # kartın üstünde yazan ad


def pin_coz(profil: dict, deger) -> Pin:
    ham = str(deger).strip().upper()
    if ham in GUC_PINLERI:
        return Pin("guc", ham, "", "3V3" if ham == "3.3V" else ham)
    if ham.startswith("ICSP"):
        return Pin("icsp", "ICSP", "", "ICSP")
    pl = profil["pinler"]
    if profil["pin_bicimi"] == "gpio":
        m = re.fullmatch(r"(?:GPIO|IO|G)?\s*(\d+)", ham)
        if not m:
            raise FabrikaHatasi(f"Pin anlaşılamadı: {deger} (örnek: 4 ya da GPIO4)")
        n = int(m.group(1))
        if n not in pl["gecerli"]:
            neden = "flash belleğe ayrılmış" if n in pl.get("flash", []) else "bu kartta yok"
            raise FabrikaHatasi(f"GPIO{n} kullanılamaz: {neden}.")
        return Pin("gpio", n, str(n), f"GPIO{n}")
    m = re.fullmatch(r"([DA])?\s*(\d+)", ham)
    if not m:
        raise FabrikaHatasi(f"Pin anlaşılamadı: {deger} (örnek: D4 ya da A0)")
    harf, n = m.group(1), int(m.group(2))
    taban, ds, as_ = pl["analog_taban"], pl["dijital_sayisi"], pl["analog_sayisi"]
    if harf is None or harf == "D":
        if n >= taban and n < taban + as_:
            harf, n = "A", n - taban
        else:
            harf = "D"
    if harf == "D" and n >= ds or harf == "A" and n >= as_:
        raise FabrikaHatasi(f"{harf}{n} bu kartta yok.")
    etiket = f"{harf}{n}"
    kod = etiket if (harf == "A" or profil.get("d_kodu") == "ad") else str(n)
    return Pin("gpio", etiket, kod, etiket)


def pin_listesi(profil: dict, alan: str):
    """Profildeki pin listesini anahtar kümesi olarak verir. None = doğrulanmadı (kural atlanır), 'hepsi' = sınırsız."""
    deger = profil["pinler"].get(alan)
    if deger is None or deger == "hepsi":
        return deger
    return {pin_coz_guvenli(profil, d) for d in deger}


def pin_coz_guvenli(profil, d):
    if profil["pin_bicimi"] == "gpio":
        return int(d)
    return str(d).upper()


def surum_oku(kok: Path = KOK):
    """version dosyası: Ad_vX.Y.Z -> (Ad, 'X.Y.Z')"""
    ham = (Path(kok) / "version").read_text(encoding="utf-8").strip()
    m = re.fullmatch(r"([A-Za-z0-9]+)_v(\d+\.\d+\.\d+)", ham)
    if not m:
        raise FabrikaHatasi(f"version dosyası 'Ad_vX.Y.Z' biçiminde olmalı, bulunan: {ham!r}")
    return m.group(1), m.group(2)


def surum_tuple(s: str):
    return tuple(int(x) for x in re.findall(r"\d+", s)[:3])


def donanim_oku(yol=None) -> dict:
    yol = Path(yol) if yol else KOK / "donanim.yaml"
    if not yol.exists():
        raise FabrikaHatasi(f"{yol.name} bulunamadı.")
    d = yaml_oku(yol) or {}
    d.setdefault("moduller", [])
    d.setdefault("ozellikler", {})
    d.setdefault("parcalar", [])
    d.setdefault("guc", {})
    return d


def etkin_ozellikler(d: dict, profil: dict) -> dict:
    """İstenen ve kartın desteklediği özelliklerin kesişimi (v0.1.0 kapsamı buradan çıkar)."""
    y, o = profil["yetenekler"], d.get("ozellikler", {})
    wifi = bool(o.get("wifi")) and y["wifi"]
    return {
        "wifi": wifi,
        "ota": wifi and bool(o.get("ota", True)) and y["ota"],
        "panel": wifi and bool(o.get("panel", True)),
        "ble": bool(o.get("ble")) and y["ble"],
        "klasik_bt": bool(o.get("klasik_bt")) and y["klasik_bt"],
        "psram": y["psram"],
        "ekran": next((m for m in d["moduller"] if str(m.get("tur", "")).startswith("ekran")), None),
    }


def modul_pinleri(profil: dict, modul: dict):
    """[(pin_tanımı, Pin, yön)] — yön: cikis (kart→modül) | giris (modül→kart) | cift"""
    sonuc = []
    for p in modul.get("pinler", []):
        pin = pin_coz(profil, p["kart_pini"])
        sinyal = str(p.get("sinyal", "dijital")).lower()
        yon = p.get("yon") or VARSAYILAN_YON.get(sinyal) or TUR_YONU.get(modul.get("tur"), "cift")
        sonuc.append((p, pin, yon))
    return sonuc


def parca_listesi(d: dict, profil: dict):
    """Sipariş listesi: kart + modüller + ek parçalar + (gerekiyorsa) kendiliğinden eklenen dönüştürücüler."""
    liste = [{"ad": profil["ad"], "adet": 1, "not": "", "lehim": False}]
    seviye = bolucu = 0
    for m in d["moduller"]:
        liste.append({"ad": m.get("ad", m["id"]), "adet": m.get("adet", 1), "not": m.get("not", ""),
                      "lehim": bool(m.get("lehim"))})
        for p in m.get("pinler", []):
            seviye += p.get("donusturucu") == "seviye"
            bolucu += p.get("donusturucu") == "bolucu"
    adlar = " ".join(str(x.get("ad", "")).lower() for x in d["parcalar"])
    if seviye and "seviye" not in adlar:
        liste.append({"ad": "Seviye dönüştürücü (3V3 ↔ 5V, 4 kanal)", "adet": math.ceil(seviye / 4),
                      "not": "voltaj uyumu için kendiliğinden eklendi", "lehim": False})
    if bolucu and "bölücü" not in adlar and "bolucu" not in adlar:
        liste.append({"ad": "Gerilim bölücü dirençleri (1 kΩ + 2 kΩ)", "adet": bolucu,
                      "not": "5V sinyali 3V3'e indirmek için kendiliğinden eklendi", "lehim": False})
    for x in d["parcalar"]:
        liste.append({"ad": x["ad"], "adet": x.get("adet", 1), "not": x.get("not", ""), "lehim": bool(x.get("lehim"))})
    return liste


def partitions_oku(yol) -> dict:
    """partitions.csv -> {ad: (offset, boyut)}; offset boşsa sırayla hesaplanır."""
    sonuc, konum = {}, 0x9000
    for satir in Path(yol).read_text(encoding="utf-8").splitlines():
        satir = satir.split("#")[0].strip()
        if not satir:
            continue
        ad, _tip, _alt, ofs, boyut = [x.strip() for x in satir.split(",")][:5]
        b = _sayi(boyut)
        o = _sayi(ofs) if ofs else konum
        sonuc[ad] = (o, b)
        konum = o + b
    return sonuc


def _sayi(s: str) -> int:
    s = s.strip().upper()
    if s.endswith("K"):
        return int(s[:-1]) * 1024
    if s.endswith("M"):
        return int(s[:-1]) * 1024 * 1024
    return int(s, 0)


def yayin_reposu(d: dict, kod_repo: str) -> str:
    r = (d.get("yayin") or {}).get("repo") or "ayni"
    return kod_repo if r == "ayni" else r


def manifest_adresi(yayin_repo: str) -> str:
    return f"https://github.com/{yayin_repo}/releases/latest/download/manifest.json"
