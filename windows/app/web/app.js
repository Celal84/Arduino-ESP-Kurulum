// Ön yüz: yalnızca yerel arka uçla konuşur (HTTP + Server-Sent Events). pywebview JS köprüsü kullanılmaz.
const $ = id => document.getElementById(id);
let d = null, kutuTuru = '', seriSatir = 0;
const eylem = (ad, veri) => fetch('/api/eylem', { method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(Object.assign({ ad }, veri || {})) }).then(r => r.json());

const SONUC = { GOZLE: 'Çalıştı mı? Gözle', BASILDI: 'Basıldı', BASILMADI: 'Basılmadı', CEVAP_YOK: 'Cevap yok',
  YOK: 'Kartta yok', KART_YOK: 'Kart bağlı değil', PORT_MESGUL: 'Port meşgul' };
const YONTEM = { esptool: 'esptool', avrdude: 'avrdude', bossac: 'bossac', 'dfu-util': 'dfu-util' };

function yaz(id, html) { const e = $(id); if (e.dataset.son !== html) { e.innerHTML = html; e.dataset.son = html; } }

function ciz() {
  const p = d.proje, c = d.cihaz, g = d.guncelleme, y = d.yukleme;
  document.title = p.ad;
  $('ad').textContent = p.ad;
  $('alt').textContent = 'v' + p.surum + (d.demo ? ' · örnek veri' : '');
  $('bildirim').hidden = !d.bildirim; $('bildirim').textContent = d.bildirim;

  const kartDeger = c.port ? c.port : 'Bağlı değil';
  const surumDeger = c.sorgulaniyor ? '<span class="donen"></span>' : (c.surum ? 'v' + kacis(c.surum) : (c.port ? 'Bilinmiyor' : '—'));
  yaz('g-cihaz',
    satir({ simge: 'kart', renk: 'lacivert', baslik: p.kart.split(' (')[0], deger: kartDeger, durum: c.port ? 'iyi' : '', ac: 's-cihaz' }) +
    satir({ simge: 'bilgi', renk: 'gri', baslik: 'Karttaki sürüm', deger: '', id: 'r-surum' }).replace('data-deger></span>', 'data-deger>' + surumDeger + '</span>') +
    satir({ simge: 'yenile', renk: 'mavi', baslik: 'Yenile', deger: '', eylem: 'yenile', vurgu: true }));

  let gDeger = '';
  if (g.durum === 'denetleniyor') gDeger = '<span class="donen"></span>';
  else if (g.rozet) gDeger = '<span class="rozet">' + ((g.kart ? 1 : 0) + (g.uygulama ? 1 : 0) || 1) + '</span>';
  else if (g.durum === 'guncel') gDeger = 'Güncel (v' + kacis(g.surum) + ')';
  yaz('g-yazilim',
    satir({ simge: 'indir', renk: 'yesil', baslik: 'Yükle', aciklama: 'İlk kurulum, internetsiz', deger: 'v' + p.surum, eylem: 'yukle_sor' }) +
    satir({ simge: 'guncelle', renk: 'kirmizi', baslik: 'Güncellemeyi denetle', deger: '', eylem: 'denetle', id: 'r-guncelle' }).replace('data-deger></span>', 'data-deger>' + gDeger + '</span>') +
    satir({ simge: 'dosya', renk: 'turuncu', baslik: 'Dosyadan seç', deger: '', eylem: 'dosyadan' }));

  const gecen = Object.values(d.testler).filter(t => t.durum === 'iyi').length;
  const kalan = Object.values(d.testler).filter(t => t.durum === 'kotu').length;
  yaz('g-test',
    satir({ simge: 'test', renk: 'yesil', baslik: 'Donanım testi', deger: kalan ? kalan + ' sorun' : (gecen ? gecen + ' geçti' : p.moduller.length + ' modül'), durum: kalan ? 'kotu' : (gecen ? 'iyi' : ''), ac: 's-test' }) +
    satir({ simge: 'terminal', renk: 'gri', baslik: 'Seri ekran', deger: d.seri_ekran ? 'Açık' : '', ac: 's-seri' }));

  $('b-wifi').hidden = !p.wifi;
  if (p.wifi) yaz('g-wifi', satir({ simge: 'wifi', renk: 'mavi', baslik: 'Kurulum adımları', deger: '', ac: 's-wifi' }) +
    satir({ simge: 'kart', renk: 'turkuaz', baslik: 'Paneli aç', deger: p.kisa_ad.toLowerCase() + '.local', eylem: 'ac_panel' }));

  yaz('g-yardim',
    satir({ simge: 'video', renk: 'kirmizi', baslik: 'Kurulum videosu', deger: '', eylem: 'ac_video' }) +
    satir({ simge: 'kitap', renk: 'turuncu', baslik: 'Kılavuz (PDF)', deger: '', eylem: 'ac_kilavuz' }) +
    satir({ simge: 'tamir', renk: 'gri', baslik: 'Sorun giderme', deger: '', ac: 's-sorun' }) +
    satir({ simge: 'bilgi', renk: 'mavi', baslik: 'Hakkında', deger: 'v' + p.surum, ac: 's-hakkinda' }));

  // Bağlı kart sayfası
  yaz('c-bilgi', satir({ baslik: 'Kart', deger: p.kart }) + satir({ baslik: 'Yükleme yöntemi', deger: YONTEM[p.yontem] || p.yontem }) +
    (p.destek === 'deneysel' ? satir({ baslik: 'Destek', deger: 'Deneysel', durum: 'kotu' }) : ''));
  yaz('c-portlar', c.portlar.map(x => satir({ baslik: x.port, aciklama: x.aciklama, deger: x.port === c.port ? 'Seçili' : '', durum: 'iyi', eylem: 'port_sec' })).join('') ||
    '<div class="satir simgesiz"><span class="satir-baslik">Port bulunamadı</span></div>');

  // Yükleme sayfası
  $('y-adim').textContent = y.calisiyor ? y.adim : (y.tamam ? 'Bitti' : (y.hata ? 'Durdu' : 'Hazır'));
  $('y-yuzde').textContent = y.calisiyor || y.tamam ? '%' + y.yuzde : '';
  $('y-cubuk').style.width = (y.calisiyor || y.tamam ? y.yuzde : 0) + '%';
  $('y-tamam').hidden = !y.tamam; $('y-tamam').textContent = y.tamam;
  $('y-hata').hidden = !y.hata; $('y-hata').textContent = y.hata;
  if ((y.calisiyor || y.hata) && Gez.sayfa() === 'ana') Gez.ac('s-yukleme');

  // Test sayfası
  yaz('t-liste', p.moduller.map(m => {
    const t = d.testler[m.id] || { durum: 'bos', sonuc: '' };
    const deger = t.durum === 'calisiyor' ? '<span class="donen"></span>' : kacis(SONUC[t.sonuc] || (t.sonuc || '').replace('deger=', 'Değer: ').replace('adres=', 'Adres: ').replace('cm=', 'cm: '));
    const nokta = '<span class="nokta ' + (t.durum === 'iyi' ? 'iyi' : (t.durum === 'kotu' ? 'kotu' : '')) + '"></span>';
    return satir({ baslik: m.ad, deger: '', durum: t.durum === 'iyi' ? 'iyi' : (t.durum === 'kotu' ? 'kotu' : ''), eylem: 'test', id: 't-' + m.id })
      .replace('data-deger></span>', 'data-deger>' + deger + '</span>' + nokta);
  }).join('') || '<div class="satir simgesiz"><span class="satir-baslik">Bu projede modül yok</span></div>');

  $('s-anahtar').setAttribute('aria-checked', d.seri_ekran ? 'true' : 'false');
  yaz('h-liste', satir({ baslik: 'Proje', deger: p.ad }) + satir({ baslik: 'Uygulama sürümü', deger: 'v' + p.surum }) +
    satir({ baslik: 'Gömülü yazılım', deger: 'v' + p.surum }) + satir({ baslik: 'Kart', deger: p.kart }));

  kutulariYonet();
}

