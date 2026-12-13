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
## Faz 3 — GitHub Actions ✅
- `.github/workflows/fabrika.yml`: `karar` (pytest + şablon koruması) → `derle-firmware` → `uret-medya` ‖ `paketle-windows` → `yayinla`.
- `scripts/karar.py` (release kararı: etiket yoksa), `topla.py` (çıktılar + `ustveri.json`), `manifest.py` (SHA256, `manifest.json`, release notu, ESP Web Tools sayfası).
- Sapma: Pages, `actions/deploy-pages` yerine yayın reposunun `gh-pages` dalına itilir (gizli kod reposunda `PUBLISH_TOKEN` ile başka repoya yazabilmek için). Pages'in bir kez açılması gerekir (`/yeni-proje` adım 5).
- `.github/workflows/matris.yml`: tüm kartlar tek matris işiyle (elle; `suzgec` girdisiyle alt küme).

## Faz 4 — Windows uygulaması ✅ (gerçek kartla DENENMEDİ)
- `windows/app/fab/`: `seri.py` (tek seri port yöneticisi), `yukleyici.py` (profilden komutlar), `guncelleme.py`, `sunucu.py` (127.0.0.1 + oturum anahtarı), `sahte.py` (demo/test).
- `windows/app/web/`: iOS Ayarlar düzeni; ortak tasarım `ui/shared/ios-settings.css` + `gezinme.js`; gömülü yazı tipi Inter (OFL).
- Sapma: canlı veri için WebSocket yerine Server-Sent Events (standart kütüphaneyle, ek bağımlılık yok); davranış pencere, tarayıcı ve testte aynı.
- "Dosyadan seç" Windows'un kendi dosya kutusunu arka uçtan açar (JS köprüsü yok).

