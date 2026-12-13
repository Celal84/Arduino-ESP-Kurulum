"""Faz 4: Windows uygulaması — seri port kuralları, yükleme komutları, güncelleme denetimi (sahte port/manifest)."""
import hashlib
import json
import threading
import time
import urllib.error
import urllib.request

import pytest
from conftest import KOK

from fab import guncelleme as gun
from fab import yukleyici
from fab.sahte import SahteAg, SahteKart, SahteSurec
from fab.seri import SeriYonetici
from fab.sunucu import Uygulama, sunucu_olustur
from ortak import kartlar

U = json.loads((KOK / "windows" / "app" / "demo" / "ustveri.json").read_text(encoding="utf-8"))
MOD = [{"id": "led1", "ad": "LED"}, {"id": "dugme1", "ad": "Düğme"}]
YAZILIM, BOOT, EXE = b"yeni-yazilim" * 100, b"boot" * 10, b"MZ-yeni-exe"
sha = lambda b: hashlib.sha256(b).hexdigest()  # noqa: E731


def manifest(surum="0.2.0", uyg="0.1.0", **degisen):
    t = "https://x.invalid/"
    m = {"ad": "Sablon", "kart": "esp32s3", "yazilim_surumu": surum, "uygulama_surumu": uyg,
         "notlar": ["Bir", "İki", "Üç"], "otadata_offset": "0xe000", "app0_offset": "0x10000",
         "dosyalar": {"yazilim": {"ad": "y.bin", "url": t + "y.bin", "sha256": sha(YAZILIM)},
                      "boot_app0": {"ad": "boot_app0.bin", "url": t + "boot.bin", "sha256": sha(BOOT)},
                      "uygulama": {"ad": "Sablon_v9.exe", "url": t + "app.exe", "sha256": sha(EXE)}},
         "video_url": t + "video.mp4", "kilavuz_url": t + "kilavuz.pdf"}
    m.update(degisen)
    return m


def kur(tmp_path, m=None, kart_surumu="0.1.0", takili=True, ag=None, **ek):
    kart = SahteKart("Sablon", kart_surumu, "esp32s3", MOD, takili=takili)
    seri = SeriYonetici(True, kart.listele, kart.ac, bekle=lambda s: None)
    if ag is None:
        ag = SahteAg({U["manifest_url"]: m, "https://x.invalid/y.bin": YAZILIM, "https://x.invalid/boot.bin": BOOT,
                      "https://x.invalid/app.exe": EXE} if m else {})
    for ad in U["dosyalar"].values():
        (tmp_path / ad).write_bytes(b"gomulu")
    acilan = []
    surec = SahteSurec(kart, (m or {}).get("yazilim_surumu"))
    uyg = Uygulama(U, tmp_path, seri=seri, manifest_ac=ag, tarayici_ac=lambda a: acilan.append(a) or True,
                   surec_baslat=surec, demo=True, bekle=lambda s: None, **ek)
    return uyg, kart, ag, surec, acilan


# ───────────── seri port kuralları
def test_tarama_port_acmaz(tmp_path):
    uyg, kart, *_ = kur(tmp_path)
    for _ in range(5):
        uyg.seri.tara()
    assert kart.acilislar == []


def test_ver_yalnizca_yeni_port_takilinca_bir_kez(tmp_path):
    uyg, kart, *_ = kur(tmp_path)
    for _ in range(6):                      # arka plan döngüsünün 6 turu
        uyg.portlari_tara(yeni_porta_sor=True)
    assert len(kart.acilislar) == 1 and kart.komutlar == ["VER"]      # periyodik VER / port açma yok
    assert uyg.d["cihaz"]["surum"] == "0.1.0"
    kart.takili = False
    uyg.portlari_tara(yeni_porta_sor=True)
    assert uyg.d["cihaz"]["port"] is None and uyg.d["cihaz"]["surum"] is None
    kart.takili = True
    uyg.portlari_tara(yeni_porta_sor=True)
    assert len(kart.acilislar) == 2         # yeniden takıldı: bir kez daha


