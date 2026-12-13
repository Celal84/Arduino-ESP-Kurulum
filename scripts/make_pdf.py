#!/usr/bin/env python3
"""A4 PDF kılavuz: şemalar (vektör), sipariş listesi, kablo tablosu, QR, uygulama ekranları, sorun giderme.
HTML → PDF (Chrome); yazılar DejaVu Sans ile basılır.
Kullanım: python scripts/make_pdf.py <donanim.yaml> <çıktı klasörü> [--ekranlar klasör]"""
from __future__ import annotations

import argparse
import base64
import io
import sys
from html import escape
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ekran_al import tarayici_ac
from ortak import donanim_oku, etkin_ozellikler, kart_profili, parca_listesi
from sema import UYARI, kablolar, sema_svg
from senaryo import senaryo

STIL = """
@page{size:A4;margin:16mm 15mm}
body{font-family:"DejaVu Sans","Noto Sans",sans-serif;font-size:10.5pt;line-height:1.45;color:#111}
h1{font-size:26pt;margin:0} h2{font-size:15pt;margin:16pt 0 6pt;padding-bottom:3pt;border-bottom:2px solid #1f3a5f;break-after:avoid}
.alt{color:#555;margin:2pt 0 10pt} table{width:100%;border-collapse:collapse;margin:4pt 0} th,td{border:1px solid #c7c7cc;padding:4pt 6pt;text-align:left}
th{background:#eef1f6} .uyari{border-left:5px solid #e5372a;background:#ffe9e6;padding:6pt 9pt;margin:6pt 0;font-weight:bold}
.sema svg{width:100%;height:auto;border:1px solid #c7c7cc;border-radius:6px} .renk{display:inline-block;width:10pt;height:10pt;border-radius:50%;vertical-align:-1pt;margin-right:4pt}
.ekranlar{display:flex;gap:10pt;flex-wrap:wrap} .ekranlar figure{margin:0;width:31%;break-inside:avoid} .ekranlar img{width:100%;border:1px solid #c7c7cc;border-radius:10px}
figcaption{font-size:8.5pt;color:#555;text-align:center;margin-top:2pt} .qr{width:38mm;float:right;margin:0 0 6pt 10pt} .qr svg{width:100%;height:auto}
section{break-inside:auto} .sayfa-basi{break-before:page} ol,ul{margin:4pt 0;padding-left:16pt}
"""