## Faz 5 — Video ve kılavuz ✅
- `scripts/sema.py` (mantıksal SVG şema), `senaryo.py` (→ `senaryo.yaml`), `ekran_al.py` (Playwright, --demo, 420x780 açık/koyu), `make_video.py` (edge-tts + ffmpeg, .srt), `make_pdf.py` (A4), `check_font.py`.
- Sapma: SVG→PNG ve PDF için ayrı kütüphane yerine aynı Chrome kullanılır (şema videoda 1080p PNG, PDF'te vektör kalır).

## Faz 6 — /yeni-proje ✅
- `.claude/commands/yeni-proje.md`

## Bitiş testleri ⏳

### Derleme denemesi (Kart matrisi, run 49114049397, son kod) — 22/22 derlendi, kartta DENENMEDİ
Her kart LED + düğme ile; Wi-Fi'lı kartlarda Wi-Fi + panel + OTA açık. Sınır: AVR RAM %75, diğer %85.

| Kart | Destek | Sonuç | Flash | Statik RAM |
|---|---|---|---|---|
| esp32 | tam | ✅ | %56.7 | %15.6 |
| esp32 + TFT | tam | ✅ | %58.7 | %15.7 |
| esp32s2 | tam | ✅ | %53.4 | %13.9 |
| esp32s3 | tam | ✅ | %34.0 | %15.4 |
| esp32s3-n16r8 | tam | ✅ | %17.1 | %15.4 |
| esp32s3-n16r8 + OLED | tam | ✅ | %17.7 | %15.9 |
| esp32s3-n16r8 + TFT | tam | ✅ | %17.7 | %15.5 |
| esp32c3 | tam | ✅ | %56.1 | %13.6 |
| esp32c3 + OLED | tam | ✅ | %58.1 | %14.0 |
| uno | tam | ✅ | %16.0 | %13.8 |
| uno + OLED | tam | ✅ | %65.7 | %45.8 |
| nano (yeni bootloader) | tam | ✅ | %16.8 | %13.8 |
| nano-eski | tam | ✅ | %16.8 | %13.8 |
| mega | tam | ✅ | %2.3 | %3.4 |
| leonardo | tam | ✅ | %25.3 | %9.6 |
| micro | tam | ✅ | %25.3 | %9.6 |
| esp32c6 (pioarduino 53.03.13) | deneysel | ✅ | %8.5 | %4.3 |
| nano-esp32 | deneysel | ✅ | %9.6 | %9.5 |
| uno-r4-minima | deneysel | ✅ | %15.8 | %10.3 |
| uno-r4-wifi | deneysel | ✅ | %18.5 | %10.1 |
| nano-33-iot | deneysel | ✅ | %5.8 | %12.9 |
| mkr-wifi-1010 | deneysel | ✅ | %6.0 | %11.1 |

Destek dışına alınan deneysel kart yok. Deneysel kartlarda yükleme (dfu-util / bossac) komutları yalnızca birim testle sınandı.

### Şablon koruması ✅
main'e push (run 49112468986): yalnızca "Testler ve karar" çalıştı; derleme, medya, Windows ve yayın atlandı.

### Yerel testler ✅ (pytest, 58 test; Actions'ta her push'ta çalışır)
- Sahte donanimlar: ekranlı S3 (check_text), hatalı S3 (ADC2 + PSRAM + 5V modül doğrudan pine), hatalı klasik ESP32 (GPIO34'e LED), hatalı Uno (pin 0-1, D4/D5'e I2C, dönüştürücüsüz 3V3 modül), "5V'a dayanıklı" modül (alarm yok), destek dışı kart reddi.
- Factory her ESP'de 0x0'a; ESP güncelleme komutu otadata + app0'ı manifestteki adreslere birlikte yazıyor, NVS'e dokunmuyor; Uno'da Wi-Fi/OTA üretilmiyor; çekirdek kodda String/ArduinoJson yok.
- Seri port (sahte port): tarama port açmıyor; periyodik VER yok; yükleme öncesi açık bağlantı kapanıyor.
- Güncelleme (sahte manifest): yeni sürüm → kutu; aynı sürüm → sessiz; ağ yok/zaman aşımı → sessiz ve arayüz gecikmiyor; SHA256 tutmuyor → yükleme yok; "Sonra" → aynı oturumda tekrar yok; video/PDF manifest adresini açıyor.
- ESP kod incelemesi (testle): panel firmware içinde gömülü ve LittleFS'ten bağımsız; OTA sertifika paketini kullanıyor, SHA256 doğruluyor, indirmeyi ayrı görevde başlatıyor. **Kartta denenmedi.**

### Uçtan uca (test/e2e-smoke dalı, workflow_dispatch, prerelease) ✅
| Deneme | Run | Aşamalar | Release dosyaları | Manifest SHA256 + adres | exe --selftest |
|---|---|---|---|---|---|
| (a) ESP32-S3 + LED + düğme, etiket `smoke-s3` | 49115178118 | karar → derle → medya ‖ Windows → yayın: hepsi ✅ | .bin, _factory.bin, boot_app0.bin, .exe, .mp4, .srt, _kilavuz.pdf, manifest.json | 7/7 tutuyor | 0 (esptool 4.14.0) |
| (b) Arduino Uno + LED + düğme, etiket `smoke-uno` | 49114375380 | hepsi ✅ | .hex, .exe, .mp4, .srt, _kilavuz.pdf, manifest.json | 5/5 tutuyor | 0 (avrdude + avrdude.conf) |

- S3 factory imajı incelendi: bootloader 0x0, boot_app0 0xe000, uygulama 0x10000 (manifestteki adreslerle aynı).
- Video: sesli (edge-tts), S3 16 sahne, Uno 14 sahne (~166 sn). Font denetimi 0 hata.
- Ekran görüntüleri artifact'tan indirildi ve tek tek bakıldı; bulunan taşma (uzun kart adı port değerini kırpıyordu) düzeltildi. Örnekler: `docs/ekranlar/`.
- Temizlik: `test/e2e-smoke` dalı, `smoke-s3` ve `smoke-uno` release'leri ve etiketleri silindi; main `sablon: true`.

### Denenmeyenler (açıkça)
- Hiçbir kartta gerçek donanımla deneme yapılmadı: yükleme, seri menü, Wi-Fi kurulumu, panel, OTA, geri dönüş (rollback), ekran sürücüleri.
- Windows exe'nin penceresi (WebView2) gerçek masaüstünde açılmadı; yalnızca `--selftest` ve tarayıcıda aynı arayüz sınandı.
- Uygulamanın kendini güncellemesi (`--old-exe`), GitHub Pages / ESP Web Tools adımı ve gizli repo → `Ad-yayin` aktarımı (`PUBLISH_TOKEN`) yalnızca birim testle ya da hiç sınanmadı (prerelease'te Pages adımı atlanır).
- bossac ve dfu-util gömülü exe paketlemesi çalıştırılmadı (yalnızca esptool ve avrdude paketlendi).

### Kurulum dosyası (setup.exe) ✅ — sonradan eklendi
- `windows/kurulum.iss` (Inno Setup, Türkçe): `Ad_vX.Y.Z_setup.exe`; yönetici izni istemez, `%LOCALAPPDATA%\Programs\<Ad>` altına kurar, Başlat menüsü + isteğe bağlı masaüstü kısayolu.
- Taşınabilir `Ad_vX.Y.Z.exe` duruyor (uygulamanın kendini güncellemesi bunu indirir); güncelleme sonrası kısayollar yeni exe'ye çevrilir (`kisayollari_guncelle`, gerçek masaüstünde DENENMEDİ).
- Manifestte `dosyalar.kurulum`; release notu, PDF, video metni ve web yükleme sayfası kurulum dosyasını önerir.
- Actions sınaması (runs 49121073632 S3, 49121477922 Uno): setup üretildi → sessiz kuruldu → kurulan exe `--selftest` 0 → Başlat menüsü kısayolu var → kaldırma tamam. Manifest SHA256 + adres tutuyor.
- Kurulum sihirbazının ekranları (elle tıklayarak kurulum) gerçek masaüstünde DENENMEDİ.

### Yayınlanan örnek sürüm ✅
- `OrnekS3_v0.1.0` (normal release, "Latest"; run 49122744965): `tests/ornekler/ornek-s3.yaml` (ESP32-S3 + LED GPIO4 + düğme GPIO5), `workflow_dispatch` ile `prerelease=false`.
- `releases/latest/download/manifest.json` 200 dönüyor; video ve kılavuz adresleri 200; kurulum dosyası SHA256 tutuyor.
- Uygulama düzeltmesi: yayınlanmış sürüm yokken (404) artık "İnternet yok" yerine "Henüz yayınlanmış sürüm yok" yazıyor.
- Temizlik: `smoke-s3`, `smoke-uno` release/etiketleri ve `test/e2e-smoke` dalı silindi. main `sablon: true`.
- GitHub Pages `gh-pages` dalından açıldı: https://celal84.github.io/Arduino-ESP-Kurulum/ (sayfa, web-manifest.json ve factory dosyası 200 dönüyor; tarayıcıdan karta yükleme DENENMEDİ).
- Yeni örnek sürümü yayınlamak için: `version` dosyasını artır, sonra aynı dispatch'i yeni etiketle çalıştır.

### Repo durumu
- Repo AÇIK ve template olarak işaretli (kullanıcı onayıyla). Eski sınav uygulamasının kodu ilk commit'te (git geçmişinde) duruyor.