function kutulariYonet() {
  const g = d.guncelleme;
  if (d.eski_exe && kutuTuru !== 'eski') {
    kutuTuru = 'eski';
    return Gez.kutu('<h2>Güncelleme tamam</h2><p>Eski sürüm dosyası geri dönüşüm kutusuna taşınsın mı?</p>' +
      '<div class="kutu-satir">' + kacis(d.eski_exe) + '</div>' +
      '<button class="dugme" data-eylem="eski_evet">Taşı</button><button class="dugme ikincil" data-eylem="eski_hayir">Kalsın</button>', true);
  }
  if (g.kutu && kutuTuru !== 'guncelleme' && !Gez.kutuAcik()) {
    kutuTuru = 'guncelleme';
    const surum = (g.kart || g.uygulama).surum;
    const notlar = ((g.kart || g.uygulama).notlar || []).map(n => '<li>' + kacis(n) + '</li>').join('');
    let satirlar = '';
    if (g.kart) satirlar += '<div class="kutu-satir"><b>Kart yazılımı</b>v' + kacis(g.kart.eski) + ' → v' + kacis(g.kart.surum) + '</div>';
    else if (g.kart_bekliyor) satirlar += '<div class="kutu-satir"><b>Kart yazılımı</b>Kartı takınca yükleyebilirsin</div>';
    if (g.uygulama) satirlar += '<div class="kutu-satir"><b>Bu uygulama</b>v' + kacis(g.uygulama.eski) + ' → v' + kacis(g.uygulama.surum) + '</div>';
    Gez.kutu('<h2>Yeni sürüm: v' + kacis(surum) + '</h2>' + (notlar ? '<ul>' + notlar + '</ul>' : '<p></p>') + satirlar +
      '<button class="dugme" data-eylem="simdi_yukle">Şimdi yükle</button><button class="dugme ikincil" data-eylem="sonra">Sonra</button>', true);
  }
  if (!g.kutu && kutuTuru === 'guncelleme') { kutuTuru = ''; if (Gez.kutuAcik()) Gez.kutuKapat(); }
}

