#!/usr/bin/env python3
"""video/senaryo.yaml → mp4 + zaman damgalı .srt.
Slaytlar HTML'den (Chrome, 1920x1080) PNG'ye çevrilir; şemalar aynı SVG'dir. Seslendirme: ücretsiz edge-tts
(tr-TR-EmelNeural / AhmetNeural); ELEVENLABS_API_KEY varsa ElevenLabs. Seslendirme hata verirse derleme DÜŞMEZ:
yalnızca altyazılı video üretilir ve out/medya_notu.txt dosyasına yazılır (release notuna girer).
Kullanım: python scripts/make_video.py <donanim.yaml> <çıktı klasörü> [--ekranlar klasör]"""
from __future__ import annotations

import argparse
import asyncio
import base64
import json
import os
import re
import subprocess
import sys
import urllib.request
from html import escape
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from ekran_al import tarayici_ac
from ortak import donanim_oku, kart_profili
from sema import UYARI, sema_svg
from senaryo import senaryo

STIL = """
*{box-sizing:border-box} html,body{margin:0;width:1920px;height:1080px;overflow:hidden}
body{font-family:"DejaVu Sans","Noto Sans",sans-serif;background:#f2f2f7;color:#111;display:flex;flex-direction:column}
.ust{height:84px;background:#1f3a5f;color:#fff;display:flex;align-items:center;justify-content:space-between;padding:0 56px;font-size:30px}
.ust b{font-size:32px} h1{margin:34px 56px 0;font-size:58px;line-height:1.15}
.govde{flex:1;min-height:0;margin:26px 56px 0;display:flex;gap:48px;align-items:center;justify-content:center}
.alt{min-height:150px;margin:18px 56px 34px;padding:22px 30px;border-radius:22px;background:#fff;font-size:33px;line-height:1.35}
.kapak{flex-direction:column;text-align:center} .kapak .buyuk{font-size:120px;font-weight:bold} .kapak .kucuk{font-size:44px;color:#555;margin-top:20px}
ul{margin:0;padding:0;list-style:none;width:100%;columns:var(--kolon,1);column-gap:40px}
li{break-inside:avoid;margin:0 0 16px;padding:20px 28px;border-radius:18px;background:#fff;font-size:36px}
.uyari li{border-left:14px solid #e5372a} .uyari li:first-child{background:#ffe9e6;font-weight:bold}
.sema{width:100%;height:100%;display:flex;align-items:center;justify-content:center}
.sema svg{max-width:100%;max-height:100%;border-radius:20px}
.ekran img{height:100%;border-radius:36px;box-shadow:0 12px 50px rgba(0,0,0,.25)} .ekran{height:100%}
.not{color:#b3261e;font-size:28px;margin:10px 56px 0;font-weight:bold}
"""


def slayt_html(sahne, d, profil, ekranlar: Path, sira, toplam) -> str:
    g = sahne["gorsel"]
    tur = g["tur"]
    ek = ""
    if tur == "kapak":
        govde = f'<div class="govde kapak"><div class="buyuk">{escape(sahne["baslik"])}</div><div class="kucuk">{escape(g["alt"])}</div></div>'
    elif tur in ("liste", "uyari"):
        kolon = 2 if len(g["satirlar"]) > 5 else 1
        govde = (f'<div class="govde {tur}"><ul style="--kolon:{kolon}">'
                 + "".join(f"<li>{escape(x)}</li>" for x in g["satirlar"]) + "</ul></div>")
    elif tur == "sema":
        govde = f'<div class="govde"><div class="sema">{sema_svg(d, profil, vurgu=g.get("vurgu"), baslik=False)}</div></div>'
        ek = f'<div class="not">{UYARI}</div>'
    else:
        yol = ekranlar / g["dosya"]
        if yol.exists():
            veri = base64.b64encode(yol.read_bytes()).decode()
            govde = f'<div class="govde"><div class="ekran"><img src="data:image/png;base64,{veri}"></div></div>'
        else:
            govde = '<div class="govde"></div>'
    baslik = "" if tur == "kapak" else f"<h1>{escape(sahne['baslik'])}</h1>"
    return (f'<!doctype html><html lang="tr"><head><meta charset="utf-8"><style>{STIL}</style></head><body>'
            f'<div class="ust"><b>{escape(d["proje"]["ad"])}</b><span>{escape(sahne["bolum"])} · {sira}/{toplam}</span></div>'
            f'{baslik}{ek}{govde}<div class="alt">{escape(sahne["metin"])}</div></body></html>')


def slaytlari_ciz(sahneler, d, profil, ekranlar, hedef: Path):
    from playwright.sync_api import sync_playwright
    yollar = []
    with sync_playwright() as p:
        tarayici = tarayici_ac(p)
        sayfa = tarayici.new_page(viewport={"width": 1920, "height": 1080})
        for i, s in enumerate(sahneler):
            sayfa.set_content(slayt_html(s, d, profil, ekranlar, i + 1, len(sahneler)), wait_until="load")
            yol = hedef / f"slayt{i:03d}.png"
            sayfa.screenshot(path=str(yol))
            yollar.append(yol)
        tarayici.close()
    return yollar


