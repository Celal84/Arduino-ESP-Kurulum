# 🧭 Pusula — Ücretsiz Sınav Hazırlık Uygulaması

Hangi sınava hazırlanıyorsan o sınava göre şekillenen, **ücretsiz, reklamsız ve üyeliksiz** bir çalışma uygulaması.
Hem **tarayıcıda** (PWA) hem **Android'de** (APK) çalışır. Sunucu yoktur: sınavların, notların, soruların ve ilerlemen yalnızca kendi cihazında saklanır.

## Sınavını iki yoldan kurabilirsin

### 1. Kendi verilerinle
- **Kapsam ve soru dağılımı:** Derslere ve konulara göre soru sayılarını elle gir, `Ders: 30` / `- Konu: 4` biçiminde yapıştır ya da kılavuzu (PDF, Word, fotoğraf) yükle; AI yapılandırsın.
- **Ders notları:** Yapıştır ya da PDF / Word / metin / fotoğraf olarak yükle. Notlarından özet, bilgi kartı ve soru ürettirebilirsin.
- **Çıkmış sorular / kendi soruların:** Metin, PDF, Word ya da fotoğraftan ekle. AI soruları ayrıştırır, derse ve konuya atar, çözüm yazar. AI olmadan da biçimli metin, tek tek giriş ya da JSON ile eklenebilir.

### 2. Bilinen bir sınavsa hazır ya da web'den
- **Hazır sınavlar:** TYT, AYT, LGS, KPSS Lisans, ALES, DGS, YDS, Ehliyet, ÇŞİDB Görevde Yükselme — Şube Müdürü (Teknik) (güncel soru dağılımı ve konu listeleriyle).
- **Web'den araştır:** Listede olmayan bir sınavın adını yaz (ör. TUS, SMMM, İSG); AI web'de araştırıp kapsamı ve soru dağılımını çıkarır, kaynaklarını gösterir. Kaydetmeden önce kontrol edip düzeltebilirsin.
- **AI ile soru üretimi:** Seçtiğin ders ve konulardan, sınavın tarzında **özgün** sorular. "Dağılıma göre tamamla" ile tam deneme için eksik soruların hepsi üretilir.

## Ders notlarını Drive'dan almak

