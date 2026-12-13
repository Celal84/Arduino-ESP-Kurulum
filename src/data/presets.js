/* Pusula — hazır sınav tanımları.
 * Soru dağılımları ÖSYM / MEB kılavuzlarına ve son yıllardaki sınavlara dayanır (son kontrol: Kasım 2026).
 * Konu listeleri yönlendirme amaçlıdır; kullanıcı her şeyi "Kapsam" ekranından düzenleyebilir.
 *
 * penalty: kaç yanlış bir doğruyu götürür (0 = yanlışlar doğruyu götürmez)
 * options: şık sayısı
 */

// Ders renkleri: lacivert + turkuaz temayla uyumlu, beyaz yazıyla okunur
export const COLORS = ['#1e3a8a', '#0d9488', '#0284c7', '#d97706', '#e11d48', '#059669', '#7c3aed', '#475569', '#ea580c', '#0e7490', '#65a30d', '#be185d'];
// 2.5 öncesi (mor tema) ders renkleri; aynı sıradaki yeni renge taşınır
export const OLD_COLORS = ['#4f46e5', '#db2777', '#0891b2', '#ea580c', '#16a34a', '#a16207', '#0d9488', '#7c3aed', '#dc2626', '#2563eb', '#65a30d', '#c026d3'];

const sub = (id, name, group, count, topics) => ({ id, name, group, count, topics: topics.map(t => (Array.isArray(t) ? { name: t[0], count: t[1] } : { name: t })) });

const NOTE = 'Soru dağılımı resmî kılavuzlara ve son yılların sınavlarına dayanır; yıldan yıla küçük farklar olabilir. Kapsam ekranından dilediğin gibi düzenleyebilirsin.';