def test_dtr_reset_kartta_acilis_beklenir():
    kart, beklenen = SahteKart(moduller=MOD), []
    SeriYonetici(True, kart.listele, kart.ac, bekle=beklenen.append).ver_sor("COM7")
    assert beklenen == [2.0]
    beklenen.clear()
    SeriYonetici(False, kart.listele, kart.ac, bekle=beklenen.append).ver_sor("COM7")
    assert beklenen == []


def test_yukleme_oncesi_acik_baglanti_kapatilir_ve_sonra_acilir(tmp_path):
    uyg, kart, _ag, surec, _ = kur(tmp_path)
    uyg.portlari_tara()
    uyg.seri_ekran(True)
    assert kart.acik == 1 and uyg.d["seri_ekran"]
    acik_sayisi = []
    asil = surec.__call__
    surec_sar = lambda k: (acik_sayisi.append((kart.acik, uyg.seri.yukleme_suruyor)), asil(k))[1]  # noqa: E731
    uyg.surec_baslat = surec_sar
    assert uyg.yukle("gomulu")
    assert acik_sayisi == [(0, True)]       # yükleyici çalışırken port serbest, başka iş giremez
    assert uyg.d["seri_ekran"] and kart.acik == 1                     # bitince yeniden açıldı
    uyg.seri_ekran(False)
    assert kart.acik == 0


def test_seri_ekran_acikken_komut_ayni_baglantidan(tmp_path):
    uyg, kart, *_ = kur(tmp_path)
    uyg.portlari_tara()
    uyg.seri_ekran(True)
    assert uyg.test("led1") and len(kart.acilislar) == 1              # ikinci kez port açılmadı
    uyg.seri_ekran(False)


def test_1200bps_sifirlama_yeni_portu_bekler():
    kart = SahteKart(port="COM5")
    seri = SeriYonetici(False, kart.listele, lambda p, h, z=0.2: (setattr(kart, "port", "COM9"), kart.ac(p, h))[1],
                        bekle=lambda s: None)
    assert seri.dokun_1200("COM5") == "COM9" and kart.acilislar == [("COM5", 1200)]


# ───────────── yükleme komutları (profilden)
def test_factory_her_espde_0x0_adresine():
    for kid, p in kartlar()["kartlar"].items():
        if p["yukleme"]["yontem"] != "esptool":
            continue
        kart = {"id": kid, "cip": p["cip"], "mimari": p["mimari"], "yukleme": p["yukleme"]}
        arac, arg = yukleyici.komutlar(kart, {"factory_flash_offset": hex(p["factory_flash_offset"])},
                                       {"factory": "f.bin"}, "COM3", "kurulum")
        assert arac == "esptool" and arg[-3:] == ["write_flash", "0x0", "f.bin"], kid
        assert arg[arg.index("--chip") + 1] == p["cip"]


def test_esp_guncelleme_otadata_ve_app0_birlikte_nvs_dokunulmaz(tmp_path):
    m = manifest(otadata_offset="0xd000", app0_offset="0x20000")       # adresler manifestten gelir
    uyg, kart, _ag, surec, _ = kur(tmp_path, m)
    uyg.portlari_tara(yeni_porta_sor=True)
    uyg.denetle()
    assert uyg.guncelleme_kur()
    komut = surec.komutlar[-1]
    yaz = komut[komut.index("write_flash") + 1:]
    assert yaz[0] == "0xd000" and yaz[1].endswith("boot_app0.bin") and yaz[2] == "0x20000" and yaz[3].endswith("y.bin")
    assert len(yaz) == 4 and "0x9000" not in komut and "erase_flash" not in komut and "0x0" not in yaz
    assert uyg.d["cihaz"]["surum"] == "0.2.0" and "v0.2.0" in uyg.d["yukleme"]["tamam"]   # VER ile teyit
    assert kart.komutlar[-1] == "VER"