const SORUN = [
  ['Kart listede görünmüyor', 'USB kablosu yalnızca şarj kablosu olabilir; veri kablosu kullan. Başka bir USB girişini dene, sonra Yenile\'ye bas.'],
  ['Sürücü (CH340 / CP210x)', 'Aygıt Yöneticisi\'nde "Bilinmeyen aygıt" görünüyorsa kartın USB çipinin sürücüsünü kur: klon Arduino ve birçok ESP kartı CH340, bazı ESP kartları CP210x kullanır. Sürücüyü çip üreticisinin sitesinden indir.'],
  ['Yükleme başlamıyor (ESP)', 'BOOT düğmesini basılı tut, Yükle\'ye bas, yazma başlayınca bırak. Olmazsa kabloyu değiştir.'],
  ['Yükleme başlamıyor (Arduino Nano)', 'Uygulama önce yeni, sonra eski bootloader hızını kendisi dener. İkisi de olmazsa kart modelini denetle.'],
  ['Port meşgul', 'Arduino IDE, başka bir seri ekran ya da 3B yazıcı programı portu tutuyor olabilir; kapat ve yeniden dene.'],
  ['Windows Defender uyarısı', 'Uygulama imzasız olduğu için "Windows kişisel bilgisayarınızı korudu" çıkabilir: "Ek bilgi" → "Yine de çalıştır". Dosyayı yalnızca projenin kendi GitHub sayfasından indir.'],
  ['Kart sürekli yeniden başlıyor', 'Besleme yetersiz olabilir. Powerbank düşük akımda kapanır; en az 5V 2A adaptör kullan. Motor ve servoyu kartın 5V pininden besleme.'],
  ['Pil kullanıyorsan', 'İlk çalıştırmayı hep USB\'den yap; pili en son tak ve + / − yönünü iki kez denetle. Ters takılan pil kartı yakar.'],
];

function seriEkle(satirMetni) {
  const e = $('seri');
  const altta = e.scrollTop + e.clientHeight >= e.scrollHeight - 8;
  e.append(satirMetni + '\n');
  if (++seriSatir > 2000) { e.textContent = e.textContent.split('\n').slice(-1500).join('\n'); seriSatir = 1500; }
  if (altta) e.scrollTop = e.scrollHeight;
}

