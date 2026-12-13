"""Seri port yöneticisi — porta dokunan TEK yer.
Kurallar:
  • Port taraması portu AÇMADAN, işletim sisteminin cihaz listesinden yapılır.
  • VER yalnızca: yeni port takılınca bir kez, yükleme bitince, kullanıcı yenile/test'e basınca.
    Arka planda periyodik port açma YOK (Uno/Nano her açılışta sıfırlanır).
  • dtr_reset kartlarda port açıldıktan sonra kartın açılması beklenir (~2 sn), sonra komut gönderilir.
  • Portu aynı anda tek iş kullanır: yükleme öncesi "Seri ekran" ve diğer bağlantılar kapatılır."""
from __future__ import annotations

import threading
import time

BILINEN_VID = {0x10C4, 0x1A86, 0x0403, 0x2341, 0x2A03, 0x303A, 0x239A, 0x1B4F}
ACILIS_BEKLEME = 2.0


def _os_listele():
    from serial.tools import list_ports
    return [{"port": p.device, "aciklama": p.description or "", "vid": p.vid, "pid": p.pid} for p in list_ports.comports()]


def _os_ac(port, hiz, zaman_asimi=0.2):
    import serial
    return serial.Serial(port, hiz, timeout=zaman_asimi)


class PortMesgul(Exception):
    pass