def html(d, ekranlar: Path) -> str:
    profil = kart_profili(d["kart"]["model"])
    oz = etkin_ozellikler(d, profil)
    sen = senaryo(d)
    kb = kablolar(d, profil)
    ad, kisa = d["proje"]["ad"], d["proje"]["kisa_ad"]
    s = [f'<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>{escape(ad)} kılavuzu</title><style>{STIL}</style></head><body>',
         f'<h1>{escape(ad)}</h1><p class="alt">Kurulum kılavuzu · v{sen["surum"]} · {escape(profil["ad"])}</p>']
    if profil["destek"] == "deneysel":
        s.append('<p class="uyari">Bu kart DENEYSEL destekleniyor: yalnızca USB ile yüklenir, kartta denenmedi.</p>')

    s.append("<h2>1. Parçalar ve sipariş listesi</h2><table><tr><th>Adet</th><th>Parça</th><th>Not</th></tr>")
    for p in parca_listesi(d, profil):
        nt = ("Lehim gerekir. " if p["lehim"] else "") + (p["not"] or "")
        s.append(f"<tr><td>{p['adet']}</td><td>{escape(p['ad'])}</td><td>{escape(nt)}</td></tr>")
    s.append("</table>")

    s.append(f'<h2>2. Bağlantı şeması</h2><p class="uyari">{UYARI}</p>'
             "<p>Şema mantıksaldır: kartın fotoğrafı değil, hangi ucun hangi pine gittiğini gösterir. "
             "Önce kartı yalnız dene; modülleri tek tek takıp test et.</p>"
             f'<div class="sema">{sema_svg(d, profil, baslik=False)}</div>')
    s.append("<table><tr><th>#</th><th>Modül</th><th>Modül ucu</th><th>Kart pini</th><th>Kablo</th><th>Not</th></tr>")
    for k in kb:
        nt = {"seviye": "Seviye dönüştürücüden geçer", "bolucu": "Gerilim bölücüden geçer"}.get(k["donusturucu"], "")
        s.append(f"<tr><td>{k['sira'] + 1}</td><td>{escape(k['modul_adi'])}</td><td>{escape(k['modul_pini'])}</td>"
                 f"<td><b>{escape(k['kart_pini'])}</b></td><td><span class='renk' style='background:{k['renk']}'></span>"
                 f"{escape(k['renk_adi'])}</td><td>{nt}</td></tr>")
    s.append("</table>")

    guc = next(x for x in sen["sahneler"] if x["bolum"] == "Güç")
    s.append('<h2>3. Güç ve kutup uyarıları</h2><ul>' + "".join(f"<li>{escape(x)}</li>" for x in guc["gorsel"]["satirlar"]) + "</ul>")

    def ekran(dosya, yazi):
        yol = ekranlar / dosya
        if not yol.exists():
            return ""
        return (f'<figure><img src="data:image/png;base64,{base64.b64encode(yol.read_bytes()).decode()}">'
                f"<figcaption>{escape(yazi)}</figcaption></figure>")

    s.append(f'<h2 class="sayfa-basi">4. Yazılımı yükleme (Windows uygulaması)</h2><ol>'
             f"<li><b>{escape(kisa)}_v{sen['surum']}_setup.exe</b> dosyasını indir ve çalıştır; uygulama kurulur ve açılır.</li>"
             "<li>Kartı USB <b>veri</b> kablosuyla tak; Cihaz bölümünde port görünür.</li>"
             "<li><b>Yükle</b>'ye bas ve onayla. Yazılım uygulamanın içindedir, internet gerekmez.</li>"
             "<li>Çubuk dolunca uygulama karttaki sürümü okuyup doğrular.</li></ol>"
             '<div class="ekranlar">' + ekran("ana-acik.png", "Ana ekran") + ekran("cihaz-acik.png", "Bağlı kart ve port")
             + ekran("test-acik.png", "Donanım testi") + "</div>")

    n = 5
    if oz["wifi"]:
        ap = f"{kisa}-Kurulum"
        try:
            import segno
            tampon = io.BytesIO()
            segno.make(f"WIFI:T:nopass;S:{ap};;", error="m").save(tampon, kind="svg", scale=4, border=2, xmldecl=False, svgns=True)
            qr = f'<div class="qr">{tampon.getvalue().decode()}</div>'
        except Exception:  # noqa: BLE001
            qr = ""
        s.append(f"<h2>{n}. Wi-Fi kurulumu</h2>{qr}<ol><li>Kart açılınca <b>{escape(ap)}</b> ağını yayınlar.</li>"
                 "<li>Telefonla bu ağa bağlan ya da yandaki kodu okut.</li>"
                 "<li>Açılan sayfada kendi Wi-Fi ağını seç, şifresini yaz. Şifre yalnızca cihazda saklanır.</li>"
                 f"<li>Kart yeniden başlar. Panel: <b>http://{escape(kisa.lower())}.local</b></li></ol>"
                 "<p>Panelde: güncelleme (yalnızca “Güncelle” düğmesiyle), donanım testi, arıza tespiti, olay günlüğü.</p>")
        n += 1
    s.append(f"<h2>{n}. Donanım testi</h2><p>Uygulamada <b>Donanım testi</b> sayfasını aç, modüllere tek tek dokun. "
             "Yeşil: çalışıyor. Kırmızı: o modülün kablolarını şemadan yeniden denetle.</p>")
    s.append(f"<h2>{n + 1}. Güncelleme</h2><p>Uygulama her açılışta yeni sürüme bakar. Varsa alttan bir kutu çıkar: "
             "<b>Şimdi yükle</b> ya da <b>Sonra</b>. İstediğin zaman <b>Güncellemeyi denetle</b> satırına basabilirsin.</p>"
             '<div class="ekranlar">' + ekran("guncelleme-acik.png", "Yeni sürüm kutusu") + ekran("ana-koyu.png", "Koyu mod") + "</div>")
    s.append(f"<h2>{n + 2}. Sorun giderme</h2><table><tr><th>Belirti</th><th>Ne yapmalı</th></tr>"
             "<tr><td>Kart listede görünmüyor</td><td>Veri kablosu kullan (şarj kablosu olmaz); başka USB girişini dene.</td></tr>"
             "<tr><td>Bilinmeyen aygıt</td><td>Kartın USB çipinin sürücüsünü kur (CH340 ya da CP210x).</td></tr>"
             "<tr><td>Yükleme başlamıyor</td><td>ESP: BOOT düğmesini basılı tutarak yeniden dene. Portu kullanan diğer programları kapat.</td></tr>"
             "<tr><td>Kart sürekli yeniden başlıyor</td><td>Besleme yetersiz: en az 5V 2A adaptör; powerbank düşük akımda kapanır.</td></tr>"
             "<tr><td>Windows Defender uyarısı</td><td>“Ek bilgi” → “Yine de çalıştır”. Dosyayı yalnızca projenin GitHub sayfasından indir.</td></tr>"
             "</table></body></html>")
    return "\n".join(s)


def uret(donanim_yolu, cikti: Path, ekranlar: Path, taban_ad: str | None = None):
    from playwright.sync_api import sync_playwright
    cikti, ekranlar = Path(cikti).resolve(), Path(ekranlar).resolve()
    d = donanim_oku(donanim_yolu)
    taban_ad = taban_ad or f"{d['proje']['kisa_ad']}_v{senaryo(d)['surum']}"
    hedef = cikti / f"{taban_ad}_kilavuz.pdf"
    with sync_playwright() as p:
        tarayici = tarayici_ac(p)
        sayfa = tarayici.new_page()
        sayfa.set_content(html(d, ekranlar), wait_until="load")
        sayfa.pdf(path=str(hedef), format="A4", print_background=True, prefer_css_page_size=True)
        tarayici.close()
    print(f"Kılavuz: {hedef.name} · {hedef.stat().st_size // 1024} KB")
    return hedef


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("donanim")
    a.add_argument("cikti")
    a.add_argument("--ekranlar")
    n = a.parse_args()
    uret(n.donanim, Path(n.cikti), Path(n.ekranlar or Path(n.cikti) / "ekranlar"))
