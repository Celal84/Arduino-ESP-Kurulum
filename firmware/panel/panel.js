// Cihaz paneli. Firmware'in içine gömülür (scripts/pio_panel.py); LittleFS kullanmaz.
const $ = id => document.getElementById(id);
const api = (yol, secenek) => fetch('/api/' + yol, secenek).then(r => r.json());
const gonder = (yol, veri) => api(yol, { method: 'POST', body: new URLSearchParams(veri || {}) });
let durum = {}, gun = {}, zamanlayici = 0;

const OLAY = { ACILIS: 'Açıldı', TEST_OK: 'Test geçti', TEST_ERR: 'Test başarısız', WIFI_BAGLANDI: 'Wi-Fi bağlandı',
  WIFI_KOPTU: 'Wi-Fi koptu', OTA_BASLADI: 'Güncelleme başladı', OTA_OK: 'Güncelleme tamam', OTA_HATA: 'Güncelleme hatası',
  GERI_DONUS: 'Eski sürüme dönüldü', VOLTAJ_DUSTU: 'Voltaj düştü', COKME: 'Beklenmeyen yeniden başlama' };
const SONUC = { GOZLE: 'Çalıştı mı? Gözle', BASILDI: 'Basıldı', BASILMADI: 'Basılmadı', CEVAP_YOK: 'Cevap yok' };

async function yukle() {
  durum = await api('durum');
  document.title = durum.ad;
  $('ad').textContent = durum.ad;
  $('surum').textContent = 'v' + durum.surum + ' · ' + durum.kart;
  $('ana-gruplar').innerHTML =
    '<p class="grup-adi">Cihaz</p><div class="grup">' +
    satir({ simge: 'guncelle', renk: 'kirmizi', baslik: 'Güncelleme', deger: '', ac: 's-guncelle', id: 'r-guncelle' }) +
    satir({ simge: 'wifi', renk: 'mavi', baslik: 'Wi-Fi', deger: durum.kurulum ? 'Kurulum' : durum.ssid, ac: 's-wifi' }) +
    '</div><p class="grup-adi">Bakım</p><div class="grup">' +
    satir({ simge: 'test', renk: 'yesil', baslik: 'Donanım testi', deger: durum.moduller.length, ac: 's-test' }) +
    satir({ simge: 'kalp', renk: 'turuncu', baslik: 'Arıza tespiti', ac: 's-tani' }) +
    satir({ simge: 'liste', renk: 'gri', baslik: 'Olay günlüğü', ac: 's-gunluk' }) + '</div>';
  $('t-liste').innerHTML = durum.moduller.map(m =>
    satir({ baslik: m.ad, deger: '', eylem: 'test', id: 't-' + m.id })).join('') ||
    '<div class="satir simgesiz"><span class="satir-baslik">Modül yok</span></div>';
  if (durum.kurulum) Gez.ac('s-wifi');
  guncellemeDurumu();
}

async function guncellemeDurumu() {
  gun = await api('guncelle/durum');
  const yeni = gun.durum === 'var' && !gun.engelli;
  const r = $('r-guncelle');
  if (r) r.querySelector('[data-deger]').innerHTML = yeni ? '<span class="rozet">1</span>' : '';
  const b = $('bildirim');
  b.hidden = !yeni;
  b.textContent = yeni ? 'Yeni sürüm var: v' + gun.yeni_surum : '';
  const yazi = { bos: 'Henüz denetlenmedi', denetleniyor: 'Denetleniyor…', guncel: 'Güncel', var: 'Yeni sürüm: v' + gun.yeni_surum,
    indiriliyor: 'İndiriliyor… %' + gun.yuzde, bitti: 'Yüklendi, yeniden başlıyor…', hata: gun.mesaj || 'Hata' }[gun.durum];
  $('g-durum').innerHTML = satir({ baslik: 'Yüklü sürüm', deger: 'v' + durum.surum }) +
    satir({ baslik: 'Durum', deger: yazi, durum: gun.durum === 'hata' ? 'kotu' : (gun.durum === 'guncel' ? 'iyi' : '') }) +
    satir({ baslik: 'Güncellemeyi denetle', eylem: 'denetle', vurgu: true, deger: '' });
  $('g-not').innerHTML = gun.engelli ? 'v' + kacis(gun.yeni_surum) + ' bu cihazda sorun çıkardı ve engellendi. Daha yeni sürüm çıkınca engel kalkar.'
    : (gun.durum === 'var' ? (gun.notlar || []).map(kacis).join('<br>') : '');
  $('g-dugme').hidden = gun.durum !== 'var';
  $('g-dugme').disabled = !!gun.engelli;
  $('g-ilerleme').hidden = gun.durum !== 'indiriliyor';
  $('g-cubuk').style.width = (gun.yuzde || 0) + '%';
  clearTimeout(zamanlayici);
  if (gun.durum === 'denetleniyor' || gun.durum === 'indiriliyor') zamanlayici = setTimeout(guncellemeDurumu, 1000);
  if (gun.durum === 'bitti') zamanlayici = setTimeout(() => location.reload(), 15000);
}

