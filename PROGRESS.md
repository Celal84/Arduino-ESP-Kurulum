# İLERLEME

Oturum yarıda kalırsa buradan devam edilir. Her faz bitince güncellenir.

## Başlangıç (repo temizliği)
- Repo yanlış şablondan (`yeni-repo`, Android sınav uygulaması) açılmıştı; ilgisiz dosyalar tek commit ile kaldırıldı (eski hâli git geçmişinde duruyor).
- `CLAUDE.md` ve `.claude/settings.json` `Celal84/SABLON`'dan getirildi.

## CLAUDE.md'de değişenler (3 satır)
1. Bölüm 1/4: "fazlar arası 1 dk bekle" → "bekleme yok; PROGRESS.md + commit".
2. Bölüm 2: APK ve Drive kurallarına "bu repoda uygulanmaz" notu; "söylenmeden yayınla" yerine "yayınla denmeden sürüm çıkmaz".
3. Yeni bölüm 5 "ESP32 ve Arduino fabrikası": çalışma kuralları, tek kaynak, sürüm/plan/"Güncelle" kuralı, Dersler.

## Faz 1 — İskelet ve kart profilleri ✅
- `scripts/kartlar.yaml` (16 profil), `scripts/ortak.py`, `check_donanim.py`, `check_text.py`, `check_size.py`
- `donanim.yaml` (sablon: true), `tests/ornekler/smoke-s3.yaml`, `smoke-uno.yaml`, `tests/test_denetim.py` (20 test geçti)
- Doğrulanmadı (profilde boş bırakıldı): Nano 33 IoT ve MKR WiFi 1010 `pwm`/`kesme` pinleri; Nano ESP32 `strapping` ve `adc2`.
- Tasarım notu: voltaj farkında yüksek→düşük yön (ör. 5V Echo → 3V3 pin) HATA; düşük→yüksek yön (3V3 çıkış → 5V giriş) UYARI.

## Faz 2 — Firmware şablonu ⏳
## Faz 3 — GitHub Actions ⏳
## Faz 4 — Windows uygulaması ⏳
## Faz 5 — Video ve kılavuz ⏳
## Faz 6 — /yeni-proje ⏳
## Bitiş testleri ⏳
