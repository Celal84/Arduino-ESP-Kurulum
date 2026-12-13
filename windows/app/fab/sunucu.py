"""Arka uç: yalnızca 127.0.0.1'de, boş bir portta çalışan yerel HTTP sunucusu + uygulama durumu.
Her açılışta rastgele oturum anahtarı üretilir; anahtarsız istek reddedilir.
Ön yüz yalnızca bu adresle konuşur (pywebview'in JS köprüsü kullanılmaz). Canlı veri: Server-Sent Events."""
from __future__ import annotations

import copy
import json
import logging
import mimetypes
import os
import queue
import secrets
import subprocess
import sys
import tempfile
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

from . import guncelleme as gun
from . import yukleyici
from .seri import PortMesgul, SeriYonetici

gunluk = logging.getLogger("fab")
INTERNET_YOK = "İnternet yok; bağlanınca yeniden dene."
SURUM_YOK = "Henüz yayınlanmış sürüm yok; bu bir deneme sürümü olabilir."


class Uygulama:
    def __init__(self, ustveri, gomulu_dizin, seri=None, manifest_ac=None, tarayici_ac=None, arac_klasoru=None,
                 surec_baslat=None, demo=False, exe_yolu=None, bekle=time.sleep):
        self.u, self.gomulu, self.demo = ustveri, Path(gomulu_dizin), demo
        self.anahtar = secrets.token_urlsafe(24)
        self.seri = seri or SeriYonetici(dtr_reset=ustveri["kart"]["yukleme"].get("dtr_reset", True))
        self.seri.satir_geldi = lambda s: self.yayinla("seri", s)
        self.manifest_ac, self.tarayici_ac = manifest_ac, tarayici_ac or webbrowser.open
        self.arac_klasoru, self.surec_baslat, self.bekle = arac_klasoru, surec_baslat, bekle
        self.exe_yolu = Path(exe_yolu) if exe_yolu else None
        self.manifest = None
        self.sonra_denildi = False
        self.kapat = lambda: None              # ana.py doldurur
        self._kilit = threading.RLock()
        self._dinleyiciler: list[queue.Queue] = []
        self._dur = threading.Event()
        self._tercih_port = None
        k = ustveri["kart"]
        self.d = {
            "proje": {"ad": ustveri["proje_adi"], "kisa_ad": ustveri["ad"], "surum": ustveri["surum"], "kart": k["ad"],
                      "kart_id": k["id"], "destek": k["destek"], "yontem": k["yukleme"]["yontem"],
                      "wifi": bool(ustveri["ozellikler"].get("wifi")), "ap_adi": ustveri.get("ap_adi", ""),
                      "moduller": ustveri.get("moduller", []), "esptool": k["yukleme"]["yontem"] == "esptool"},
            "cihaz": {"port": None, "portlar": [], "surum": None, "ad": None, "sorgulaniyor": False},
            "yukleme": {"calisiyor": False, "yuzde": 0, "adim": "", "hata": "", "tamam": ""},
            "guncelleme": {"durum": "bos", "kart": None, "uygulama": None, "kart_bekliyor": False, "kutu": False,
                           "rozet": False, "surum": None},
            "testler": {}, "seri_ekran": False, "eski_exe": None, "demo": demo, "bildirim": "",
        }

    # ───────────── durum yayını
    def durum(self):
        with self._kilit:
            return copy.deepcopy(self.d)

    def yayinla(self, tur, veri=None):
        ileti = (tur, self.durum() if tur == "durum" else veri)
        for q in list(self._dinleyiciler):
            try:
                q.put_nowait(ileti)
            except queue.Full:
                pass

    def _degistir(self, bolum=None, **alanlar):
        with self._kilit:
            (self.d[bolum] if bolum else self.d).update(alanlar)
        self.yayinla("durum")

    def bildir(self, mesaj):
        self._degistir(bildirim=mesaj)

    # ───────────── başlangıç: arayüzü bekletmeyen arka plan işleri
    def basla(self, izle=True, denetle=True):
        if izle:
            threading.Thread(target=self._izle, daemon=True).start()
        if denetle:
            threading.Thread(target=self.denetle, daemon=True).start()

    def durdur(self):
        self._dur.set()
        self.seri.ekran_kapat()

    def _izle(self):
        """Yalnızca işletim sisteminin cihaz listesine bakar; port AÇMAZ. Yeni port takılınca bir kez VER sorulur."""
        while not self._dur.is_set():
            try:
                self.portlari_tara(yeni_porta_sor=True)
            except Exception as e:  # noqa: BLE001
                gunluk.info("Port taraması: %s", e)
            self._dur.wait(1.5)

    def portlari_tara(self, yeni_porta_sor=False):
        yeni = self.seri.yeni_portlar()
        portlar = self.seri.tara()
        with self._kilit:
            c = self.d["cihaz"]
            onceki = c["port"]
            secili = self.seri.kart_portu(portlar, self._tercih_port or onceki)
            degisti = portlar != c["portlar"] or secili != onceki
            c["portlar"], c["port"] = portlar, secili
            if secili is None or secili != onceki:
                if not self.d["yukleme"]["calisiyor"]:
                    c["surum"] = c["ad"] = None
            yukleniyor = self.d["yukleme"]["calisiyor"]
        if degisti:
            self.yayinla("durum")
            if secili is None:
                self._karsilastir()
        if yeni_porta_sor and secili and secili in yeni and not yukleniyor:
            self.ver_sor()
        return portlar

    # ───────────── cihaz
    def ver_sor(self):
        port = self.d["cihaz"]["port"]
        if not port:
            self._degistir("cihaz", surum=None, ad=None)
            return None
        self._degistir("cihaz", sorgulaniyor=True)
        try:
            ver = self.seri.ver_sor(port)
        except PortMesgul:
            ver = None
        self._degistir("cihaz", sorgulaniyor=False, surum=ver["surum"] if ver else None, ad=ver["ad"] if ver else None)
        self._karsilastir()
        return ver

    def yenile(self):
        self.portlari_tara()
        return self.ver_sor()

    def port_sec(self, port):
        self._tercih_port = port
        self.portlari_tara()
        self.ver_sor()

    # ───────────── güncelleme denetimi
    def denetle(self, elle=False):
        """Açılışta arka planda (sessiz) ya da elle. Zaman aşımı 5 sn; hata olursa hiçbir şey gösterilmez."""
        self._degistir("guncelleme", durum="denetleniyor")
        neden = []
        m = gun.manifest_al(self.u["manifest_url"], ac=self.manifest_ac, neden=neden)
        if m is None:
            self._degistir("guncelleme", durum="bos")
            if elle:
                self.bildir(SURUM_YOK if neden == ["yok"] else INTERNET_YOK)
            return None
        self.manifest = m
        self._karsilastir(kutu_iste=True, elle=elle)
        return m

    def _karsilastir(self, kutu_iste=True, elle=False):
        if not self.manifest:
            return
        k = gun.karsilastir(self.manifest, self.d["cihaz"]["surum"], self.u["surum"])
        var = bool(k["kart"] or k["uygulama"])
        with self._kilit:
            g = self.d["guncelleme"]
            g.update(kart=k["kart"], uygulama=k["uygulama"], kart_bekliyor=k["kart_bekliyor"],
                     surum=self.manifest.get("yazilim_surumu"), durum="var" if var else "guncel", rozet=var)
            g["kutu"] = var and kutu_iste and (elle or not self.sonra_denildi) and not self.d["yukleme"]["calisiyor"]
        self.yayinla("durum")

    def sonra(self):
        """"Sonra": aynı oturumda bir daha sorulmaz; satırda kırmızı rozet kalır."""
        self.sonra_denildi = True
        self._degistir("guncelleme", kutu=False)

    def guncelleme_kur(self):
        """"Şimdi yükle": önce kart yazılımı (kart bağlıysa), sonra uygulamanın kendisi."""
        g = self.durum()["guncelleme"]
        self._degistir("guncelleme", kutu=False)
        if g["kart"] and self.d["cihaz"]["port"]:
            if not self.yukle("manifest"):
                return False
        if g["uygulama"]:
            return self.uygulamayi_guncelle()
        return True

    def uygulamayi_guncelle(self):
        """Yeni exe (adı sürümlü, farklı dosya) indirilir, doğrulanır, '--old-exe --old-pid' ile başlatılır.
        Çalışan dosyanın üzerine yazılmaz, .bat kullanılmaz."""
        dosya = self.manifest["dosyalar"]["uygulama"]
        hedef_klasor = gun.yazilabilir_klasor(self.exe_yolu.parent if self.exe_yolu else Path(tempfile.gettempdir()))
        hedef = hedef_klasor / dosya["ad"]
        self._yukleme(calisiyor=True, yuzde=0, adim="Uygulama indiriliyor…", hata="", tamam="")
        try:
            gun.indir(dosya["url"], hedef, dosya["sha256"], lambda y: self._yukleme(yuzde=y), ac=self.manifest_ac)
        except gun.GuncellemeHatasi as e:
            self._yukleme(calisiyor=False, hata=str(e))
            return False
        konum = "" if self.exe_yolu and hedef_klasor == self.exe_yolu.parent else f" Konum: {hedef}"
        self._yukleme(calisiyor=False, tamam=f"Yeni uygulama indirildi, açılıyor…{konum}")
        if not self.demo:
            arg = [str(hedef)]
            if self.exe_yolu:
                arg += ["--old-exe", str(self.exe_yolu), "--old-pid", str(os.getpid())]
            subprocess.Popen(arg, close_fds=True)
            threading.Timer(0.8, self.kapat).start()
        return True

    # ───────────── yükleme
    def _yukleme(self, **alanlar):
        self._degistir("yukleme", **alanlar)

    def yukle(self, kaynak, yol=None):
        """kaynak: 'gomulu' (ilk kurulum, internetsiz) | 'manifest' (güncelleme, ayarlar korunur) | 'dosya'"""
        port = self.d["cihaz"]["port"]
        if self.d["yukleme"]["calisiyor"]:
            return False
        if not port:
            self._yukleme(hata="Kart bulunamadı; USB kablosunu takıp Yenile'ye bas.", tamam="")
            return False
        self._yukleme(calisiyor=True, yuzde=0, adim="Hazırlanıyor…", hata="", tamam="")
        esptool = self.d["proje"]["esptool"]
        adresler = {k: self.u.get(k) for k in ("factory_flash_offset", "otadata_offset", "app0_offset")}
        gecici = None
        try:
            if kaynak == "gomulu":
                mod = "kurulum"
                dosyalar = {t: self.gomulu / ad for t, ad in self.u["dosyalar"].items()}
                beklenen = self.u["surum"]
            elif kaynak == "manifest":
                mod, m = "guncelleme", self.manifest
                gecici = Path(tempfile.mkdtemp(prefix="fab-"))
                dosyalar, beklenen = {}, m["yazilim_surumu"]
                turler = ["yazilim", "boot_app0"] if esptool else ["yazilim"]
                for i, t in enumerate(turler):
                    self._yukleme(adim="İndiriliyor…")
                    b = m["dosyalar"][t]
                    dosyalar[t] = gun.indir(b["url"], gecici / b["ad"], b["sha256"],
                                            lambda y, i=i: self._yukleme(yuzde=(i * 100 + y) // len(turler) // 2),
                                            ac=self.manifest_ac)
                adresler.update({k: m[k] for k in ("otadata_offset", "app0_offset") if k in m})
            else:
                yol, beklenen = Path(yol), None
                if esptool and "factory" in yol.name.lower():
                    mod, dosyalar = "kurulum", {"factory": yol}
                else:
                    mod = "guncelleme"
                    dosyalar = {"yazilim": yol, "boot_app0": self.gomulu / self.u["dosyalar"].get("boot_app0", "")}
            self._yukleme(adim="Karta yazılıyor…")
            taban = 50 if kaynak == "manifest" else 0
            _p, ekran_acikti = yukleyici.yukle(
                self.seri, self.u["kart"], adresler, dosyalar, port, mod,
                lambda s: self.yayinla("seri", s), lambda y: self._yukleme(yuzde=taban + y * (100 - taban) // 100),
                arac_klasoru=self.arac_klasoru, baslat=self.surec_baslat)
        except (gun.GuncellemeHatasi, yukleyici.YuklemeHatasi) as e:
            self._yukleme(calisiyor=False, hata=str(e))
            return False
        except Exception as e:  # noqa: BLE001
            gunluk.exception("Yükleme")
            self.yayinla("seri", f"# Hata ayrıntısı: {e}")
            self._yukleme(calisiyor=False, hata=yukleyici.VARSAYILAN_HATA)
            return False
        finally:
            if gecici:
                for f in gecici.glob("*"):
                    f.unlink(missing_ok=True)
                gecici.rmdir()
        # Kart yeniden açılır; sonra karttan VER ile yeni sürüm teyit edilir
        self._yukleme(adim="Kart yeniden başlıyor…", yuzde=100)
        self.bekle(2.0)
        self.portlari_tara()
        ver = self.ver_sor()
        if ver and (beklenen is None or ver["surum"] == beklenen):
            tamam = f"Yüklendi: v{ver['surum']}"
        elif ver:
            tamam = f"Yüklendi, ama kart v{ver['surum']} bildiriyor (beklenen v{beklenen})."
        else:
            tamam = "Yüklendi; kart sürümünü henüz bildirmedi. Birkaç saniye sonra Yenile'ye bas."
        self._yukleme(calisiyor=False, tamam=tamam, adim="")
        if ekran_acikti:
            self.seri_ekran(True)
        return True

    # ───────────── test ve seri ekran
    def test(self, mid):
        port = self.d["cihaz"]["port"]
        with self._kilit:
            self.d["testler"][mid] = {"durum": "calisiyor", "sonuc": ""}
        self.yayinla("durum")
        try:
            ok, sonuc = self.seri.test(port, mid) if port else (False, "KART_YOK")
        except Exception:  # noqa: BLE001
            ok, sonuc = False, "PORT_MESGUL"
        with self._kilit:
            self.d["testler"][mid] = {"durum": "iyi" if ok else "kotu", "sonuc": sonuc}
        self.yayinla("durum")
        return ok

    def seri_ekran(self, ac):
        port = self.d["cihaz"]["port"]
        try:
            if ac and port:
                self.seri.ekran_ac(port)
            else:
                self.seri.ekran_kapat()
        except Exception as e:  # noqa: BLE001
            gunluk.info("Seri ekran: %s", e)
            self.bildir("Port açılamadı; portu kullanan başka programı kapat.")
        self._degistir(seri_ekran=self.seri.ekran_acik())

    # ───────────── yardım bağlantıları
    def adres_ac(self, tur):
        if tur == "kurulum_sayfasi":
            return self.tarayici_ac("http://192.168.4.1/")
        if tur == "panel":
            return self.tarayici_ac(f"http://{self.u['ad'].lower()}.local/")
        neden = []
        if self.manifest is None:
            self.manifest = gun.manifest_al(self.u["manifest_url"], ac=self.manifest_ac, neden=neden)
        adres = (self.manifest or {}).get(f"{tur}_url")
        if not adres:
            self.bildir("Bu sürümde dosya yok." if self.manifest else (SURUM_YOK if neden == ["yok"] else INTERNET_YOK))
            return False
        return self.tarayici_ac(adres)

    def eski_exe_sil(self, onay):
        yol = self.d["eski_exe"]
        self._degistir(eski_exe=None)
        if onay and yol:
            if not gun.geri_donusume_tasi(Path(yol)):
                self.bildir("Eski sürüm taşınamadı; dosyayı elle silebilirsin.")

    def kapanabilir(self):
        """Yükleme sürerken pencere kapatılmak istenirse uyarılır."""
        if self.d["yukleme"]["calisiyor"]:
            self.bildir("Yükleme sürüyor; bitmeden kapatma.")
            return False
        return True

    # ───────────── eylem dağıtıcı (ön yüz düğmeleri)
    def eylem(self, ad, veri):
        arka = lambda f, *a: threading.Thread(target=f, args=a, daemon=True).start()  # noqa: E731
        if ad == "yenile":
            arka(self.yenile)
        elif ad == "port_sec":
            arka(self.port_sec, veri.get("port"))
        elif ad == "yukle":
            arka(self.yukle, "gomulu")
        elif ad == "dosyadan":
            yol = veri.get("yol") or dosya_sec(self.d["proje"]["esptool"])
            if yol:
                arka(self.yukle, "dosya", yol)
        elif ad == "denetle":
            arka(self.denetle, True)
        elif ad == "sonra":
            self.sonra()
        elif ad == "simdi_yukle":
            arka(self.guncelleme_kur)
        elif ad == "test":
            arka(self.test, veri.get("id"))
        elif ad == "seri_ekran":
            arka(self.seri_ekran, bool(veri.get("ac")))
        elif ad == "ac":
            arka(self.adres_ac, veri.get("tur"))
        elif ad == "eski_sil":
            self.eski_exe_sil(bool(veri.get("onay")))
        elif ad == "bildirim_kapat":
            self._degistir(bildirim="")
        elif ad == "yukleme_kapat":
            self._yukleme(hata="", tamam="")
        else:
            return False
        return True


def dosya_sec(esptool):
    """Windows'un kendi dosya seçme kutusu (arka uçta; JS köprüsü yok)."""
    if os.name != "nt":
        return None
    import ctypes
    from ctypes import wintypes

    class OPENFILENAMEW(ctypes.Structure):
        _fields_ = [("lStructSize", wintypes.DWORD), ("hwndOwner", wintypes.HWND), ("hInstance", wintypes.HINSTANCE),
                    ("lpstrFilter", wintypes.LPCWSTR), ("lpstrCustomFilter", wintypes.LPWSTR), ("nMaxCustFilter", wintypes.DWORD),
                    ("nFilterIndex", wintypes.DWORD), ("lpstrFile", wintypes.LPWSTR), ("nMaxFile", wintypes.DWORD),
                    ("lpstrFileTitle", wintypes.LPWSTR), ("nMaxFileTitle", wintypes.DWORD), ("lpstrInitialDir", wintypes.LPCWSTR),
                    ("lpstrTitle", wintypes.LPCWSTR), ("Flags", wintypes.DWORD), ("nFileOffset", wintypes.WORD),
                    ("nFileExtension", wintypes.WORD), ("lpstrDefExt", wintypes.LPCWSTR), ("lCustData", wintypes.LPARAM),
                    ("lpfnHook", ctypes.c_void_p), ("lpTemplateName", wintypes.LPCWSTR), ("pvReserved", ctypes.c_void_p),
                    ("dwReserved", wintypes.DWORD), ("FlagsEx", wintypes.DWORD)]

    tampon = ctypes.create_unicode_buffer(1024)
    o = OPENFILENAMEW()
    o.lStructSize = ctypes.sizeof(o)
    o.lpstrFilter = "Yazılım dosyası (*.bin;*.hex)\0*.bin;*.hex\0Tüm dosyalar\0*.*\0\0" if esptool else \
        "Yazılım dosyası (*.hex;*.bin)\0*.hex;*.bin\0Tüm dosyalar\0*.*\0\0"
    o.lpstrFile, o.nMaxFile = ctypes.cast(tampon, wintypes.LPWSTR), 1024
    o.lpstrTitle = "Yazılım dosyasını seç"
    o.Flags = 0x1000 | 0x800 | 0x8     # FILEMUSTEXIST | PATHMUSTEXIST | NOCHANGEDIR
    return tampon.value if ctypes.windll.comdlg32.GetOpenFileNameW(ctypes.byref(o)) else None


# ───────────────────────────── HTTP
def sunucu_olustur(uyg: Uygulama, web_dizin: Path, ortak_dizin: Path, port=0):
    web_dizin, ortak_dizin = Path(web_dizin).resolve(), Path(ortak_dizin).resolve()

    class Istek(BaseHTTPRequestHandler):
        protocol_version = "HTTP/1.1"

        def log_message(self, *a):
            pass

        def _yetkili(self, sorgu):
            if sorgu.get("k", [""])[0] == uyg.anahtar or self.headers.get("X-Oturum") == uyg.anahtar:
                return True
            return f"fab_oturum={uyg.anahtar}" in (self.headers.get("Cookie") or "")

        def _yanit(self, kod, govde=b"", tur="application/json", basliklar=()):
            if isinstance(govde, (dict, list)):
                govde = json.dumps(govde, ensure_ascii=False).encode()
            elif isinstance(govde, str):
                govde = govde.encode()
            self.send_response(kod)
            self.send_header("Content-Type", tur)
            self.send_header("Content-Length", str(len(govde)))
            self.send_header("Cache-Control", "no-store")
            for k, v in basliklar:
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(govde)

        def _dosya(self, kok: Path, ad: str):
            yol = (kok / ad).resolve()
            if kok not in yol.parents or not yol.is_file():
                return self._yanit(404, "Yok", "text/plain; charset=utf-8")
            tur = mimetypes.guess_type(yol.name)[0] or "application/octet-stream"
            if tur.startswith("text/") or tur.endswith("javascript"):
                tur += "; charset=utf-8"
            self._yanit(200, yol.read_bytes(), tur)

        def do_GET(self):
            u = urlparse(self.path)
            sorgu = parse_qs(u.query)
            if not self._yetkili(sorgu):                       # anahtarsız istek reddedilir
                return self._yanit(403, "Yetkisiz", "text/plain; charset=utf-8")
            if u.path == "/":
                cerez = f"fab_oturum={uyg.anahtar}; Path=/; HttpOnly; SameSite=Strict"
                return self._yanit(200, (web_dizin / "index.html").read_bytes(), "text/html; charset=utf-8",
                                   [("Set-Cookie", cerez)])
            if u.path.startswith("/web/"):
                return self._dosya(web_dizin, u.path[5:])
            if u.path.startswith("/shared/"):
                return self._dosya(ortak_dizin, u.path[8:])
            if u.path == "/api/durum":
                return self._yanit(200, uyg.durum())
            if u.path == "/api/qr.svg":
                return self._yanit(200, qr_svg(f"WIFI:T:nopass;S:{uyg.u.get('ap_adi', '')};;"), "image/svg+xml")
            if u.path == "/api/olaylar":
                return self._olaylar()
            self._yanit(404, "Yok", "text/plain; charset=utf-8")

        def do_POST(self):
            u = urlparse(self.path)
            if not self._yetkili(parse_qs(u.query)):
                return self._yanit(403, "Yetkisiz", "text/plain; charset=utf-8")
            n = int(self.headers.get("Content-Length") or 0)
            try:
                veri = json.loads(self.rfile.read(n) or b"{}")
            except ValueError:
                veri = {}
            if u.path == "/api/eylem":
                return self._yanit(200, {"ok": bool(uyg.eylem(str(veri.get("ad")), veri))})
            self._yanit(404, "Yok", "text/plain; charset=utf-8")

        def _olaylar(self):
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Connection", "close")
            self.end_headers()
            q = queue.Queue(maxsize=500)
            uyg._dinleyiciler.append(q)
            try:
                self._olay("durum", uyg.durum())
                while True:
                    try:
                        tur, veri = q.get(timeout=15)
                        self._olay(tur, veri)
                    except queue.Empty:
                        self.wfile.write(b": canli\n\n")
                        self.wfile.flush()
            except (BrokenPipeError, ConnectionError, OSError):
                pass
            finally:
                uyg._dinleyiciler.remove(q)

        def _olay(self, tur, veri):
            self.wfile.write(f"event: {tur}\ndata: {json.dumps(veri, ensure_ascii=False)}\n\n".encode())
            self.wfile.flush()

    sunucu = ThreadingHTTPServer(("127.0.0.1", port), Istek)     # yalnızca yerel adres, boş port
    sunucu.daemon_threads = True
    return sunucu


def qr_svg(metin: str) -> str:
    try:
        import io

        import segno
        cikti = io.BytesIO()
        segno.make(metin, error="m").save(cikti, kind="svg", scale=4, border=2, xmldecl=False, svgns=True)
        return cikti.getvalue().decode()
    except Exception:  # noqa: BLE001
        return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"/>'


def adres(sunucu, uyg):
    return f"http://127.0.0.1:{sunucu.server_address[1]}/?k={uyg.anahtar}"
