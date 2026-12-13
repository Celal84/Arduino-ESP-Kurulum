// Ortak bildirimler. Kart bilgisi uretilen/config.h dosyasından gelir (donanim.yaml → scripts/uret.py).
#pragma once
#include <Arduino.h>
#include "uretilen/config.h"

// ── Olay günlüğü
enum Olay : uint8_t {
  OLAY_ACILIS, OLAY_TEST_OK, OLAY_TEST_ERR, OLAY_WIFI, OLAY_WIFI_KOPTU, OLAY_OTA_BASLADI,
  OLAY_OTA_OK, OLAY_OTA_HATA, OLAY_GERI_DONUS, OLAY_VOLTAJ, OLAY_COKME, OLAY_SAYISI
};
void gunluk_baslat();
void gunluk_yaz(Olay olay, int16_t deger = 0);
void gunluk_seri();                       // "LOG:<ms>;<olay>;<deger>" satırları + "OK:LOG <n>"
uint8_t gunluk_sayi();
bool gunluk_satir(uint8_t i, char* hedef, uint8_t boyut);   // i=0 en eski

// ── Kalıcı ayarlar (AVR/Renesas: EEPROM, ESP: NVS, diğer: yok)
void ayarlar_baslat();
uint16_t ayarlar_acilis_sayisi();

// ── Seri menü: VER, LIST, TEST <id>, LOG
void seri_baslat();
void seri_dongu();

// ── Donanım testleri
#define TUR_CIKIS 1
#define TUR_DUGME 2
#define TUR_GIRIS 3
#define TUR_ANALOG 4
#define TUR_I2C 5
#define TUR_SERVO 6
#define TUR_MESAFE 7
#define TUR_EKRAN 8
#define TUR_ELLE 9
struct FabModul {
  const char* id;
  const char* ad;
  uint8_t tur, pin1, pin2, adres;
};
void testler_baslat();
bool testler_modul(uint8_t i, FabModul* m);                  // tabloyu flash'tan okur
int8_t test_calistir(const char* id, char* sonuc, uint8_t boyut);   // 1=OK, 0=ERR, -1=böyle modül yok
bool testler_otomatik();                                     // açılışta: kullanıcı gerektirmeyen testler

// ── Ekran (FAB_EKRAN: 0 yok, 1 OLED, 2 TFT)
typedef void (*EkranCizici)();
void ekran_baslat();
void ekran_ciz(EkranCizici f);            // PSRAM/ESP: tek seferde; yoksa şerit/sayfa bazlı (f birden çok kez çağrılır)
void ekran_yazi(uint8_t satir, const __FlashStringHelper* yazi);
void ekran_yazi_ram(uint8_t satir, const char* yazi);
void ekran_kutu(int16_t x, int16_t y, int16_t w, int16_t h);
void ekran_durum(const __FlashStringHelper* satir2, const char* satir3 = nullptr);

// ── Ağ (yalnızca FAB_WIFI; firmware/ag/ klasörü Wi-Fi'sız kartta derlemeye hiç girmez)
#if FAB_WIFI
void ag_baslat();
void ag_dongu();
#endif
