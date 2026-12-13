"""Güncelleme denetimi. Kaynak: sabit manifest adresi (releases/latest/download/manifest.json).
İki ayrı şey denetlenir: (a) kart yazılımı (karttaki VER ile), (b) uygulamanın kendisi.
İndirme yarıda kalırsa ya da SHA256 tutmazsa yarım dosya silinir, karta hiçbir şey yazılmaz."""
from __future__ import annotations

import hashlib
import json
import logging
import os
import re
import urllib.request
from pathlib import Path

gunluk = logging.getLogger("fab")
ZAMAN_ASIMI = 5


class GuncellemeHatasi(Exception):
    pass


def surum_tuple(s):
    return tuple(int(x) for x in re.findall(r"\d+", str(s or "0"))[:3]) or (0,)


def manifest_al(adres, zaman_asimi=ZAMAN_ASIMI, ac=None, neden=None):
    """Manifesti döndürür; internet yoksa ya da hata olursa None (sessiz, yalnızca günlüğe yazılır).
    neden (liste) verilirse başarısızlık türü eklenir: 'yok' (henüz yayınlanmış sürüm yok, 404) | 'ag'."""
    try:
        with (ac or urllib.request.urlopen)(adres, timeout=zaman_asimi) as yanit:
            m = json.loads(yanit.read().decode("utf-8"))
        if not isinstance(m, dict) or "yazilim_surumu" not in m:
            raise ValueError("manifest biçimi tanınmadı")
        return m
    except Exception as e:  # noqa: BLE001
        gunluk.info("Güncelleme denetimi yapılamadı: %s", e)
        if neden is not None:
            neden.append("yok" if getattr(e, "code", None) == 404 else "ag")
        return None


def karsilastir(manifest, kart_surumu, uygulama_surumu):
    """{'kart': {...}|None, 'uygulama': {...}|None, 'kart_bekliyor': bool}
    kart_bekliyor: yazılım manifestte var ama kart bağlı değil (takılınca yeniden karşılaştırılır)."""
    sonuc = {"kart": None, "uygulama": None, "kart_bekliyor": False}
    if not manifest:
        return sonuc
    notlar = list(manifest.get("notlar") or [])[:3]
    ys = manifest.get("yazilim_surumu")
    if kart_surumu is None:
        sonuc["kart_bekliyor"] = True
    elif surum_tuple(ys) > surum_tuple(kart_surumu):
        sonuc["kart"] = {"surum": ys, "eski": kart_surumu, "notlar": notlar}
    us = manifest.get("uygulama_surumu")
    if us and surum_tuple(us) > surum_tuple(uygulama_surumu) and (manifest.get("dosyalar") or {}).get("uygulama"):
        sonuc["uygulama"] = {"surum": us, "eski": uygulama_surumu, "notlar": notlar}
    return sonuc