document.addEventListener('eylem', e => {
  const { ad, hedef } = e.detail;
  const dogrudan = ['yenile', 'denetle', 'dosyadan', 'sonra', 'simdi_yukle', 'bildirim_kapat'];
  if (dogrudan.includes(ad)) { if (ad === 'sonra' || ad === 'simdi_yukle') { kutuTuru = ad === 'sonra' ? 'guncelleme' : ''; Gez.kutuKapat(); } eylem(ad); }
  if (ad === 'simdi_yukle') Gez.ac('s-yukleme');
  if (ad === 'yukle_sor') {
    const uyari = d.proje.esptool ? 'İlk kurulum karttaki ayarları (Wi-Fi dahil) siler. Ayarları korumak için "Güncellemeyi denetle"yi kullan.' : 'Karttaki yazılımın üzerine yazılır.';
    Gez.kutu('<h2>v' + kacis(d.proje.surum) + ' yüklensin mi?</h2><p>' + uyari + '</p>' +
      (d.cihaz.port ? '' : '<div class="kutu-satir"><b>Kart bağlı değil</b>USB kablosunu tak ve yeniden dene.</div>') +
      '<button class="dugme" data-eylem="yukle_evet"' + (d.cihaz.port ? '' : ' disabled') + '>Yükle</button><button class="dugme ikincil" data-geri>Vazgeç</button>');
  }
  if (ad === 'yukle_evet') { Gez.kutuKapat(); eylem('yukleme_kapat').then(() => eylem('yukle')); Gez.ac('s-yukleme'); }
  if (ad === 'test') eylem('test', { id: hedef.id.slice(2) });
  if (ad === 'port_sec') eylem('port_sec', { port: hedef.querySelector('.satir-baslik').firstChild.textContent });
  if (ad.startsWith('ac_')) eylem('ac', { tur: ad.slice(3) });
  if (ad === 'seri_anahtar') eylem('seri_ekran', { ac: !d.seri_ekran });
  if (ad === 'seri_temizle') { $('seri').textContent = ''; seriSatir = 0; }
  if (ad === 'seri_kopyala') {
    const metin = $('seri').textContent;
    (navigator.clipboard ? navigator.clipboard.writeText(metin) : Promise.reject()).catch(() => {
      const s = window.getSelection(); s.selectAllChildren($('seri')); document.execCommand('copy'); s.removeAllRanges();
    });
    hedef.textContent = 'Kopyalandı'; setTimeout(() => { hedef.textContent = 'Kopyala'; }, 1200);
  }
  if (ad === 'eski_evet' || ad === 'eski_hayir') { Gez.kutuKapat(); eylem('eski_sil', { onay: ad === 'eski_evet' }); }
});
document.addEventListener('kutu-kapandi', () => { if (kutuTuru === 'guncelleme' && d && d.guncelleme.kutu) eylem('sonra'); });
document.addEventListener('sayfa-kapandi', e => { if (e.detail === 's-yukleme' && d && !d.yukleme.calisiyor) eylem('yukleme_kapat'); });
window.addEventListener('beforeunload', e => { if (d && d.yukleme.calisiyor) { e.preventDefault(); e.returnValue = 'Yükleme sürüyor'; } });

function baslat() {
  $('sorun').innerHTML = SORUN.map(([b, a]) => '<h3>' + kacis(b) + '</h3><p>' + kacis(a) + '</p>').join('');
  const akis = new EventSource('/api/olaylar');
  akis.addEventListener('durum', e => {
    const ilk = !d; d = JSON.parse(e.data); ciz();
    if (ilk) {
      const ap = d.proje.ap_adi;
      $('w-adimlar').innerHTML = ['Karta yazılımı yükle ve USB\'ye takılı bırak.', 'Telefonda Wi-Fi ayarlarından "' + kacis(ap) + '" ağına bağlan ya da aşağıdaki kodu okut.',
        'Açılan sayfada kendi Wi-Fi ağını seç, şifresini yaz.', 'Kart yeniden başlar ve ağa bağlanır; paneli "' + kacis(d.proje.kisa_ad.toLowerCase()) + '.local" adresinden aç.'].map(x => '<li>' + x + '</li>').join('');
      $('w-qr').src = '/api/qr.svg';
      $('w-baglanti').innerHTML = satir({ baslik: 'Kurulum sayfasını aç', aciklama: 'Kurulum ağına bağlıyken', deger: '192.168.4.1', eylem: 'ac_kurulum_sayfasi', vurgu: true }) +
        satir({ baslik: 'Paneli aç', aciklama: 'Kart ağa bağlandıktan sonra', deger: '', eylem: 'ac_panel', vurgu: true });
      document.body.dataset.hazir = '1';
    }
  });
  akis.addEventListener('seri', e => seriEkle(JSON.parse(e.data)));
}
baslat();