class SeriYonetici:
    def __init__(self, dtr_reset=True, listele=None, ac=None, bekle=time.sleep, hiz=115200):
        self.dtr_reset, self.hiz = dtr_reset, hiz
        self._listele, self._ac, self._bekle = listele or _os_listele, ac or _os_ac, bekle
        self._kilit = threading.RLock()
        self._bilinen: set[str] = set()
        self._ekran = None            # açık "Seri ekran" bağlantısı
        self._ekran_port = None
        self._ekran_is = None
        self._ekran_dur = threading.Event()
        self._bekleyen = None         # ekran açıkken komut yanıtını bekleyen liste
        self.satir_geldi = lambda satir: None
        self.yukleme_suruyor = False

    # ── Tarama: port AÇILMAZ
    def tara(self):
        portlar = self._listele()
        portlar.sort(key=lambda p: (p.get("vid") not in BILINEN_VID, p["port"]))
        return portlar

    def yeni_portlar(self):
        """Son taramadan beri takılan portlar (her port için bir kez döner)."""
        simdi = {p["port"] for p in self.tara()}
        yeni = simdi - self._bilinen
        self._bilinen = simdi
        return sorted(yeni)

    @staticmethod
    def kart_portu(portlar, tercih=None):
        if tercih and any(p["port"] == tercih for p in portlar):
            return tercih
        adaylar = [p for p in portlar if p.get("vid") in BILINEN_VID] or [p for p in portlar if p.get("vid")]
        return adaylar[0]["port"] if adaylar else None

    # ── Komut: tek satır gönder, OK:/ERR: gelene kadar oku
    def komut(self, port, satir, zaman_asimi=4.0):
        """(ok, son_satir, veri_satirlari). Port meşgulse PortMesgul."""
        with self._kilit:
            if self.yukleme_suruyor:
                raise PortMesgul("Yükleme sürüyor")
            if self._ekran is not None and self._ekran_port == port:
                return self._ekran_uzerinden(satir, zaman_asimi)
            baglanti = self._ac(port, self.hiz)
            try:
                if self.dtr_reset:
                    self._bekle(ACILIS_BEKLEME)       # kart port açılınca sıfırlandı; açılmasını bekle
                try:
                    baglanti.reset_input_buffer()
                except Exception:
                    pass
                baglanti.write((satir + "\n").encode())
                return self._yanit_oku(baglanti.readline, zaman_asimi)
            finally:
                baglanti.close()

    @staticmethod
    def _yanit_oku(satir_oku, zaman_asimi):
        veri, bitis = [], time.monotonic() + zaman_asimi
        while time.monotonic() < bitis:
            ham = satir_oku()
            if not ham:
                continue
            s = ham.decode("utf-8", "replace").strip() if isinstance(ham, bytes) else ham
            if s.startswith("OK:") or s.startswith("ERR:"):
                return s.startswith("OK:"), s, veri
            if s and not s.startswith("#"):
                veri.append(s)
        return False, "", veri

    def _ekran_uzerinden(self, satir, zaman_asimi):
        kuyruk = []
        olay = threading.Event()
        self._bekleyen = (kuyruk, olay)
        try:
            self._ekran.write((satir + "\n").encode())
            bitis = time.monotonic() + zaman_asimi
            veri = []
            while time.monotonic() < bitis:
                olay.wait(0.05)
                olay.clear()
                while kuyruk:
                    s = kuyruk.pop(0)
                    if s.startswith("OK:") or s.startswith("ERR:"):
                        return s.startswith("OK:"), s, veri
                    if s and not s.startswith("#"):
                        veri.append(s)
            return False, "", veri
        finally:
            self._bekleyen = None

    def ver_sor(self, port):
        """Karttaki sürüm: {'ad','surum','kart'} ya da None."""
        try:
            ok, son, _ = self.komut(port, "VER")
        except PortMesgul:
            raise
        except Exception:
            return None
        parca = son.split()
        if not ok or len(parca) < 3 or parca[0] != "OK:VER":
            return None
        return {"ad": parca[1], "surum": parca[2], "kart": parca[3] if len(parca) > 3 else ""}

    def modulleri_sor(self, port):
        ok, _son, veri = self.komut(port, "LIST")
        sonuc = []
        for s in veri:
            if s.startswith("MOD:"):
                mid, _tur, ad = (s[4:].split(";", 2) + ["", ""])[:3]
                sonuc.append({"id": mid, "ad": ad})
        return sonuc if ok else None

    def test(self, port, mid):
        ok, son, _ = self.komut(port, f"TEST {mid}", zaman_asimi=9.0)
        return ok, (son.split(" ", 2) + ["", ""])[2] if son else "CEVAP_YOK"

    # ── Seri ekran (canlı günlük)
    def ekran_acik(self):
        return self._ekran is not None

    def ekran_ac(self, port):
        with self._kilit:
            if self.yukleme_suruyor:
                raise PortMesgul("Yükleme sürüyor")
            if self._ekran is not None:
                return
            self._ekran = self._ac(port, self.hiz)
            self._ekran_port = port
            self._ekran_dur.clear()
            self._ekran_is = threading.Thread(target=self._ekran_oku, daemon=True)
            self._ekran_is.start()

    def _ekran_oku(self):
        baglanti = self._ekran
        while not self._ekran_dur.is_set():
            try:
                ham = baglanti.readline()
            except Exception:
                break
            if not ham:
                continue
            s = ham.decode("utf-8", "replace").rstrip("\r\n")
            bekleyen = self._bekleyen
            if bekleyen:
                bekleyen[0].append(s.strip())
                bekleyen[1].set()
            self.satir_geldi(s)

    def ekran_kapat(self):
        with self._kilit:
            if self._ekran is None:
                return False
            self._ekran_dur.set()
            try:
                self._ekran.close()
            except Exception:
                pass
            if self._ekran_is and self._ekran_is is not threading.current_thread():
                self._ekran_is.join(timeout=1.0)
            self._ekran = self._ekran_is = self._ekran_port = None
            return True

    # ── Yükleme: port tek işin
    def yukleme_basla(self):
        """Yükleme öncesi tüm bağlantıları kapatır. Seri ekran açık idiyse True döner (sonra yeniden açmak için)."""
        with self._kilit:
            acikti = self.ekran_kapat()
            self.yukleme_suruyor = True
            return acikti

    def yukleme_bitti(self):
        self.yukleme_suruyor = False

    def dokun_1200(self, port, bekleme=8.0):
        """1200 bps aç-kapa sıfırlaması; yeni COM portunun gelmesini bekler ve onu döndürür."""
        once = {p["port"] for p in self._listele()}
        try:
            b = self._ac(port, 1200)
            try:
                b.dtr = False
            except Exception:
                pass
            b.close()
        except Exception:
            pass
        bitis = time.monotonic() + bekleme
        kayboldu = False
        while time.monotonic() < bitis:
            self._bekle(0.25)
            simdi = {p["port"] for p in self._listele()}
            yeni = simdi - once
            if yeni:
                return sorted(yeni)[0]
            if port not in simdi:
                kayboldu = True
            elif kayboldu:
                return port               # aynı adla geri geldi
        return port