def test_avr_komutlari_ve_nano_eski_bootloader(tmp_path):
    k = kartlar()["kartlar"]
    kart = lambda i: {"id": i, "cip": k[i]["cip"], "mimari": k[i]["mimari"], "yukleme": k[i]["yukleme"]}  # noqa: E731
    arac, arg = yukleyici.komutlar(kart("uno"), {}, {"yazilim": "a.hex"}, "COM4", "kurulum", conf="avrdude.conf")
    assert arac == "avrdude" and arg[:2] == ["-C", "avrdude.conf"] and "flash:w:a.hex:i" in arg and "115200" in arg
    assert "avr109" in yukleyici.komutlar(kart("leonardo"), {}, {"yazilim": "a.hex"}, "COM4", "kurulum")[1]
    assert yukleyici.komutlar(kart("nano-33-iot"), {}, {"yazilim": "a.bin"}, "COM4", "kurulum")[0] == "bossac"
    assert yukleyici.komutlar(kart("uno-r4-minima"), {}, {"yazilim": "a.bin"}, "COM4", "kurulum")[0] == "dfu-util"
    # Nano: yeni bootloader başarısız → eski hızla yeniden dener
    sahte, komutlar = SahteKart(), []

    def baslat(komut):
        komutlar.append(komut)
        return SahteSurec(kod=0 if "57600" in komut else 1, cikti=["avrdude: stk500_recv(): not in sync"])(komut)
    seri = SeriYonetici(True, sahte.listele, sahte.ac, bekle=lambda s: None)
    yukleyici.yukle(seri, kart("nano"), {}, {"yazilim": "a.hex"}, "COM7", "kurulum", lambda s: None, lambda y: None, baslat=baslat)
    assert len(komutlar) == 2 and "115200" in komutlar[0] and "57600" in komutlar[1]
    with pytest.raises(yukleyici.YuklemeHatasi) as e:
        yukleyici.yukle(seri, kart("uno"), {}, {"yazilim": "a.hex"}, "COM7", "kurulum", lambda s: None, lambda y: None,
                        baslat=lambda k: SahteSurec(kod=1, cikti=["avrdude: stk500_recv(): not in sync"])(k))
    assert "Kart yanıt vermedi" in str(e.value) and "stk500" not in str(e.value)     # teknik çıktı yerine Türkçe


def test_1200bps_tum_isaretli_kartlarda(tmp_path):
    k = kartlar()["kartlar"]
    for kid in [i for i, p in k.items() if p["yukleme"]["reset_1200bps"]]:
        sahte = SahteKart()
        seri = SeriYonetici(False, sahte.listele, sahte.ac, bekle=lambda s: None)
        seri.dokun_1200 = lambda port, _s=sahte: (_s.acilislar.append((port, 1200)), port)[1]
        kart = {"id": kid, "cip": k[kid]["cip"], "mimari": k[kid]["mimari"], "yukleme": k[kid]["yukleme"]}
        yukleyici.yukle(seri, kart, {}, {"yazilim": "a.bin"}, "COM7", "kurulum", lambda s: None, lambda y: None,
                        baslat=SahteSurec())
        assert sahte.acilislar == [("COM7", 1200)], kid


# ───────────── güncelleme denetimi (sahte manifest)
def test_yeni_surum_kutu_cikar(tmp_path):
    uyg, *_ = kur(tmp_path, manifest("0.2.0", "0.2.0"))
    uyg.portlari_tara(yeni_porta_sor=True)
    uyg.denetle()
    g = uyg.d["guncelleme"]
    assert g["kutu"] and g["rozet"] and g["durum"] == "var"
    assert g["kart"] == {"surum": "0.2.0", "eski": "0.1.0", "notlar": ["Bir", "İki", "Üç"]}      # iki ayrı satır
    assert g["uygulama"]["surum"] == "0.2.0"


