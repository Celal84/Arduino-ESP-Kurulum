"""Faz 3 ve 5: karar (şablon koruması), manifest, release notu, şema, senaryo, workflow yapısı."""
import hashlib
import json

import yaml
from conftest import KOK

import karar
import manifest
import sema
import senaryo
import topla
from ortak import donanim_oku, kart_profili

S3 = KOK / "tests" / "ornekler" / "smoke-s3.yaml"
UNO = KOK / "tests" / "ornekler" / "smoke-uno.yaml"


def test_sablon_korumasi():
    assert donanim_oku(KOK / "donanim.yaml")["sablon"] is True
    k = karar.karar({"DONANIM": "donanim.yaml"}, lambda e: False)
    assert k["sablon"] == "true" and k["release"] == "false"
    assert karar.karar({"DONANIM": "yok.yaml"}, lambda e: False)["sablon"] == "true"
    wf = yaml.safe_load((KOK / ".github" / "workflows" / "fabrika.yml").read_text(encoding="utf-8"))
    isler = wf["jobs"]
    assert "pytest" in json.dumps(isler["karar"]["steps"])
    assert isler["derle-firmware"]["if"] == "needs.karar.outputs.sablon == 'false'"      # şablonda derleme yok
    for ad in ("uret-medya", "paketle-windows", "yayinla"):
        assert isler[ad]["if"] == "needs.karar.outputs.release == 'true'"                # şablonda release yok
        assert "derle-firmware" in isler[ad]["needs"]
    assert set(isler["yayinla"]["needs"]) == {"karar", "derle-firmware", "uret-medya", "paketle-windows"}
    assert isler["paketle-windows"]["runs-on"] == "windows-latest"
    tetik = wf[True]                                                                      # yaml 'on' → True
    assert tetik["push"]["paths-ignore"] == ["docs/**", "**.md"]
    assert set(tetik["workflow_dispatch"]["inputs"]) == {"dal", "prerelease", "project_config", "etiket"}


def test_release_karari_etikete_gore():
    ortam = {"DONANIM": "tests/ornekler/smoke-s3.yaml", "ETIKET": "smoke-s3", "PRERELEASE": "true", "GITHUB_REPOSITORY": "a/b"}
    k = karar.karar(ortam, lambda e: False)
    assert (k["sablon"], k["release"], k["etiket"], k["prerelease"], k["web_yukleme"]) == ("false", "true", "smoke-s3", "true", "true")
    assert k["ayri_yayin"] == "false" and k["yayin_repo"] == "a/b"
    assert karar.karar(ortam, lambda e: True)["release"] == "false"                       # etiket varsa release yok


def out_hazirla(tmp_path, yol):
    u = topla.ustveri(donanim_oku(yol), "Celal84/Kod")
    (tmp_path / "ustveri.json").write_text(json.dumps(u, ensure_ascii=False), encoding="utf-8")
    taban = f"{u['ad']}_v{u['surum']}"
    for ad in [*u["dosyalar"].values(), f"{taban}.exe", f"{taban}_setup.exe", f"{taban}.mp4", f"{taban}.srt", f"{taban}_kilavuz.pdf"]:
        (tmp_path / ad).write_bytes(ad.encode() * 3)
    return u


def test_manifest_sha256_ve_adresler(tmp_path):
    u = out_hazirla(tmp_path, S3)
    m = manifest.uret(tmp_path, "smoke-s3", "Celal84/Yayin", "2026-01-01T00:00:00Z")
    assert set(m["dosyalar"]) == {"yazilim", "factory", "boot_app0", "uygulama", "kurulum", "video", "altyazi", "kilavuz"}
    assert m["dosyalar"]["kurulum"]["ad"] == "SmokeS3_v0.1.0_setup.exe" and m["dosyalar"]["uygulama"]["ad"] == "SmokeS3_v0.1.0.exe"
    for b in m["dosyalar"].values():
        assert b["url"] == f"https://github.com/Celal84/Yayin/releases/download/smoke-s3/{b['ad']}"
        assert b["sha256"] == hashlib.sha256((tmp_path / b["ad"]).read_bytes()).hexdigest()
    assert m["otadata_offset"] == "0xe000" and m["app0_offset"] == "0x10000" and m["yazilim_surumu"] == u["surum"]
    assert m["video_url"].endswith(".mp4") and m["kilavuz_url"].endswith("_kilavuz.pdf") and 1 <= len(m["notlar"]) <= 3
    not_ = (tmp_path / "release_notu.md").read_text(encoding="utf-8")
    assert "## Kartta denenecekler" in not_ and "kartta denenmedi" in not_ and "0x0" in not_
    manifest.web_yukleme_sitesi(tmp_path, tmp_path / "site", m)
    web = json.loads((tmp_path / "site" / "web-manifest.json").read_text(encoding="utf-8"))
    assert web["builds"][0] == {"chipFamily": "ESP32-S3", "parts": [{"path": m["dosyalar"]["factory"]["ad"], "offset": 0}]}


def test_manifest_uno(tmp_path):
    out_hazirla(tmp_path, UNO)
    m = manifest.uret(tmp_path, "smoke-uno", "a/b")
    assert m["dosyalar"]["yazilim"]["ad"] == "SmokeUno_v0.1.0.hex" and "factory" not in m["dosyalar"] and "otadata_offset" not in m


def test_sema_ve_donusturucu_kutusu():
    d = donanim_oku(KOK / "donanim.yaml")
    svg = sema.sema_svg(d, kart_profili("esp32s3"))
    assert svg.count("<path") == 2 * 8 and "GPIO4" in svg and "Kabloyu kartın üstünde yazan pin adına göre takın." in svg
    assert "Seviye dönüştürücü" not in svg
    d["moduller"][2]["pinler"][2]["donusturucu"] = "seviye"
    assert "Seviye dönüştürücü" in sema.sema_svg(d, kart_profili("esp32s3"))
    assert sema.sema_svg(d, kart_profili("esp32s3"), vurgu=0).count('opacity="0.16"') == 7


def test_senaryo_bolumleri_ve_dersler():
    s3, uno = senaryo.senaryo(donanim_oku(S3), "0.1.0"), senaryo.senaryo(donanim_oku(UNO), "0.1.0")
    bolum = lambda s: [x["bolum"] for x in s["sahneler"]]  # noqa: E731
    sira = ["Giriş", "Parçalar", "Bağlantı", "Güç", "Yükleme", "Wi-Fi", "Test", "Güncelleme", "Sorun giderme"]
    assert list(dict.fromkeys(bolum(s3))) == sira
    assert "Wi-Fi" not in bolum(uno)                                         # Wi-Fi'sız kartta bölüm yok
    assert sum(1 for x in s3["sahneler"] if "vurgu" in x["gorsel"]) == 4     # her kablo tek tek
    guc = next(x for x in uno["sahneler"] if x["bolum"] == "Güç")["metin"]
    assert "USB" in guc and "2 amper" in guc and "Powerbank" in guc
    d = donanim_oku(S3)
    d["guc"]["kaynak"] = "pil"
    d["moduller"][0]["lehim"] = True
    pil = senaryo.senaryo(d, "0.1.0")
    assert "Pili en son tak" in next(x for x in pil["sahneler"] if x["bolum"] == "Güç")["metin"]
    assert "lehim ister" in next(x for x in pil["sahneler"] if x["bolum"] == "Parçalar")["metin"]