- **Tek tek:** *Notlar ve Sorular → Ders notları → Dosyadan not oluştur* ile telefonun dosya seçicisinden **Google Drive** dahil her yerden PDF, Word (`.docx` ve eski `.doc`), metin ya da fotoğraf seçebilirsin. Dosya adı notun **kaynağı** olarak kaydedilir.
- **Kaynak bağlantısı:** Her notta isteğe bağlı bir kaynak adı ve bağlantı (örneğin Drive'daki PDF) tutulur; not sayfasındaki **Kaynakta aç** düğmesi orijinal dosyayı açar.
- **Sınav / not paketi:** `pusula-notes` biçimindeki bir JSON dosyası boş ana sayfadaki *Sınav paketi yükle* ya da *Not paketi içe aktar* ile (ya da Ayarlar → Yedeği yükle ile) **mevcut verileri silmeden** eklenir. Paket bir sınav tanımı içeriyorsa o sınav oluşturulabilir ya da notlar mevcut bir sınava eklenir; daha önce alınmış notlar atlanır.

```json
{ "app": "pusula-notes", "v": 1, "title": "Paket adı",
  "exam": { "name": "…", "minutes": 60, "penalty": 4, "options": 5, "subjects": [{ "name": "Ders", "count": 20, "topics": [{ "name": "Konu" }] }] },
  "notes": [{ "subject": "Ders", "title": "Ünite 1", "text": "Markdown not", "source": { "name": "dosya.pdf", "url": "https://drive.google.com/…" } }],
  "cards": [{ "subject": "Ders", "f": "Ön yüz", "b": "Arka yüz" }],
  "facts": [{ "subject": "Ders", "cat": "sure", "k": "Bilgiye erişim cevabı", "v": "15 iş günü", "ref": "m. 11", "topic": "isteğe bağlı" }] }
```

## Günlük ve haftalık plan

Sınav tarihini gir (ana sayfada ya da *Kapsamı düzenle* ekranında); **Bugün** ekranı kalan güne göre ne yapman gerektiğini söyler:

- **Bugün yapılacaklar:** günlük soru hedefi (bankadaki çözülmemiş sorular sınava kadar bitecek şekilde), bugünün konusu (sınavda en çok soru çıkan açık ya da zayıf konular önce), yanlış tekrarı, bilgi kartları, önemli bilgiler ve sırası geldiğinde deneme. Görevler çözdükçe kendiliğinden işaretlenir.
- **Bu hafta:** soru, konu ve deneme hedefleri. Deneme sıklığı döneme göre artar: konu öğrenme → pekiştirme → deneme dönemi → son tekrar haftası.
- **Konu Haritası:** sınavın bütün konuları tek listede — başlanmadı, devam ediyor, zayıf, tamam ya da soru yok. Hiçbir konu gözden kaçmaz; kapsam yetişmeyecekse uyarır.

Planın her ayarı **Ayarlar → Çalışma planı** altında: sınav tarihi, en az günlük soru, günde konu ve haftalık deneme sayısı (otomatik ya da elle), oturum başına soru, günde yeni kart, dinlenme günleri, hangi görevlerin verileceği ve bir konunun ne zaman “tamam” sayılacağı.

### Koçluk (GYS ve barajlı sınavlar)

- **Hedef 90 (yüksek hedef):** Hedef 85 ve üstündeyken bir dersin bitmesi için soru bankasının %80'i çözülmeli; tahmini puan, bankanın ne kadarının görüldüğüne göre ağırlıklandırılır; ilk tur sınava 10 gün kalaya kadar uzar. Hedef puanı Ayarlar → Çalışma planı'ndan ya da paket yükleyerek (paket daha yüksek hedef getiriyorsa) değiştirebilirsin.

- **Hedef puan:** *Kapsamı düzenle* ekranında 100 üzerinden hedefini (barajı) gir. Adında “GYS”, “Görevde Yükselme” ya da “Unvan Değişikliği” geçen sınavlarda girilmezse 70 varsayılır.
- **Tahmini puan:** Konu başarıların sınavdaki soru ağırlıklarıyla toplanır; hiç çalışılmamış konu rastgele işaretleme sayılır. Hedefe kaç soru kaldığını söyler.
- **Koçun notu:** Bugün ekranında en çok puan getirecek konu, son denemede en çok soru kaybedilen ders ve — yanlışın doğruyu götürmediği sınavlarda — boş bırakılan sorular için uyarı.
- **Tekrar zamanı:** Tamamlanan konu 14 gün (sınava üç haftadan az kaldıysa 7 gün) açılmazsa yeniden günlük görevlere girer; mevzuat unutulmasın.
- **Yol haritası ve son tarih:** Konu Haritası'nda dönemlerin tarihleri; açık konular deneme dönemi başlamadan (sınava 21 gün kala) bitecek şekilde günlere dağıtılır.
- **Puan nerede kayboluyor?** İlerleme ekranında ders ders tahmini soru kaybı ve hedef çizgili deneme puanı grafiği.
- **Haftalık değerlendirme:** Tahmini puan her gün kaydedilir; İlerleme'de gelişim grafiği, Bugün'de geçen haftanın sorusu, başarısı ve puan değişimi.
- **Denemede tempo:** Süreye göre kaç soru geride ya da önde olduğun; yanlışın doğruyu götürmediği sınavlarda son 5 dakikada boş soru uyarısı.
- **Deneme sonucu:** Net yerine puan ve hedefe uzaklık; deneme döneminde varsayılan uzunluk tam deneme.

## Telefon ve bilgisayar arasında eşitleme

**Ayarlar → Cihazlar arası eşitleme** ile ilerleme, sınavlar, sorular ve ayarlar kendi GitHub hesabındaki **gizli** bir Gist'te tutulur; arada başka sunucu yoktur.

1. https://github.com/settings/tokens/new?scopes=gist adresinde yalnızca **gist** izni olan bir anahtar (classic token) oluştur.
2. Her cihazda Ayarlar'a bu anahtarı yapıştırıp **Bağla**'ya bas.

- İlerleme iki cihaz arasında **birleştirilir** (hiçbir cevap kaybolmaz); sınav, soru ve ayarlarda en son değişen cihaz geçerlidir.
- Açılışta, uygulama öne geldiğinde, ilerleme değiştiğinde (≈20 sn) ve arka plana geçerken eşitlenir; soru çözerken ekran yenilenmez.
- GitHub anahtarı ve AI API anahtarı yedeğe ve buluta yazılmaz.

## Diğer özellikler

| | |
|---|---|
| 📌 **Önemli bilgiler** | Derse özel süre · sayı/oran · tarih · ceza listesi (`cat`: `sure`, `sayi`, `tarih`, `ceza`, `dikkat`); arama, kategori süzgeci, “kendini sına” (cevaplar gizli) ve yazdırma |
| ⏱️ **Deneme sınavı** | Sınavın gerçek soru dağılımına göre (tam / yarım / çeyrek / mini), süreli, sınava özgü net hesabı, ders bazında karne, çözümlü cevap anahtarı |
| 📚 **Konu çalışma** | Her sorudan sonra anında çözüm; önce yanlış yaptıkların ve hiç çözmediklerin gelir |
| ✨ **AI asistan** | Sorunun fotoğrafını çek, adım adım çözsün; konu anlattır, çalışma planı yaptır (matematik gösterimi dahil) |
| 🃏 **Bilgi kartları** | Anki’nin kullandığı FSRS algoritmasıyla aralıklı tekrar; günde en çok 20 yeni kart |
| ❌ **Yanlışlarım** · 📊 **İstatistikler** · 🍅 **Pomodoro** | Zayıf konular, günlük hedef, çalışma serisi, net grafiği |
| 💾 **Yedekleme** | Her şeyi tek dosyaya al, başka cihaza taşı (telefon ↔ bilgisayar) |
| 🌙 **Koyu tema, çevrimdışı** | AI dışındaki her şey internetsiz çalışır |

## Yapay zekâyı ücretsiz kullanma

AI özellikleri **senin kendi API anahtarınla** çalışır; bu sayede uygulamanın kimseye maliyeti olmaz.

1. https://aistudio.google.com/apikey adresine Google hesabınla gir, **Create API key**'e bas (kredi kartı gerekmez).
2. Pusula'da **AI Asistan → Ayarlar**'a anahtarı yapıştır, **Kaydet ve dene**'ye bas. Bağlantı sınanır; seçili model hesabında çalışmıyorsa çalışan bir model otomatik seçilir, sorun varsa nedeni ekranda yazar.

> Ücretsiz katmanda dakikalık ve günlük istek sınırı vardır. İstersen ayarlardan ücretli **Anthropic Claude**'u da seçebilirsin.
> Anahtarın yalnızca cihazında durur; istekler arada sunucu olmadan doğrudan Google'a ya da Anthropic'e gider.

## Kurulum

### Tarayıcıda çalıştır
```bash
npm install
npm run dev        # geliştirme: http://localhost:5173
npm run build      # yayın paketi: dist/
npm run preview    # yayın paketini yerelde dene
```

### İnternette ücretsiz yayınla (GitHub Pages)
1. Depoda **Settings → Pages → Source: GitHub Actions** seç.
2. `main` dalına her gönderimde `.github/workflows/pages.yml` siteyi derleyip yayınlar.
3. Telefonda siteyi açıp **"Ana ekrana ekle"** dersen uygulama gibi çalışır.

### Android APK
Gerekenler: Node 22+, JDK 21, Android SDK (platform 36).
```bash
npm install
npm run android:apk
# çıktı: android/app/build/outputs/apk/release/app-release.apk
```
- `main` dalına her gönderimde `.github/workflows/android.yml` APK'yı derler; **Actions → Android APK → Artifacts** altından indirilebilir.
- **İmzalama:** Android sürümü şu an otomatik derlenmiyor. İleride APK istenirse yeni bir imza anahtarı üretilmeli ve depoya EKLENMEMELİ (GitHub gizli değişkeni olarak saklanmalı).

## Kullanılan açık kaynak projeler

| Proje | Ne için |
|---|---|
| [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss) + [daisyUI](https://github.com/saadeghi/daisyui) | Arayüz bileşenleri ve tema |
| [Lucide](https://github.com/lucide-icons/lucide) | İkonlar |
| [Chart.js](https://github.com/chartjs/Chart.js) | İstatistik grafikleri |
| [pdf.js](https://github.com/mozilla/pdf.js) · [mammoth.js](https://github.com/mwilliamson/mammoth.js) | PDF ve Word dosyalarından metin çıkarma |
| [marked](https://github.com/markedjs/marked) · [DOMPurify](https://github.com/cure53/DOMPurify) · [KaTeX](https://github.com/KaTeX/KaTeX) | Güvenli Markdown ve matematik gösterimi |
| [Dexie.js](https://github.com/dexie/Dexie.js) | Cihaz içi veritabanı (IndexedDB) |
| [ts-fsrs](https://github.com/open-spaced-repetition/ts-fsrs) | Aralıklı tekrar (Anki'nin FSRS algoritması) |
| [Capacitor](https://github.com/ionic-team/capacitor) | Android paketi |
| [Vite](https://github.com/vitejs/vite) · [vite-plugin-pwa](https://github.com/vite-pwa/vite-plugin-pwa) | Derleme ve çevrimdışı çalışma |
| [canvas-confetti](https://github.com/catdad/canvas-confetti) | Kutlama efekti |

## Proje yapısı

```
index.html, vite.config.js, capacitor.config.json
src/main.js             Kabuk: menü, sınav seçici, yönlendirme, tema
src/styles.css          Tailwind + daisyUI temaları
src/lib/db.js           Veri katmanı (sınavlar, sorular, notlar, kartlar, ilerleme, yedek)
src/lib/ai.js           AI: sohbet, web'den sınav araştırma, soru üretme, soru ayrıştırma
src/lib/files.js        PDF / Word / görsel okuma, AI'sız soru ayrıştırıcı
src/lib/ui.js           İkonlar, zengin metin, pencereler
src/data/presets.js     Hazır sınav tanımları (dağılım + konular)
src/pages/              Sayfalar (ana sayfa, dersler, deneme, içerik, sınavlar, kartlar, …)
android/                Capacitor Android projesi
scripts/make-icons.mjs  Logodan PWA ve Android ikonlarını üretir
```

## Telif ve doğruluk notları

- Uygulama hazır ders içeriğiyle gelmez; depoda soru ya da not yoktur. İçerik, kendi eklediğin dosyalardan ve sınav paketlerinden gelir.
- Kendi yüklediğin çıkmış sorular ve notlar yalnızca cihazında, kişisel çalışman için saklanır. Başkalarının telifli içeriğini çoğaltıp dağıtmak senin sorumluluğundadır.
- Hazır sınavların soru dağılımları resmî kılavuzlara ve son yılların sınavlarına dayanır; yıldan yıla değişebilir. Yapay zekânın ürettiği kapsam, soru ve çözümler hatalı olabilir; resmî kaynaklarla karşılaştır.
