---
description: Anlatılan ESP32/Arduino projesini uçtan uca kurar (donanım → firmware v0.1.0 → Windows uygulaması → video + PDF → release)
---

# /yeni-proje

Kullanıcının proje anlatımı: $ARGUMENTS

Bu repo "ESP32 ve Arduino fabrikası" şablonundan açıldı. Önce `CLAUDE.md` bölüm 5'i ve `PROGRESS.md`'yi oku
(yarım kalmış kurulum varsa oradan devam et). Derleme yerelde YAPILMAZ; her şey GitHub Actions'ta.
Bekleme (sleep) yok; her adımdan sonra `PROGRESS.md` güncelle ve commit at.

## 1. Anla ve yalnızca eksikleri sor
Anlatımdan çıkarabildiklerini SORMA. Çıkaramadıklarını `AskUserQuestion` ile çoktan seçmeli, 4'erli gruplar
hâlinde, en fazla 4 turda sor; sonra sormadan ilerle:
1. **Donanım:** kart modeli (`scripts/kartlar.yaml` anahtarları), ekran (yok / OLED / TFT), çevre birimleri (çoklu seçim).
2. **Güç ve montaj:** USB / adaptör / pil; lehimli / lehimsiz.
3. **Bağlantı ve yazılım:** Wi-Fi / BLE, web paneli, servisler/API, kullanıcı (çocuk / yetişkin).
4. **Repo ve video:** gizli / açık, seslendirme (Emel / Ahmet / yok), video ayrıntı düzeyi.

Karta uymayan soruyu sorma (Uno'da Wi-Fi/panel sorulmaz).

## 2. Üretime başlamadan önce durdurman gerekenler
- İstenen özellik kartta yoksa (ör. Uno + Wi-Fi): söyle, uygun kartı öner (`esp32c3`, `esp32s3`), onay al.
- Kart profillerde yoksa ya da destek dışıysa BAŞLAMA: `python scripts/check_donanim.py` nedenini ve en yakın kartı verir.
- Kart DENEYSEL ise bunu açıkça belirt (yalnızca USB; Wi-Fi/OTA üretilmez; kartta denenmedi).
- Voltaj uyumsuzluğu varsa ilgili pine `donusturucu: seviye` (çift yönlü hat, I2C) ya da `donusturucu: bolucu`
  (tek yönlü, 5V → 3V3) yaz; dönüştürücü sipariş listesine kendiliğinden eklenir. Kullanıcıya söyle.
- Motor/servo için ayrı besleme iste (`besleme: harici`). Lehim isteyen modüle `lehim: true` yaz.
- Pil varsa `guc.kaynak: pil`; ters bağlantı koruması öner (`guc.ters_koruma`).

## 3. Repo gizliyse (kart ne olursa olsun)
1. `gh repo view <kullanıcı>/<Ad>-yayin` yoksa oluştur: `gh repo create <kullanıcı>/<Ad>-yayin --public -d "<Ad> yayın dosyaları"`.
   Yetkin yoksa tek adımlık yönerge ver: "github.com/new → ad: `<Ad>-yayin`, Public, Create."
2. `donanim.yaml` → `yayin.repo: <kullanıcı>/<Ad>-yayin`.
3. `gh secret list` içinde `PUBLISH_TOKEN` yoksa telefondan eklemeyi 3 adımda yaz ve BEKLE:
   1) GitHub → Settings → Developer settings → Fine-grained tokens → Generate: yalnızca `<Ad>-yayin`, "Contents: Read and write".
   2) Kod reposu → Settings → Secrets and variables → Actions → New repository secret.
   3) Ad: `PUBLISH_TOKEN`, değer: az önceki token → Add secret.
Repo açıksa `yayin.repo: ayni` kalır.

## 4. Sonra durmadan
1. `donanim.yaml`'ı yaz (`sablon: false`), `version` dosyasına `<KisaAd>_v0.1.0`, `surum_notu.md`'yi doldur.
   Ekran varsa ad ekrana sığmalı; sığmıyorsa `proje.ekran_adi` ver.
2. Denetim (yerelde, derleme değil): `python scripts/check_donanim.py && python scripts/check_text.py && python -m pytest -q tests`.
   Hata varsa düzelt; kullanıcıya yalnızca kararı ona ait olanı sor.
3. Projeye özgü davranış gerekiyorsa `firmware/src/` altına yeni modül ekle (tek dev `main.cpp` yok; AVR'de `String` ve
   ArduinoJson yasak, `F()` zorunlu). Üretilen dosyalara (`platformio.ini`, `firmware/src/uretilen/`) dokunma.
4. Commit + push. `Fabrika` workflow'u: derle-firmware → uret-medya ‖ paketle-windows → yayinla. İzle: `gh run watch`.
   Hata olursa günlüğü oku (`gh run view --log-failed`), düzelt, yeniden gönder.
5. ESP + esptool kartında bir kez: `gh api -X POST repos/<yayın-repo>/pages -f "source[branch]=gh-pages" -f "source[path]=/"`
   (tarayıcıdan yükleme sayfası). Başarısız olursa geç; release'i etkilemez.
6. Release'i doğrula: `gh release view <etiket>`; `manifest.json` içindeki SHA256'lar dosyalarla tutuyor mu.
7. `PROGRESS.md`'ye yaz, tek cümleyle bildir: proje adı, sürüm, release bağlantısı ve "kartta denenmedi" notu.

## Sonraki sürümler
v0.1.0 dışındaki her sürümde önce `docs/plan-vX.Y.md` yaz; kullanıcı "yayınla" demeden kod değiştirme.
"Yayınla" = `version` dosyasını artır + `surum_notu.md` + push.