export const PRESETS = [
  {
    id: 'tyt', short: 'TYT', name: 'TYT — Temel Yeterlilik Testi',
    desc: 'YKS 1. oturum · 120 soru · 165 dakika', minutes: 165, penalty: 4, options: 5, info: NOTE,
    subjects: [
      sub('tr', 'Türkçe', 'Türkçe', 40, ['Sözcükte Anlam', 'Cümlede Anlam', ['Paragraf', 22], 'Ses Bilgisi', 'Yazım Kuralları', 'Noktalama İşaretleri', 'Sözcük Türleri', 'Fiilimsiler', 'Cümlenin Ögeleri', 'Cümle Türleri', 'Yapı Bilgisi', 'Anlatım Bozukluğu']),
      sub('tar', 'Tarih', 'Sosyal Bilimler', 5, ['Tarih Bilimi', 'İlk Uygarlıklar', 'İlk Türk Devletleri', 'İslam Tarihi', 'Türk-İslam Tarihi', 'Osmanlı Tarihi', 'Kurtuluş Savaşı', 'Atatürk İlke ve İnkılapları']),
      sub('cog', 'Coğrafya', 'Sosyal Bilimler', 5, ['Harita Bilgisi', 'Dünya’nın Şekli', 'Dünya’nın Hareketleri', 'İklim', 'İç Kuvvetler', 'Dış Kuvvetler', 'Türkiye’nin Yer Şekilleri', 'Türkiye’nin Su Kaynakları', 'Nüfus ve Yerleşme', 'Doğal Afetler']),
      sub('fel', 'Felsefe', 'Sosyal Bilimler', 5, ['Felsefenin Konusu', 'Bilgi Felsefesi', 'Varlık Felsefesi', 'Ahlak Felsefesi', 'Siyaset Felsefesi', 'Bilim Felsefesi', 'Din Felsefesi', 'Sanat Felsefesi']),
      sub('din', 'Din Kültürü', 'Sosyal Bilimler', 5, ['Bilgi ve İnanç', 'İslam ve İbadet', 'Ahlak ve Değerler', 'Hz. Muhammed’in Hayatı', 'Vahiy ve Akıl', 'İslam Düşüncesinde Yorumlar']),
      sub('mat', 'Matematik', 'Temel Matematik', 30, ['Temel Kavramlar', 'Sayı Basamakları', 'Bölme ve Bölünebilme', 'EBOB-EKOK', 'Rasyonel Sayılar', 'Basit Eşitsizlikler', 'Mutlak Değer', 'Üslü Sayılar', 'Köklü Sayılar', 'Çarpanlara Ayırma', 'Oran-Orantı', 'Denklemler', ['Problemler', 12], 'Yaş Problemleri', 'Yüzde Problemleri', 'Kümeler', 'Mantık', 'Fonksiyonlar', 'Permütasyon ve Kombinasyon', 'Olasılık', 'Veri ve İstatistik']),
      sub('geo', 'Geometri', 'Temel Matematik', 10, ['Doğruda ve Üçgende Açılar', 'Üçgenler', 'Çokgenler ve Dörtgenler', 'Çember ve Daire', 'Analitik Geometri', 'Katı Cisimler']),
      sub('fiz', 'Fizik', 'Fen Bilimleri', 7, ['Fizik Bilimine Giriş', 'Madde ve Özellikleri', 'Hareket', 'Kuvvet ve Hareket', 'İş, Güç ve Enerji', 'Isı ve Sıcaklık', 'Basınç', 'Elektrik', 'Optik', 'Dalgalar']),
      sub('kim', 'Kimya', 'Fen Bilimleri', 7, ['Kimya Bilimi', 'Atom ve Periyodik Sistem', 'Kimyasal Bağlar', 'Madde ve Değişim', 'Mol Kavramı', 'Kimyasal Tepkimeler', 'Karışımlar', 'Asitler ve Bazlar', 'Kimya Her Yerde']),
      sub('biy', 'Biyoloji', 'Fen Bilimleri', 6, ['Canlıların Ortak Özellikleri', 'Organik Bileşikler', 'Enzimler', 'Nükleik Asitler', 'Hücre', 'Canlıların Sınıflandırılması', 'Hücre Bölünmeleri', 'Kalıtım', 'Ekoloji'])
    ]
  },
  {
    id: 'ayt', short: 'AYT', name: 'AYT — Alan Yeterlilik Testleri',
    desc: 'YKS 2. oturum · 160 soru · 180 dakika (alanına göre testler çözülür)', minutes: 180, penalty: 4, options: 5, info: NOTE,
    subjects: [
      sub('edb', 'Türk Dili ve Edebiyatı', 'Edebiyat – Sosyal Bilimler 1', 24, ['Şiir Bilgisi', 'Edebî Sanatlar', 'İslamiyet Öncesi ve Geçiş Dönemi', 'Halk Edebiyatı', 'Divan Edebiyatı', 'Tanzimat Edebiyatı', 'Servetifünun ve Fecriati', 'Millî Edebiyat', 'Cumhuriyet Dönemi', 'Edebî Akımlar', 'Metin Türleri']),
      sub('tar1', 'Tarih-1', 'Edebiyat – Sosyal Bilimler 1', 10, ['İlk Türk Devletleri', 'Türk-İslam Devletleri', 'Osmanlı Kuruluş ve Yükselme', 'Osmanlı Kültür ve Medeniyeti', 'Osmanlı Duraklama ve Gerileme', 'Dağılma Dönemi', 'Kurtuluş Savaşı', 'Atatürk Dönemi']),
      sub('cog1', 'Coğrafya-1', 'Edebiyat – Sosyal Bilimler 1', 6, ['Ekosistemler', 'Nüfus Politikaları', 'Yerleşme ve Şehirler', 'Türkiye’de Ekonomi', 'Uluslararası Ulaşım ve Ticaret', 'Çevre ve Toplum']),
      sub('tar2', 'Tarih-2', 'Sosyal Bilimler 2', 11, ['İlk ve Orta Çağ’da Dünya', 'Yeni ve Yakın Çağ’da Avrupa', 'Osmanlı Tarihi', '20. Yüzyıl Başlarında Dünya', 'II. Dünya Savaşı', 'Soğuk Savaş', 'Yumuşama ve Küreselleşme']),
      sub('cog2', 'Coğrafya-2', 'Sosyal Bilimler 2', 11, ['Doğal Sistemler', 'Beşerî Sistemler', 'Türkiye’nin Coğrafi Bölgeleri', 'Küresel Ortam: Bölgeler ve Ülkeler', 'Çevre ve Toplum']),
      sub('felg', 'Felsefe Grubu', 'Sosyal Bilimler 2', 12, ['Felsefe', 'Mantık', 'Psikoloji', 'Sosyoloji']),
      sub('din2', 'Din Kültürü', 'Sosyal Bilimler 2', 6, ['Dünya ve Ahiret', 'Kur’an’a Göre Hz. Muhammed', 'İnançla İlgili Meseleler', 'İslam ve Bilim', 'Yaşayan Dinler']),
      sub('mat', 'Matematik', 'Matematik', 30, ['Polinomlar', 'İkinci Dereceden Denklemler', 'Parabol', 'Eşitsizlikler', 'Fonksiyonlar', 'Logaritma', 'Diziler', 'Trigonometri', 'Limit ve Süreklilik', 'Türev', 'İntegral', 'Olasılık', 'Karmaşık Sayılar']),
      sub('geo', 'Geometri', 'Matematik', 10, ['Üçgenler', 'Dörtgenler ve Çokgenler', 'Çember ve Daire', 'Analitik Geometri', 'Çemberin Analitiği', 'Dönüşümler', 'Katı Cisimler']),
      sub('fiz', 'Fizik', 'Fen Bilimleri', 14, ['Vektörler', 'Newton’un Hareket Yasaları', 'Atışlar', 'İş, Güç ve Enerji', 'İtme ve Momentum', 'Tork ve Denge', 'Elektrik ve Manyetizma', 'Çembersel Hareket', 'Basit Harmonik Hareket', 'Dalga Mekaniği', 'Atom Fiziği ve Radyoaktivite', 'Modern Fizik']),
      sub('kim', 'Kimya', 'Fen Bilimleri', 13, ['Modern Atom Teorisi', 'Gazlar', 'Sıvı Çözeltiler', 'Kimyasal Tepkimelerde Enerji', 'Tepkime Hızı', 'Kimyasal Denge', 'Asit-Baz Dengesi', 'Çözünürlük Dengesi', 'Elektrokimya', 'Organik Kimya']),
      sub('biy', 'Biyoloji', 'Fen Bilimleri', 13, ['Sinir Sistemi', 'Endokrin Sistem', 'Duyu Organları', 'Destek ve Hareket', 'Sindirim Sistemi', 'Dolaşım ve Bağışıklık', 'Solunum Sistemi', 'Boşaltım Sistemi', 'Üreme ve Gelişme', 'Komünite ve Popülasyon Ekolojisi', 'Genden Proteine', 'Fotosentez ve Kemosentez', 'Hücresel Solunum', 'Bitki Biyolojisi'])
    ]
  },
  {
    id: 'lgs', short: 'LGS', name: 'LGS — Liselere Geçiş Sınavı',
    desc: 'Sözel 50 soru (75 dk) + Sayısal 40 soru (80 dk) · 3 yanlış 1 doğruyu götürür', minutes: 155, penalty: 3, options: 4, info: NOTE,
    subjects: [
      sub('tr', 'Türkçe', 'Sözel Bölüm', 20, ['Sözcükte Anlam', 'Cümlede Anlam', 'Paragraf', 'Sözel Mantık', 'Fiilimsiler', 'Cümlenin Ögeleri', 'Cümle Türleri', 'Yazım Kuralları', 'Noktalama İşaretleri', 'Anlatım Bozuklukları', 'Metin Türleri', 'Söz Sanatları']),
      sub('ink', 'T.C. İnkılap Tarihi ve Atatürkçülük', 'Sözel Bölüm', 10, ['Bir Kahraman Doğuyor', 'Millî Uyanış', 'Millî Bir Destan: Ya İstiklal Ya Ölüm', 'Atatürkçülük ve Çağdaşlaşan Türkiye', 'Demokratikleşme Çabaları', 'Atatürk Dönemi Dış Politika', 'Atatürk’ün Ölümü ve Sonrası']),
      sub('din', 'Din Kültürü ve Ahlak Bilgisi', 'Sözel Bölüm', 10, ['Kader İnancı', 'Zekât ve Sadaka', 'Din ve Hayat', 'Hz. Muhammed’in Örnekliği', 'Kur’an-ı Kerim ve Özellikleri']),
      sub('ing', 'Yabancı Dil (İngilizce)', 'Sözel Bölüm', 10, ['Friendship', 'Teen Life', 'In the Kitchen', 'On the Phone', 'The Internet', 'Adventures', 'Tourism', 'Chores', 'Science', 'Natural Forces']),
      sub('mat', 'Matematik', 'Sayısal Bölüm', 20, ['Çarpanlar ve Katlar', 'Üslü İfadeler', 'Kareköklü İfadeler', 'Veri Analizi', 'Basit Olayların Olasılığı', 'Cebirsel İfadeler ve Özdeşlikler', 'Doğrusal Denklemler', 'Eşitsizlikler', 'Üçgenler', 'Eşlik ve Benzerlik', 'Dönüşüm Geometrisi', 'Geometrik Cisimler']),
      sub('fen', 'Fen Bilimleri', 'Sayısal Bölüm', 20, ['Mevsimler ve İklim', 'DNA ve Genetik Kod', 'Basınç', 'Madde ve Endüstri', 'Basit Makineler', 'Enerji Dönüşümleri ve Çevre Bilimi', 'Elektrik Yükleri ve Elektrik Enerjisi'])
    ]
  },
  {
    id: 'kpss', short: 'KPSS', name: 'KPSS Lisans — Genel Yetenek · Genel Kültür',
    desc: '120 soru · 130 dakika', minutes: 130, penalty: 4, options: 5, info: NOTE,
    subjects: [
      sub('tr', 'Türkçe', 'Genel Yetenek', 30, ['Sözcükte Anlam', 'Cümlede Anlam', ['Paragraf', 14], 'Ses Bilgisi', 'Yapı Bilgisi', 'Sözcük Türleri', 'Cümle Bilgisi', 'Yazım Kuralları', 'Noktalama İşaretleri', 'Anlatım Bozukluğu', ['Sözel Mantık', 4]]),
      sub('mat', 'Matematik', 'Genel Yetenek', 30, ['Temel Kavramlar', 'Sayılar', 'Bölme-Bölünebilme', 'Rasyonel ve Ondalık Sayılar', 'Üslü ve Köklü Sayılar', 'Denklemler ve Eşitsizlikler', 'Oran-Orantı', ['Problemler', 12], 'Kümeler', 'Fonksiyonlar', 'Permütasyon, Kombinasyon, Olasılık', 'Tablo ve Grafik', ['Sayısal Mantık', 4], ['Geometri', 3]]),
      sub('tar', 'Tarih', 'Genel Kültür', 27, ['İslamiyet Öncesi Türk Tarihi', 'İlk Türk-İslam Devletleri', 'Osmanlı Kuruluş ve Yükselme', 'Osmanlı Kültür ve Medeniyeti', 'Osmanlı Duraklama ve Gerileme', 'Osmanlı Dağılma Dönemi', 'Kurtuluş Savaşı Hazırlık Dönemi', 'Kurtuluş Savaşı Cepheler', 'Atatürk İlke ve İnkılapları', 'Atatürk Dönemi Dış Politika', 'Çağdaş Türk ve Dünya Tarihi']),
      sub('cog', 'Coğrafya', 'Genel Kültür', 18, ['Türkiye’nin Coğrafi Konumu', 'Yer Şekilleri', 'İklim ve Bitki Örtüsü', 'Nüfus ve Yerleşme', 'Tarım', 'Hayvancılık', 'Madenler ve Enerji Kaynakları', 'Sanayi', 'Ulaşım, Ticaret ve Turizm', 'Bölgeler Coğrafyası']),
      sub('vat', 'Vatandaşlık', 'Genel Kültür', 9, ['Temel Hukuk Kavramları', 'Anayasa Tarihi', '1982 Anayasası Temel İlkeler', 'Temel Hak ve Ödevler', 'Yasama', 'Yürütme', 'Yargı', 'İdare Hukuku']),
      sub('gun', 'Güncel Bilgiler', 'Genel Kültür', 6, ['Türkiye ile İlgili Güncel Gelişmeler', 'Dünya ile İlgili Güncel Gelişmeler', 'Uluslararası Kuruluşlar', 'Kültür, Sanat ve Spor'])
    ]
  },
  {
    id: 'ales', short: 'ALES', name: 'ALES — Akademik Personel ve Lisansüstü Eğitimi Giriş Sınavı',
    desc: 'Sayısal 50 + Sözel 50 soru · 150 dakika', minutes: 150, penalty: 4, options: 5, info: NOTE,
    subjects: [
      sub('say', 'Sayısal', 'Sayısal Testler', 50, ['Temel Kavramlar ve Sayılar', 'Üslü ve Köklü Sayılar', 'Denklemler ve Eşitsizlikler', 'Oran-Orantı', 'Problemler', 'Kümeler ve Fonksiyonlar', 'Permütasyon, Kombinasyon, Olasılık', 'Tablo ve Grafik Yorumlama', 'Sayısal Mantık', 'Geometri']),
      sub('soz', 'Sözel', 'Sözel Testler', 50, ['Sözcükte Anlam', 'Cümlede Anlam', 'Cümle Tamamlama', 'Paragraf', 'Paragraf Tamamlama ve Akışı Bozan Cümle', 'Anlatım Bozukluğu', 'Sözel Mantık'])
    ]
  },
  {
    id: 'dgs', short: 'DGS', name: 'DGS — Dikey Geçiş Sınavı',
    desc: 'Sayısal 50 + Sözel 50 soru · 135 dakika', minutes: 135, penalty: 4, options: 5, info: NOTE,
    subjects: [
      sub('say', 'Sayısal', 'Sayısal Bölüm', 50, ['Temel Kavramlar ve Sayılar', 'Rasyonel Sayılar', 'Üslü ve Köklü Sayılar', 'Çarpanlara Ayırma', 'Denklemler ve Eşitsizlikler', 'Oran-Orantı', 'Problemler', 'Kümeler ve Fonksiyonlar', 'Permütasyon, Kombinasyon, Olasılık', 'Tablo ve Grafik', 'Sayısal Mantık', 'Geometri']),
      sub('soz', 'Sözel', 'Sözel Bölüm', 50, ['Sözcükte Anlam', 'Cümlede Anlam', 'Paragraf', 'Dil Bilgisi', 'Anlatım Bozukluğu', 'Sözel Mantık'])
    ]
  },
  {
    id: 'yds', short: 'YDS', name: 'YDS — Yabancı Dil Sınavı (İngilizce)',
    desc: '80 soru · 180 dakika · yanlışlar doğruyu götürmez', minutes: 180, penalty: 0, options: 5, info: NOTE,
    subjects: [
      sub('voc', 'Kelime Bilgisi', 'İngilizce', 6, ['Vocabulary', 'Phrasal Verbs']),
      sub('gra', 'Dil Bilgisi', 'İngilizce', 10, ['Tenses', 'Modals', 'Passive', 'Conjunctions', 'Prepositions', 'Relative Clauses', 'Conditionals']),
      sub('clo', 'Cloze Test', 'İngilizce', 10, ['Cloze Test']),
      sub('sen', 'Cümle Tamamlama', 'İngilizce', 10, ['Sentence Completion']),
      sub('tra', 'Çeviri', 'İngilizce', 6, ['İngilizce → Türkçe', 'Türkçe → İngilizce']),
      sub('rea', 'Okuma Parçaları', 'İngilizce', 20, ['Reading Comprehension']),
      sub('dia', 'Diyalog Tamamlama', 'İngilizce', 5, ['Dialogue Completion']),
      sub('res', 'Anlamca En Yakın Cümle', 'İngilizce', 4, ['Restatement']),
      sub('par', 'Paragraf Tamamlama', 'İngilizce', 4, ['Paragraph Completion']),
      sub('irr', 'Anlam Bütünlüğünü Bozan Cümle', 'İngilizce', 5, ['Irrelevant Sentence'])
    ]
  },
  {
    id: 'ehliyet', short: 'Ehliyet', name: 'Ehliyet — Sürücü Adayları Teorik Sınavı',
    desc: '50 soru · 45 dakika · geçme notu 70', minutes: 45, penalty: 0, options: 4, info: NOTE,
    subjects: [
      sub('ilk', 'İlk Yardım', 'Teorik Sınav', 12, ['İlk Yardımın Temel Uygulamaları', 'Birinci ve İkinci Değerlendirme', 'Temel Yaşam Desteği', 'Kanamalar ve Şok', 'Yaralanmalar', 'Kırık, Çıkık ve Burkulmalar', 'Bilinç Bozuklukları', 'Yanık, Donma ve Sıcak Çarpması', 'Hasta ve Yaralı Taşıma']),
      sub('tra', 'Trafik ve Çevre', 'Teorik Sınav', 23, ['Trafik İşaretleri', 'Trafik Kuralları', 'Hız Kuralları', 'Geçme ve Geçiş Önceliği', 'Durma, Duraklama ve Park Etme', 'Sürücü Belgeleri', 'Trafik Kazaları ve Sorumluluk', 'Çevre Bilgisi']),
      sub('mot', 'Araç Tekniği', 'Teorik Sınav', 9, ['Motor ve Çalışma Prensibi', 'Yakıt ve Ateşleme Sistemi', 'Yağlama ve Soğutma', 'Elektrik Sistemi', 'Aktarma Organları', 'Fren, Direksiyon ve Lastikler', 'Bakım ve Arıza Belirtileri']),
      sub('ada', 'Trafik Adabı', 'Teorik Sınav', 6, ['Trafikte Hak ve Sorumluluk', 'Empati ve İletişim', 'Öfke Yönetimi', 'Trafik Kültürü'])
    ]
  },
  {
    id: 'csidb-gys-sube-teknik', short: 'ÇŞİDB GYS Şube Md.', name: 'ÇŞİDB Görevde Yükselme — Şube Müdürü (Teknik)',
    desc: '24 konu · 100 soru · %70 ortak, %30 teknik', minutes: 120, penalty: 0, options: 4, target: 90,
    info: 'Çevre, Şehircilik ve İklim Değişikliği Bakanlığı Görevde Yükselme Sınavı, Şube Müdürü (Teknik): 100 soru; dağılım Bakanlığın konu başlıkları ve soru sayıları duyurusuna göredir. Süre (120 dk), şık sayısı (4), yanlışların doğruyu götürmediği VARSAYIMDIR; hedef puan 90; sınav duyurusundan kontrol edip düzelt.',
    subjects: [
      ['1 Sayılı CB Kararnamesi (m.97–126)', 8], ['657 Devlet Memurları Kanunu', 8], ['2709 Anayasa', 4], ['Atatürk İlkeleri ve İnkılap Tarihi', 4],
      ['4734 Kamu İhale Kanunu', 2], ['4735 Kamu İhale Sözleşmeleri Kanunu', 3], ['2872 Çevre Kanunu', 5], ['5393 Belediye Kanunu', 4],
      ['5018 Kamu Mali Yönetimi ve Kontrol Kanunu', 5], ['7552 İklim Kanunu', 4], ['4982 Bilgi Edinme Hakkı Kanunu', 3], ['6698 Kişisel Verilerin Korunması Kanunu', 3],
      ['6331 İş Sağlığı ve Güvenliği Kanunu', 4], ['2577 İdari Yargılama Usulü Kanunu', 5], ['4483 Memurların Yargılanması Kanunu', 4], ['3194 İmar Kanunu', 4],
      ['5543 İskân Kanunu', 4], ['775 Gecekondu Kanunu', 4], ['3621 Kıyı Kanunu', 4], ['4708 Yapı Denetimi Kanunu', 4],
      ['ÇED Yönetmeliği', 3], ['2942 Kamulaştırma Kanunu', 4], ['Planlı Alanlar İmar Yönetmeliği', 3], ['Sıfır Atık Yönetmeliği', 4]
    ].map(([name, count], i) => sub('g' + (i + 1), name, i < 16 ? 'Ortak Konular (%70)' : 'Teknik Konular (%30)', count, ['Genel']))
  }
];

PRESETS.forEach(p => p.subjects.forEach((s, i) => { s.color = COLORS[i % COLORS.length]; }));