def seslendir(metin: str, ses: str, yol: Path):
    """mp3 üretir. Başarısızsa istisna fırlatır (çağıran yakalar)."""
    anahtar = os.environ.get("ELEVENLABS_API_KEY")
    if anahtar:                                         # isteğe bağlı: ElevenLabs
        kimlik = os.environ.get("ELEVENLABS_VOICE_ID", "21m00Tcm4TlvDq8ikWAM")
        istek = urllib.request.Request(
            f"https://api.elevenlabs.io/v1/text-to-speech/{kimlik}",
            data=json.dumps({"text": metin, "model_id": "eleven_multilingual_v2"}).encode(),
            headers={"xi-api-key": anahtar, "Content-Type": "application/json", "Accept": "audio/mpeg"})
        with urllib.request.urlopen(istek, timeout=60) as y:
            yol.write_bytes(y.read())
        return
    import edge_tts
    asyncio.run(asyncio.wait_for(edge_tts.Communicate(metin, ses).save(str(yol)), timeout=60))
    if not yol.exists() or yol.stat().st_size < 500:
        raise RuntimeError("boş ses dosyası")


def ffmpeg():
    import imageio_ffmpeg
    return imageio_ffmpeg.get_ffmpeg_exe()


def sure(yol: Path) -> float:
    cikti = subprocess.run([ffmpeg(), "-i", str(yol)], capture_output=True, text=True, errors="replace").stderr
    m = re.search(r"Duration: (\d+):(\d+):([\d.]+)", cikti)
    return int(m.group(1)) * 3600 + int(m.group(2)) * 60 + float(m.group(3)) if m else 0.0


def zaman(sn: float) -> str:
    ms = int(round(sn * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def altyazi(sahneler, sureler) -> str:
    """Zaman damgalı .srt: her sahnenin metni cümlelere bölünür, süre harf sayısına göre paylaştırılır."""
    cikti, t, n = [], 0.0, 1
    for s, sn in zip(sahneler, sureler):
        cumleler = [c.strip() for c in re.split(r"(?<=[.!?:])\s+", s["metin"]) if c.strip()]
        toplam = sum(len(c) for c in cumleler) or 1
        for c in cumleler:
            pay = sn * len(c) / toplam
            cikti.append(f"{n}\n{zaman(t)} --> {zaman(t + pay)}\n{c}\n")
            t += pay
            n += 1
    return "\n".join(cikti)


def uret(donanim_yolu, cikti: Path, ekranlar: Path, taban_ad: str | None = None):
    cikti, ekranlar = Path(cikti).resolve(), Path(ekranlar).resolve()
    d = donanim_oku(donanim_yolu)
    profil = kart_profili(d["kart"]["model"])
    sen = senaryo(d)
    sahneler = sen["sahneler"]
    taban_ad = taban_ad or f"{d['proje']['kisa_ad']}_v{sen['surum']}"
    gecici = cikti / "_video"
    gecici.mkdir(parents=True, exist_ok=True)
    slaytlar = slaytlari_ciz(sahneler, d, profil, ekranlar, gecici)

    ses_var, ses_notu = sen["ses"] not in ("yok", "", None), ""
    sureler, parcalar = [], []
    for i, (s, png) in enumerate(zip(sahneler, slaytlar)):
        mp3, sn = gecici / f"ses{i:03d}.mp3", 0.0
        if ses_var:
            try:
                seslendir(s["metin"], sen["ses"], mp3)
                sn = sure(mp3)
            except Exception as e:  # noqa: BLE001  — derlemeyi düşürme
                ses_var = False
                ses_notu = f"Seslendirme üretilemedi ({type(e).__name__}); video yalnızca altyazılıdır."
                print("UYARI:", ses_notu, e)
        if not sn:
            sn = max(4.0, len(s["metin"]) / 15.0)
        else:
            sn += 0.7
        parca = gecici / f"parca{i:03d}.mp4"
        ses_girdi = ["-i", str(mp3)] if (ses_var and mp3.exists() and sure(mp3)) else ["-f", "lavfi", "-i", "anullsrc=r=44100:cl=stereo"]
        subprocess.run([ffmpeg(), "-y", "-loglevel", "error", "-loop", "1", "-framerate", "10", "-i", str(png), *ses_girdi,
                        "-t", f"{sn:.2f}", "-c:v", "libx264", "-preset", "veryfast", "-tune", "stillimage", "-pix_fmt", "yuv420p",
                        "-vf", "scale=1920:1080", "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-ac", "2", "-af", "apad",
                        str(parca)], check=True)
        sureler.append(sn)
        parcalar.append(parca)
    liste = gecici / "liste.txt"
    liste.write_text("".join(f"file '{p.name}'\n" for p in parcalar), encoding="utf-8")
    mp4 = cikti / f"{taban_ad}.mp4"
    subprocess.run([ffmpeg(), "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(liste), "-c", "copy",
                    "-movflags", "+faststart", str(mp4)], check=True, cwd=str(gecici))
    (cikti / f"{taban_ad}.srt").write_text(altyazi(sahneler, sureler), encoding="utf-8")
    if ses_notu:
        (cikti / "medya_notu.txt").write_text(ses_notu + "\n", encoding="utf-8")
    for f in gecici.iterdir():
        f.unlink()
    gecici.rmdir()
    print(f"Video: {mp4.name} · {len(sahneler)} sahne · {sum(sureler):.0f} sn · ses={'var' if ses_var else 'yok'}")
    return mp4


if __name__ == "__main__":
    a = argparse.ArgumentParser()
    a.add_argument("donanim")
    a.add_argument("cikti")
    a.add_argument("--ekranlar")
    n = a.parse_args()
    uret(n.donanim, Path(n.cikti), Path(n.ekranlar or Path(n.cikti) / "ekranlar"))