def test_ayni_surum_hicbir_sey_cikmaz(tmp_path):
    uyg, *_ = kur(tmp_path, manifest("0.1.0", "0.1.0"))
    uyg.portlari_tara(yeni_porta_sor=True)
    uyg.denetle()
    g = uyg.d["guncelleme"]
    assert not g["kutu"] and not g["rozet"] and g["durum"] == "guncel" and uyg.d["bildirim"] == ""


def test_ag_yok_sessiz_ve_arayuz_gecikmez(tmp_path):
    uyg, *_ = kur(tmp_path, ag=SahteAg(gecikme=1.0, hata=OSError("ağ yok")))
    sunucu = sunucu_olustur(uyg, KOK / "windows" / "app" / "web", KOK / "ui" / "shared")
    threading.Thread(target=sunucu.serve_forever, daemon=True).start()
    t = time.monotonic()
    uyg.basla(izle=False)                    # denetim arka planda başlar
    adres = f"http://127.0.0.1:{sunucu.server_address[1]}"
    with urllib.request.urlopen(f"{adres}/?k={uyg.anahtar}", timeout=3) as y:
        assert b"<html" in y.read()[:300]
    assert time.monotonic() - t < 0.8        # arayüz, 1 sn süren denetimi beklemeden açıldı
    time.sleep(1.3)
    g = uyg.d["guncelleme"]
    assert not g["kutu"] and g["durum"] == "bos" and uyg.d["bildirim"] == ""       # sessiz
    with pytest.raises(urllib.error.HTTPError) as e:                                 # anahtarsız istek reddedilir
        urllib.request.urlopen(f"{adres}/api/durum", timeout=3)
    assert e.value.code == 403 and sunucu.server_address[0] == "127.0.0.1"
    sunucu.shutdown()


def test_zaman_asimi_5_saniye(tmp_path):
    gorulen = []
    gun.manifest_al("https://x.invalid/m.json", ac=lambda a, timeout=None: gorulen.append(timeout) or (_ for _ in ()).throw(TimeoutError()))
    assert gorulen == [5]


def test_sha256_tutmazsa_yukleme_yapilmaz(tmp_path):
    m = manifest()
    m["dosyalar"]["yazilim"]["sha256"] = "0" * 64
    uyg, kart, _ag, surec, _ = kur(tmp_path, m)
    uyg.portlari_tara(yeni_porta_sor=True)
    uyg.denetle()
    assert not uyg.guncelleme_kur()
    assert surec.komutlar == [] and kart.surum == "0.1.0"               # karta hiçbir şey yazılmadı
    assert "doğrulanamadı" in uyg.d["yukleme"]["hata"]
    assert not list(tmp_path.rglob("*.indiriliyor"))                    # yarım dosya silindi


def test_indirme_yarida_kalirsa_yarim_dosya_silinir(tmp_path):
    class Kesik:
        headers = {"Content-Length": "1000"}
        def __enter__(s): return s
        def __exit__(s, *a): return False
        def read(s, n): return b"" if getattr(s, "bitti", False) else (setattr(s, "bitti", True), b"x" * 10)[1]
    with pytest.raises(gun.GuncellemeHatasi) as e:
        gun.indir("https://x.invalid/a", tmp_path / "a.bin", "0" * 64, ac=lambda a, timeout=None: Kesik())
    assert "yarıda kaldı" in str(e.value) and list(tmp_path.iterdir()) == []


def test_sonra_ayni_oturumda_tekrar_sorulmaz(tmp_path):
    uyg, kart, *_ = kur(tmp_path, manifest())
    uyg.portlari_tara(yeni_porta_sor=True)
    uyg.denetle()
    assert uyg.d["guncelleme"]["kutu"]
    uyg.sonra()
    assert not uyg.d["guncelleme"]["kutu"] and uyg.d["guncelleme"]["rozet"]        # rozet kalır
    uyg.denetle()                            # arka plan denetimi yinelense de
    uyg.yenile()                             # kart yeniden sorgulansa da
    assert not uyg.d["guncelleme"]["kutu"] and uyg.d["guncelleme"]["rozet"]
    uyg.denetle(elle=True)                   # kullanıcı "Güncellemeyi denetle"ye basarsa kutu gelir
    assert uyg.d["guncelleme"]["kutu"]