async function wifiSayfasi() {
  $('w-durum').innerHTML = satir({ baslik: durum.kurulum ? 'Kurulum modu' : 'Bağlı ağ', deger: durum.kurulum ? '' : durum.ssid }) +
    (durum.kurulum ? '' : satir({ baslik: 'Adres', deger: durum.ip }) + satir({ baslik: 'Sinyal', deger: durum.rssi + ' dBm' }));
  const aglar = await api('wifi/tara');
  $('w-aglar').innerHTML = aglar.map(a => satir({ baslik: a.ssid, deger: a.rssi + ' dBm' + (a.sifreli ? ' 🔒' : ''), eylem: 'ag' })).join('') ||
    '<div class="satir simgesiz"><span class="satir-baslik">Ağ bulunamadı</span></div>';
}

async function taniSayfasi() {
  const t = await api('tani');
  const sure = s => s < 3600 ? Math.floor(s / 60) + ' dk' : Math.floor(s / 3600) + ' sa ' + Math.floor(s % 3600 / 60) + ' dk';
  $('a-liste').innerHTML = satir({ baslik: 'Son yeniden başlama', deger: t.reset_nedeni, durum: t.cokme ? 'kotu' : '' }) +
    satir({ baslik: 'Çalışma süresi', deger: sure(t.calisma_sn) }) +
    satir({ baslik: 'Açılış sayısı', deger: t.acilis_sayisi }) +
    satir({ baslik: 'Boş bellek', deger: Math.round(t.bos_bellek / 1024) + ' KB' }) +
    satir({ baslik: 'En düşük bellek', deger: Math.round(t.en_dusuk_bellek / 1024) + ' KB', durum: t.en_dusuk_bellek < 20000 ? 'kotu' : '' }) +
    satir({ baslik: 'Voltaj düşmesi', deger: t.voltaj_dusmesi + ' kez', durum: t.voltaj_dusmesi ? 'kotu' : 'iyi' });
}

async function gunlukSayfasi() {
  const ham = await fetch('/api/gunluk').then(r => r.text());
  $('gunluk').textContent = ham.trim().split('\n').filter(Boolean).map(s => {
    const [acilis, ms, olay, deger] = s.split(';');
    return '#' + acilis + '  ' + (ms / 1000).toFixed(0).padStart(6) + ' sn  ' + (OLAY[olay] || olay) + (deger && deger !== '0' ? ' (' + deger + ')' : '');
  }).reverse().join('\n') || 'Kayıt yok.';
}

document.addEventListener('sayfa-acildi', e => {
  ({ 's-wifi': wifiSayfasi, 's-tani': taniSayfasi, 's-gunluk': gunlukSayfasi, 's-guncelle': guncellemeDurumu }[e.detail] || (() => {}))();
});

document.addEventListener('eylem', async e => {
  const { ad, hedef } = e.detail;
  if (ad === 'denetle') { await gonder('guncelle/denetle'); guncellemeDurumu(); }
  if (ad === 'guncelle') {
    Gez.kutu('<h2>v' + kacis(gun.yeni_surum) + ' yüklensin mi?</h2><p>Cihaz birkaç dakika içinde yeniden başlar. Fişi çekme.</p>' +
      '<button class="dugme" data-eylem="guncelle-evet">Güncelle</button><button class="dugme ikincil" data-geri>Vazgeç</button>');
  }
  if (ad === 'guncelle-evet') { Gez.kutuKapat(); await gonder('guncelle/baslat'); guncellemeDurumu(); }
  if (ad === 'test') {
    const d = hedef.querySelector('[data-deger]');
    d.className = 'satir-deger'; d.innerHTML = '<span class="donen"></span>';
    const r = await gonder('test', { id: hedef.id.slice(2) });
    d.className = 'satir-deger ' + (r.ok ? 'iyi' : 'kotu');
    d.textContent = SONUC[r.sonuc] || r.sonuc;
  }
  if (ad === 'ag') {
    const ssid = hedef.querySelector('.satir-baslik').textContent;
    Gez.kutu('<h2>' + kacis(ssid) + '</h2><p>Wi-Fi şifresini yaz.</p><div class="kutu-satir"><input class="alan" id="sifre" type="password" placeholder="Şifre" autocomplete="off"></div>' +
      '<button class="dugme" data-eylem="ag-kaydet" data-ssid="' + kacis(ssid) + '">Bağlan</button><button class="dugme ikincil" data-geri>Vazgeç</button>');
    $('sifre').focus();
  }
  if (ad === 'ag-kaydet') {
    await gonder('wifi', { ssid: hedef.dataset.ssid, sifre: $('sifre').value });
    Gez.kutu('<h2>Kaydedildi</h2><p>Cihaz yeniden başlıyor ve ağa bağlanıyor. Bağlanınca adresi ekranda ve yönlendiricinin cihaz listesinde görünür.</p>', true);
  }
});
yukle();
