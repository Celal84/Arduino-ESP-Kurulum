// Olay günlüğü: RAM'de halka tampon (küçük kartlarda 8 kayıt). Seri porttan LOG ile okunur.
#include "fab.h"

struct Kayit {
  uint32_t ms;
  int16_t deger;
  uint8_t olay;
};
static Kayit kayitlar[FAB_GUNLUK_BOYU];
static uint8_t bas = 0, sayi = 0;

static const char O0[] PROGMEM = "ACILIS";
static const char O1[] PROGMEM = "TEST_OK";
static const char O2[] PROGMEM = "TEST_ERR";
static const char O3[] PROGMEM = "WIFI_BAGLANDI";
static const char O4[] PROGMEM = "WIFI_KOPTU";
static const char O5[] PROGMEM = "OTA_BASLADI";
static const char O6[] PROGMEM = "OTA_OK";
static const char O7[] PROGMEM = "OTA_HATA";
static const char O8[] PROGMEM = "GERI_DONUS";
static const char O9[] PROGMEM = "VOLTAJ_DUSTU";
static const char O10[] PROGMEM = "COKME";
static const char* const OLAY_ADLARI[] PROGMEM = {O0, O1, O2, O3, O4, O5, O6, O7, O8, O9, O10};

#if FAB_WIFI
void tani_kaydet(uint8_t olay, const char* ad, int16_t deger);   // ag/tani.cpp: kalıcı günlük (LittleFS)
#endif

void gunluk_baslat() {}

void gunluk_yaz(Olay olay, int16_t deger) {
  uint8_t i = (bas + sayi) % FAB_GUNLUK_BOYU;
  if (sayi == FAB_GUNLUK_BOYU) bas = (bas + 1) % FAB_GUNLUK_BOYU;
  else sayi++;
  kayitlar[i].ms = millis();
  kayitlar[i].olay = olay;
  kayitlar[i].deger = deger;
#if FAB_WIFI
  char ad[16];
  const char* adp;
  memcpy_P(&adp, &OLAY_ADLARI[olay < OLAY_SAYISI ? olay : 0], sizeof(adp));
  strncpy_P(ad, adp, sizeof(ad) - 1);
  ad[sizeof(ad) - 1] = 0;
  tani_kaydet(olay, ad, deger);
#endif
}

uint8_t gunluk_sayi() { return sayi; }

bool gunluk_satir(uint8_t i, char* hedef, uint8_t boyut) {
  if (i >= sayi || boyut < 36) return false;
  const Kayit& k = kayitlar[(bas + i) % FAB_GUNLUK_BOYU];
  ultoa(k.ms, hedef, 10);
  uint8_t n = strlen(hedef);
  hedef[n++] = ';';
  char ad[16];
  const char* adp;
  memcpy_P(&adp, &OLAY_ADLARI[k.olay < OLAY_SAYISI ? k.olay : 0], sizeof(adp));
  strncpy_P(ad, adp, sizeof(ad) - 1);
  ad[sizeof(ad) - 1] = 0;
  strcpy(hedef + n, ad);
  n = strlen(hedef);
  hedef[n++] = ';';
  itoa(k.deger, hedef + n, 10);
  return true;
}

void gunluk_seri() {
  char satir[40];
  for (uint8_t i = 0; i < sayi; i++) {
    if (!gunluk_satir(i, satir, sizeof(satir))) continue;
    Serial.print(F("LOG:"));
    Serial.print(satir);
    Serial.print('\n');
  }
  Serial.print(F("OK:LOG "));
  Serial.print(sayi);
  Serial.print('\n');
}