def indir(adres, hedef: Path, sha256: str, ilerleme=lambda y: None, ac=None, zaman_asimi=30):
    """Dosyayı indirir ve SHA256 doğrular. Başarısızsa yarım dosyayı siler ve GuncellemeHatasi fırlatır."""
    hedef = Path(hedef)
    gecici = hedef.with_name(hedef.name + ".indiriliyor")
    ozet = hashlib.sha256()
    try:
        with (ac or urllib.request.urlopen)(adres, timeout=zaman_asimi) as yanit, open(gecici, "wb") as f:
            toplam = int(getattr(yanit, "headers", {}).get("Content-Length", 0) or 0)
            alinan = 0
            while True:
                parca = yanit.read(65536)
                if not parca:
                    break
                f.write(parca)
                ozet.update(parca)
                alinan += len(parca)
                if toplam:
                    ilerleme(min(99, alinan * 100 // toplam))
            if toplam and alinan != toplam:
                raise OSError("eksik veri")
    except Exception as e:  # noqa: BLE001
        gecici.unlink(missing_ok=True)
        gunluk.info("İndirme hatası: %s", e)
        raise GuncellemeHatasi("İndirme yarıda kaldı; internet bağlantını denetleyip yeniden dene.") from e
    if ozet.hexdigest().lower() != str(sha256).lower():
        gecici.unlink(missing_ok=True)
        raise GuncellemeHatasi("İndirilen dosya doğrulanamadı (SHA256 tutmadı); karta hiçbir şey yazılmadı.")
    os.replace(gecici, hedef)
    ilerleme(100)
    return hedef


def yazilabilir_klasor(tercih: Path) -> Path:
    """Exe'nin klasörüne yazılamıyorsa İndirilenler."""
    try:
        deneme = Path(tercih) / ".yazma-denemesi"
        deneme.write_bytes(b"")
        deneme.unlink()
        return Path(tercih)
    except OSError:
        indirilenler = Path.home() / "Downloads"
        indirilenler.mkdir(exist_ok=True)
        return indirilenler


def surec_bekle(pid: int, en_cok=5.0) -> bool:
    """Eski sürecin kapanmasını bekler (en çok 5 sn). Kapandıysa True."""
    import time
    bitis = time.monotonic() + en_cok
    while time.monotonic() < bitis:
        if not surec_calisiyor(pid):
            return True
        time.sleep(0.1)
    return not surec_calisiyor(pid)


def surec_calisiyor(pid: int) -> bool:
    if os.name == "nt":
        import ctypes
        k = ctypes.windll.kernel32
        h = k.OpenProcess(0x1000 | 0x100000, False, int(pid))    # QUERY_LIMITED_INFORMATION | SYNCHRONIZE
        if not h:
            return False
        try:
            return k.WaitForSingleObject(h, 0) == 0x102            # WAIT_TIMEOUT → hâlâ çalışıyor
        finally:
            k.CloseHandle(h)
    try:
        os.kill(int(pid), 0)
        return True
    except OSError:
        return False


def kisayollari_guncelle(eski: Path, yeni: Path) -> bool:
    """Kurulumla gelen Başlat menüsü / masaüstü kısayolları eski exe'yi gösteriyorsa yeni exe'ye çevirir."""
    if os.name != "nt":
        return False
    import subprocess
    betik = ("$s=New-Object -ComObject WScript.Shell;"
             "foreach($d in @([Environment]::GetFolderPath('Desktop'),[Environment]::GetFolderPath('Programs'))){"
             "Get-ChildItem -LiteralPath $d -Filter *.lnk -Recurse -ErrorAction SilentlyContinue|ForEach-Object{"
             "$l=$s.CreateShortcut($_.FullName);if($l.TargetPath -ieq $env:FAB_ESKI){$l.TargetPath=$env:FAB_YENI;"
             "$l.WorkingDirectory=(Split-Path $env:FAB_YENI);$l.Save()}}}")
    try:
        subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", betik], timeout=30, check=False,
                       env={**os.environ, "FAB_ESKI": str(eski), "FAB_YENI": str(yeni)},
                       creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        return True
    except Exception as e:  # noqa: BLE001
        gunluk.info("Kısayol güncellenemedi: %s", e)
        return False


def geri_donusume_tasi(yol: Path) -> bool:
    """Dosyayı geri dönüşüm kutusuna taşır (kalıcı silmez). Yalnızca Windows."""
    if os.name != "nt":
        return False
    import ctypes
    from ctypes import wintypes

    class SHFILEOPSTRUCTW(ctypes.Structure):
        _fields_ = [("hwnd", wintypes.HWND), ("wFunc", wintypes.UINT), ("pFrom", wintypes.LPCWSTR),
                    ("pTo", wintypes.LPCWSTR), ("fFlags", ctypes.c_ushort), ("fAnyOperationsAborted", wintypes.BOOL),
                    ("hNameMappings", ctypes.c_void_p), ("lpszProgressTitle", wintypes.LPCWSTR)]

    islem = SHFILEOPSTRUCTW(None, 3, str(yol) + "\0\0", None, 0x40 | 0x10 | 0x4 | 0x400, False, None, None)
    return ctypes.windll.shell32.SHFileOperationW(ctypes.byref(islem)) == 0 and not Path(yol).exists()
