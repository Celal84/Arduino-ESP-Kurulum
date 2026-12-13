"""Sahte kart: --demo modu ve testler için. Seri protokolü (VER/LIST/TEST/LOG) taklit eder; her açılışı sayar."""
from __future__ import annotations

import io
import json
import time


class SahteKart:
    def __init__(self, ad="Demo", surum="0.1.0", kart="esp32s3", moduller=(), port="COM7", takili=True):
        self.ad, self.surum, self.kart, self.port, self.takili = ad, surum, kart, port, takili
        self.moduller = list(moduller)
        self.acilislar = []           # (port, hız) — her port açılışı
        self.acik = 0
        self.komutlar = []
        self.basarisiz_testler = set()

    def listele(self):
        if not self.takili:
            return []
        return [{"port": self.port, "aciklama": "USB Serial (sahte)", "vid": 0x1A86, "pid": 0x7523}]

    def ac(self, port, hiz, zaman_asimi=0.2):
        self.acilislar.append((port, hiz))
        self.acik += 1
        return _Baglanti(self)

    def yanitla(self, satir):
        self.komutlar.append(satir)
        parca = satir.split()
        k = parca[0].upper() if parca else ""
        if k == "VER":
            return [f"OK:VER {self.ad} {self.surum} {self.kart}"]
        if k == "LIST":
            return [f"MOD:{m['id']};1;{m['ad']}" for m in self.moduller] + [f"OK:LIST {len(self.moduller)}"]
        if k == "TEST" and len(parca) > 1:
            if parca[1] in self.basarisiz_testler:
                return [f"ERR:TEST {parca[1]} CEVAP_YOK"]
            if any(m["id"] == parca[1] for m in self.moduller):
                return [f"OK:TEST {parca[1]} GOZLE"]
            return [f"ERR:TEST {parca[1]} YOK"]
        if k == "LOG":
            return ["LOG:12;ACILIS;1", "OK:LOG 1"]
        return ["ERR:KOMUT"]


class _Baglanti:
    def __init__(self, kart):
        self.kart, self.kuyruk, self.kapali = kart, [f"# {kart.ad} v{kart.surum}"], False
        self.dtr = True

    def reset_input_buffer(self):
        self.kuyruk.clear()

    def write(self, veri):
        for satir in veri.decode().splitlines():
            self.kuyruk += self.kart.yanitla(satir.strip())

    def readline(self):
        if self.kapali:
            raise OSError("kapalı")
        if self.kuyruk:
            return (self.kuyruk.pop(0) + "\n").encode()
        time.sleep(0.01)
        return b""

    def close(self):
        if not self.kapali:
            self.kapali = True
            self.kart.acik -= 1


class SahteAg:
    """urlopen yerine: adres → bayt eşlemesi. Yoksa OSError (internet yok)."""

    def __init__(self, dosyalar=None, gecikme=0.0, hata=None):
        self.dosyalar, self.gecikme, self.hata, self.istekler = dict(dosyalar or {}), gecikme, hata, []

    def __call__(self, adres, timeout=None):
        self.istekler.append(adres)
        if self.gecikme:
            time.sleep(min(self.gecikme, timeout or self.gecikme))
            if timeout and self.gecikme > timeout:
                raise TimeoutError("zaman aşımı")
        if self.hata or adres not in self.dosyalar:
            raise self.hata or OSError("ağ yok")
        veri = self.dosyalar[adres]
        if isinstance(veri, (dict, list)):
            veri = json.dumps(veri).encode()
        yanit = io.BytesIO(veri)
        yanit.headers = {"Content-Length": str(len(veri))}
        return yanit


class SahteSurec:
    """Yükleyici süreci yerine: ilerleme satırları basar, 0 ile biter. Yükleme sonunda kart sürümünü değiştirir."""

    def __init__(self, kart=None, yeni_surum=None, kod=0, cikti=None, gecikme=0.0):
        self.kart, self.yeni_surum, self.kod, self.gecikme, self.komutlar = kart, yeni_surum, kod, gecikme, []
        self.cikti = cikti

    def __call__(self, komut):
        self.komutlar.append(list(komut))
        satirlar = self.cikti or [f"Writing at 0x{i * 0x8000:08x}... ({y} %)" for i, y in enumerate(range(10, 101, 10))]
        dis = self

        class _S:
            def __init__(s):
                s.stdout = _Yavas(("\n".join(satirlar) + "\n").encode(), dis.gecikme)

            def wait(s):
                if dis.kod == 0 and dis.kart is not None and dis.yeni_surum:
                    dis.kart.surum = dis.yeni_surum
                return dis.kod

        return _S()


class _Yavas(io.BytesIO):
    def __init__(self, veri, gecikme):
        super().__init__(veri)
        self.gecikme = gecikme

    def read(self, n=-1):
        b = super().read(n)
        if b == b"\n" and self.gecikme:
            time.sleep(self.gecikme)
        return b


def demo_manifest(u, guncelleme_var):
    """--demo: 'güncel' ya da 'güncelleme var' durumunu sahte manifestle gösterir."""
    surum = "0.2.0" if guncelleme_var else u["surum"]
    taban = f"https://example.invalid/{u['ad']}_v{surum}"
    return {
        "ad": u["ad"], "kart": u["kart"]["id"], "yazilim_surumu": surum, "uygulama_surumu": surum,
        "notlar": ["Düğme testi daha hızlı", "Wi-Fi kurulumu sadeleşti", "Küçük hata düzeltmeleri"] if guncelleme_var else [],
        "otadata_offset": u.get("otadata_offset", "0xe000"), "app0_offset": u.get("app0_offset", "0x10000"),
        "dosyalar": {"yazilim": {"ad": "y.bin", "url": taban + ".bin", "sha256": "0" * 64},
                     "boot_app0": {"ad": "boot_app0.bin", "url": taban + "_boot.bin", "sha256": "0" * 64},
                     "uygulama": {"ad": f"{u['ad']}_v{surum}.exe", "url": taban + ".exe", "sha256": "0" * 64}},
        "video_url": taban + ".mp4", "kilavuz_url": taban + ".pdf",
    }
