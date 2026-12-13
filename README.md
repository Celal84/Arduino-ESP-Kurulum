# ESP32 ve Arduino fabrikası (şablon)

Bu repo bir GitHub **template repository**'dir. Yeni proje = bu şablondan yeni repo + Claude Code'da `/yeni-proje`.
Projeyi serbestçe anlatırsın; sırayla şunlar üretilir:

1. **Montaj ve eğitim videosu** + A4 PDF kılavuz (kablo kablo şema, sipariş listesi, uyarılar)
2. **İlk yazılım** (firmware v0.1.0): donanım testi, seri menü; Wi-Fi'lı kartta kurulum ağı, web paneli, OTA
3. **Windows uygulaması** (`Ad_vX.Y.Z_setup.exe` kurulum dosyası + taşınabilir `Ad_vX.Y.Z.exe`): iOS Ayarlar düzeninde; yükleme, güncelleme, test
4. **GitHub release**: yazılım dosyaları, uygulama, video, PDF ve `manifest.json`

Derleme bilgisayarında değil, **GitHub Actions**'ta yapılır.

## Nasıl kullanılır
1. GitHub'da bu repoda **Use this template → Create a new repository** de.
2. Yeni repoyu Claude Code'da aç, `/yeni-proje` yaz ve projeni anlat (kart, modüller, ne yapacağı).
3. Sorulan birkaç çoktan seçmeli soruyu yanıtla; gerisi kendiliğinden ilerler.
4. Release çıkınca `Ad_vX.Y.Z_setup.exe`'yi indirip kur, kartı USB ile tak, **Yükle**'ye bas.
5. Yeni sürüm için değişikliği anlat; plan (`docs/plan-vX.Y.md`) gelir, "yayınla" deyince sürüm çıkar.

## Desteklenen kartlar
| Düzey | Kartlar |
|---|---|
| Tam | ESP32, ESP32-S2, ESP32-S3 (N8 ve N16R8), ESP32-C3, Arduino Uno R3, Nano (yeni/eski bootloader), Mega 2560, Leonardo, Micro |
| Deneysel (yalnızca USB) | ESP32-C6, Arduino Nano ESP32, Uno R4 Minima, Uno R4 WiFi, Nano 33 IoT, MKR WiFi 1010 |
| Destek dışı | ESP32-H2, ESP32-P4, ESP8266, Raspberry Pi (tümü) |

## Yapı
| Yol | Ne |
|---|---|
| `donanim.yaml` | TEK KAYNAK: kart, modüller, pinler, güç, parça listesi (`sablon: true` = şablon örneği) |
| `scripts/kartlar.yaml` | Kart profilleri: bellek, yetenek, yükleme yöntemi, adresler, yasak pinler |
| `scripts/` | Denetimler (`check_*.py`), üretici (`uret.py`), şema/senaryo/video/PDF, manifest, paketleme |
| `firmware/` | PlatformIO şablonu: `src/` (her kart), `esp/` (ESP), `ag/` (Wi-Fi + OTA), `panel/` (gömülü web paneli) |
| `windows/app/` | Windows uygulaması (yerel sunucu + web arayüz) |
| `ui/shared/` | Ortak tasarım (`ios-settings.css`): uygulama ve cihaz paneli aynı görünümü kullanır |
| `.github/workflows/` | `fabrika.yml` (denetim → derleme → medya ‖ Windows → yayın), `matris.yml` (tüm kartlar) |
| `docs/` | Seri protokol, örnek ekran görüntüleri, sürüm planları |
| `PROGRESS.md` | İlerleme ve derleme sonuç tablosu |

Kurallar: `CLAUDE.md` bölüm 5.
