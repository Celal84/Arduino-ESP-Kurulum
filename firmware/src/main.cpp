// Ana akış. İş mantığı modüllerdedir; bu dosya küçük kalır.
#include "fab.h"
#include "uretilen/metinler.h"

void setup() {
  seri_baslat();
  ayarlar_baslat();
  gunluk_baslat();
  gunluk_yaz(OLAY_ACILIS, (int16_t)ayarlar_acilis_sayisi());
  testler_baslat();
  ekran_baslat();
#if FAB_PIL
  ekran_durum(F(METIN_KUTUP), METIN_KUTUP2);   // kutup uyarısı: pil en son takılır
  delay(2500);
#endif
  testler_otomatik();
#if FAB_WIFI
  ag_baslat();
#else
  ekran_durum(F(METIN_HAZIR));
#endif
}

void loop() {
  seri_dongu();
#if FAB_WIFI
  ag_dongu();
#endif
}