def test_kart_takili_degilken_ve_takilinca(tmp_path):
    uyg, kart, *_ = kur(tmp_path, manifest("0.2.0", "0.2.0"), takili=False)
    uyg.portlari_tara(yeni_porta_sor=True)
    uyg.denetle()
    g = uyg.d["guncelleme"]
    assert g["kart"] is None and g["kart_bekliyor"] and g["uygulama"]              # "Kartı takınca yükleyebilirsin"
    kart.takili = True
    uyg.portlari_tara(yeni_porta_sor=True)                                         # takılınca yeniden karşılaştırılır
    assert uyg.d["guncelleme"]["kart"]["surum"] == "0.2.0" and not uyg.d["guncelleme"]["kart_bekliyor"]


def test_video_pdf_manifest_adresini_acar(tmp_path):
    uyg, _k, _a, _s, acilan = kur(tmp_path, manifest())
    uyg.denetle()
    uyg.adres_ac("video")
    uyg.adres_ac("kilavuz")
    assert acilan == ["https://x.invalid/video.mp4", "https://x.invalid/kilavuz.pdf"]
    uyg2, _k, _a, _s, acilan2 = kur(tmp_path, None)
    uyg2.adres_ac("video")
    assert acilan2 == [] and uyg2.d["bildirim"] == "İnternet yok; bağlanınca yeniden dene."


def test_yayinlanmis_surum_yoksa_internet_yok_denmez(tmp_path):
    import urllib.error
    yok = urllib.error.HTTPError("https://x.invalid/m.json", 404, "Not Found", {}, None)
    uyg, *_ = kur(tmp_path, ag=SahteAg(hata=yok))
    uyg.denetle()                            # açılışta: sessiz
    assert uyg.d["bildirim"] == ""
    uyg.denetle(elle=True)
    assert "Henüz yayınlanmış sürüm yok" in uyg.d["bildirim"] and "İnternet" not in uyg.d["bildirim"]
    uyg.adres_ac("video")
    assert "Henüz yayınlanmış sürüm yok" in uyg.d["bildirim"]


def test_uygulama_kendini_guncelleme_ayri_dosya(tmp_path):
    exe = tmp_path / "klasor" / "Sablon_v0.1.0.exe"
    exe.parent.mkdir()
    exe.write_bytes(b"eski")
    uyg, *_ = kur(tmp_path, manifest("0.1.0", "0.2.0"), exe_yolu=exe)
    uyg.portlari_tara(yeni_porta_sor=True)
    uyg.denetle()
    assert uyg.d["guncelleme"]["kart"] is None and uyg.d["guncelleme"]["uygulama"]
    assert uyg.guncelleme_kur()
    assert (exe.parent / "Sablon_v9.exe").read_bytes() == EXE and exe.read_bytes() == b"eski"   # üzerine yazılmadı
    assert not list(tmp_path.rglob("*.bat"))


def test_yukleme_surerken_kapatma_uyarisi(tmp_path):
    uyg, *_ = kur(tmp_path)
    assert uyg.kapanabilir()
    uyg.d["yukleme"]["calisiyor"] = True
    assert not uyg.kapanabilir() and "Yükleme sürüyor" in uyg.d["bildirim"]


def test_onyuz_pywebview_koprusu_kullanmaz():
    for f in (KOK / "windows" / "app" / "web").glob("*.js"):
        assert "pywebview" not in f.read_text(encoding="utf-8").replace("pywebview JS köprüsü kullanılmaz", "")
    ana = (KOK / "windows" / "app" / "fabrika_app.py").read_text(encoding="utf-8")
    assert "js_api=" not in ana and "width=420, height=780" in ana
