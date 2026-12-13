#!/usr/bin/env python3
"""Font denetimi: "ğ ş ı İ ö ü ç" içeren örnek çıktı kutucuksuz üretilmeli (şema ve PDF yazıları için).
DejaVu Sans dosyasını bulur; her Türkçe harfin fontta gerçekten çizimi olduğunu doğrular ve örnek PNG yazar."""
from __future__ import annotations

import sys
from pathlib import Path

ORNEK = "ğ ş ı İ ö ü ç Ğ Ş Ö Ü Ç"
ADAYLAR = ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
           "C:/Windows/Fonts/segoeui.ttf"]


def denetle(cikti: Path | None = None):
    from PIL import Image, ImageDraw, ImageFont
    yol = next((a for a in ADAYLAR if Path(a).exists()), None)
    if not yol:
        return ["DejaVu Sans bulunamadı (fonts-dejavu-core kurulmalı)."]
    font = ImageFont.truetype(yol, 48)
    kutucuk = font.getmask("\uffff").getbbox(), bytes(font.getmask("\uffff"))
    hatalar = [f"Fontta '{c}' harfi yok (kutucuk çıkar)." for c in ORNEK.replace(" ", "")
               if (font.getmask(c).getbbox(), bytes(font.getmask(c))) == kutucuk or font.getmask(c).getbbox() is None]
    if cikti:
        resim = Image.new("RGB", (900, 110), "white")
        ImageDraw.Draw(resim).text((20, 20), ORNEK, font=font, fill="black")
        resim.save(cikti)
    return hatalar


if __name__ == "__main__":
    h = denetle(Path(sys.argv[1]) if len(sys.argv) > 1 else None)
    for x in h:
        print("HATA:", x)
    print(f"Font denetimi: {len(h)} hata.")
    sys.exit(1 if h else 0)
