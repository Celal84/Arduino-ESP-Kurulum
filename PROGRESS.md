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

## Faz 2 — Firmware şablonu ✅ (kartta DENENMEDİ; derleme Actions'ta doğrulanacak)
- `scripts/uret.py`: donanim.yaml → `platformio.ini`, `config.h`, `moduller.inc`, `metinler.h`, `partitions.csv` (üretilenler repoya girmez).
- Çekirdek (her kart): `main.cpp`, `seri_menu.cpp` (VER/LIST/TEST/LOG, `docs/seri-protokol.md`), `testler.cpp`, `gunluk.cpp`, `ayarlar.cpp`, `ekran.cpp`.
- Wi-Fi'lı kart (`firmware/src/ag/`, Wi-Fi'sız kartta derlenmez): `wifi_kurulum.cpp` (kurulum ağı + captive portal + ekranda QR), `panel.cpp` (gömülü gzip panel), `ota.cpp`, `tani.cpp`.
- OTA geri dönüş yolu: **bootloader rollback** seçildi. Doğrulama: arduino-esp32 2.0.17 `sdkconfig.h` (esp32, s3, c3) içinde `CONFIG_BOOTLOADER_APP_ROLLBACK_ENABLE 1` ve `CONFIG_MBEDTLS_CERTIFICATE_BUNDLE 1`. `verifyRollbackLater()` ile işaretleme bize kalır; 30 sn sonra `esp_ota_mark_app_valid_cancel_rollback()`. Destek yoksa (derleme anında) NVS sayaçlı yedek yol.
- Tasarım notu: açılıştaki donanım testi eksik modülü günlüğe yazar ama sürümü geçersiz saymaz (takılı olmayan sensör yüzünden geri dönüş olmasın); geri dönüşü tetikleyen şey çökme/kilitlenmedir.
- Ekran: OLED → U8g2 (AVR sayfa sayfa, ESP tam tampon); TFT (yalnızca ESP) → Adafruit GFX + U8g2 fontu, PSRAM varsa tam tuval, yoksa 40 px şerit.
- Bölümleme: `firmware/partitions/fab_{4,8,16}MB.csv` (otadata 0xe000, app0 0x10000 hepsinde aynı).
## Faz 3 — GitHub Actions ⏳
## Faz 4 — Windows uygulaması ⏳
## Faz 5 — Video ve kılavuz ⏳
## Faz 6 — /yeni-proje ⏳
## Bitiş testleri ⏳
