#!/usr/bin/env python3
"""video/senaryo.yaml üretici: donanim.yaml + kart profili → sahne listesi (video ve PDF aynı senaryoyu kullanır).
Bölümler: parçalar → her kablo tek tek → güç ve kutup → Windows uygulamasıyla yükleme → Wi-Fi (varsa) →
donanım testi → güncelleme → sorun giderme. "Dersler" uyarıları burada işlenir."""
from __future__ import annotations

import sys
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ortak import KOK, donanim_oku, etkin_ozellikler, kart_profili, parca_listesi, surum_oku
from sema import UYARI, kablolar

SINYAL_ADI = {"guc": "besleme", "gnd": "toprak", "sda": "veri (SDA)", "scl": "saat (SCL)", "dijital": "sinyal",
              "analog": "analog sinyal", "pwm": "sinyal", "trig": "tetik", "echo": "yankı"}


def senaryo(d: dict, surum: str | None = None) -> dict:
    profil = kart_profili(d["kart"]["model"])
    oz = etkin_ozellikler(d, profil)
    surum = surum or surum_oku()[1]
    ad = d["proje"]["ad"]
    guc = d.get("guc") or {}
    parcalar = parca_listesi(d, profil)
    kb = kablolar(d, profil)
    esptool = profil["yukleme"]["yontem"] == "esptool"
    s = []

    def sahne(bolum, baslik, metin, **gorsel):
        s.append({"bolum": bolum, "baslik": baslik, "metin": " ".join(metin.split()), "gorsel": gorsel})

    sahne("Giriş", ad, f"{ad} projesinin kurulum videosuna hoş geldin. Önce parçaları göreceğiz, sonra kabloları tek tek "
          f"bağlayıp yazılımı bilgisayardan yükleyeceğiz.", tur="kapak", alt=f"Kurulum · v{surum} · {profil['ad']}")

    lehimli = [p["ad"] for p in parcalar if p["lehim"]]
    metin = f"Bu proje için {len(parcalar)} kalem parça gerekiyor. Liste ekranda ve kılavuzda var."
    if lehimli:
        metin += f" Dikkat: şu parçalar lehim ister: {', '.join(lehimli)}. Lehim yapamıyorsan pinli olanını sipariş et."
    sahne("Parçalar", "Parçalar ve sipariş listesi", metin, tur="liste",
          satirlar=[f"{p['adet']} × {p['ad']}" + (" — lehim gerekir" if p["lehim"] else "") + (f" ({p['not']})" if p["not"] else "")
                    for p in parcalar])

    sahne("Bağlantı", "Bağlamadan önce", "Önce kartı hiçbir şey takmadan, yalnızca USB kablosuyla dene. Sonra modülleri "
          "tek tek takıp test edeceğiz. Kabloları takarken kartın bilgisayara bağlı olmadığından emin ol. "
          + UYARI.replace("takın", "tak") + " Şema mantıksaldır; kartın fotoğrafı değildir.", tur="sema")
    for k in kb:
        don = ""
        if k["donusturucu"] == "seviye":
            don = " Bu hat seviye dönüştürücüden geçer; doğrudan bağlama."
        elif k["donusturucu"] == "bolucu":
            don = " Bu hat gerilim bölücüden geçer; doğrudan bağlama, kart zarar görür."
        sahne("Bağlantı", f"{k['modul_adi']}: {k['modul_pini']} → {k['kart_pini']}",
              f"{k['renk_adi'].capitalize()} kabloyu al. {k['modul_adi']} üzerindeki {k['modul_pini']} ucunu, kartta "
              f"{_oku(k['kart_pini'])} yazan pine bağla.{don}", tur="sema", vurgu=k["sira"])
    if any(m.get("tur") == "ekran_tft" for m in d["moduller"]):
        sahne("Bağlantı", "Ekran kabloları", "Ekran kablolarını kısa tut. Uzun jumper kabloda görüntü bozulursa ekran hızı "
              "düşürülür. Arka ışık bir pine bağlı değilse parlaklık ayarlanamaz.", tur="sema")

    guc_metin = "İlk çalıştırmayı her zaman USB kablosuyla yap. "
    satirlar = ["İlk çalıştırma hep USB'den", "Adaptör: en az 5V 2A", "Powerbank düşük akımda kapanabilir"]
    if guc.get("kaynak") == "pil":
        guc_metin += ("Pili en son tak. Takmadan önce artı ve eksi yönünü iki kez denetle; ters takılan pil kartı yakar. "
                      "Ters bağlantı koruması kullanmanı öneririz. ")
        satirlar = ["Pil EN SON takılır", "+ ve − yönünü iki kez denetle: ters pil kartı yakar",
                    "Ters bağlantı koruması (diyot ya da P-MOSFET) önerilir"] + satirlar
    guc_metin += "Adaptör kullanacaksan en az 5 volt 2 amper olsun. Powerbank düşük akımda kendini kapatabilir."
    if any(m.get("tur") in ("servo", "motor") for m in d["moduller"]):
        guc_metin += " Motor ve servoyu kartın 5 volt pininden besleme; ayrı besleme kullan ve toprakları birleştir."
        satirlar.append("Motor/servo: ayrı besleme, GND ortak")
    sahne("Güç", "Güç ve kutup uyarıları", guc_metin, tur="uyari", satirlar=satirlar)

    exe = f"{d['proje']['kisa_ad']}_v{surum}_setup.exe"
    sahne("Yükleme", "Uygulamayı kur ve aç", f"Bilgisayarda {exe} dosyasını indir ve çalıştır; uygulama kurulur ve açılır. "
          "Windows uyarı gösterirse Ek bilgi, sonra Yine de çalıştır de.", tur="ekran", dosya="ana-acik.png")
    sahne("Yükleme", "Kartı tak", "Kartı USB veri kablosuyla bilgisayara tak. Cihaz bölümünde port görünür. Görünmüyorsa "
          "kablon yalnızca şarj kablosu olabilir.", tur="ekran", dosya="cihaz-acik.png")
    yukle = "Yükle satırına bas ve onayla. Yazılım uygulamanın içindedir; internet gerekmez. Çubuk dolana kadar kabloyu çıkarma."
    if esptool:
        yukle += " Bağlanamazsa karttaki BOOT düğmesini basılı tutarak yeniden dene."
    sahne("Yükleme", "Yazılımı yükle", yukle, tur="ekran", dosya="ana-koyu.png")

    if oz["wifi"]:
        ap = f"{d['proje']['kisa_ad']}-Kurulum"
        sahne("Wi-Fi", "Wi-Fi kurulumu", f"Kart açılınca {ap} adında bir ağ yayınlar. Telefonla bu ağa bağlan"
              + (" ya da ekrandaki kodu okut." if oz["ekran"] else " ya da kılavuzdaki kodu okut.")
              + " Açılan sayfada kendi ağını seç ve şifresini yaz. Şifre yalnızca cihazda saklanır.", tur="ekran", dosya="wifi-acik.png")
        sahne("Wi-Fi", "Cihaz paneli", "Kart ağa bağlanınca panelini tarayıcıdan açabilirsin. Panelde güncelleme, donanım testi, "
              "arıza tespiti ve olay günlüğü bulunur.", tur="liste",
              satirlar=[f"Adres: http://{d['proje']['kisa_ad'].lower()}.local", "Güncelleme: yalnızca “Güncelle” düğmesiyle",
                        "Arıza tespiti: yeniden başlama nedeni, bellek, voltaj düşmesi"])

    sahne("Test", "Donanım testi", "Donanım testi sayfasını aç ve modüllere tek tek dokun. Yeşil, çalışıyor demek; kırmızıysa "
          "o modülün kablolarını şemadan yeniden denetle. Düğme testinde beş saniye içinde düğmeye bas.",
          tur="ekran", dosya="test-acik.png")
    sahne("Güncelleme", "Güncelleme", "Uygulama her açılışta yeni sürüm olup olmadığına bakar. Yeni sürüm varsa alttan bir kutu "
          "çıkar: Şimdi yükle ya da Sonra. İstediğin zaman Güncellemeyi denetle satırına da basabilirsin."
          + (" Güncellemede Wi-Fi ayarların korunur." if esptool else ""), tur="ekran", dosya="guncelleme-acik.png")
    sahne("Sorun giderme", "Sorun giderme", "Kart görünmüyorsa önce kabloyu, sonra sürücüyü denetle. Kart sürekli yeniden "
          "başlıyorsa besleme yetersizdir. Ayrıntılar uygulamadaki Sorun giderme sayfasında ve kılavuzda.",
          tur="ekran", dosya="sorun-acik.png")
    return {"proje": ad, "surum": surum, "kart": profil["ad"], "ses": (d.get("video") or {}).get("ses", "tr-TR-EmelNeural"),
            "ayrinti": (d.get("video") or {}).get("ayrinti", "normal"), "sahneler": s}


def _oku(pin: str) -> str:
    """Seslendirmede pin adı: GPIO4 → 'G P I O 4' yerine 'GPIO 4'."""
    import re
    return re.sub(r"([A-Za-z]+)(\d+)", r"\1 \2", pin)


def main(argv=None):
    argv = argv if argv is not None else sys.argv[1:]
    veri = senaryo(donanim_oku(argv[0] if argv else None))
    hedef = Path(argv[1]) if len(argv) > 1 else KOK / "video" / "senaryo.yaml"
    hedef.parent.mkdir(parents=True, exist_ok=True)
    hedef.write_text(yaml.safe_dump(veri, allow_unicode=True, sort_keys=False, width=110), encoding="utf-8")
    print(f"Senaryo: {len(veri['sahneler'])} sahne → {hedef}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
