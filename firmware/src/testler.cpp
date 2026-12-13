// Donanım testleri: modül modül. Tablo donanim.yaml'dan üretilir (uretilen/moduller.inc), flash'ta durur.
#include "fab.h"
#if FAB_I2C
#include <Wire.h>
#endif
#include "uretilen/moduller.inc"

bool testler_modul(uint8_t i, FabModul* m) {
  if (i >= FAB_MODUL_SAYISI) return false;
  memcpy_P(m, &FAB_MODULLER[i], sizeof(FabModul));
  return true;
}

static void yaz(char* hedef, uint8_t boyut, const char* sabit_P, long deger = -1) {
  strncpy_P(hedef, sabit_P, boyut - 1);
  hedef[boyut - 1] = 0;
  if (deger >= 0) {
    uint8_t n = strlen(hedef);
    if (n < boyut - 8) ltoa(deger, hedef + n, 10);
  }
}

#if FAB_I2C
static bool i2c_var(uint8_t adres) {
  Wire.beginTransmission(adres);
  return Wire.endTransmission() == 0;
}
#endif

void testler_baslat() {
#if FAB_I2C
#ifdef FAB_I2C_SDA
  Wire.begin(FAB_I2C_SDA, FAB_I2C_SCL);
#else
  Wire.begin();
#endif
#endif
  FabModul m;
  for (uint8_t i = 0; i < FAB_MODUL_SAYISI; i++) {
    testler_modul(i, &m);
    if (m.pin1 == 255) continue;
    if (m.tur == TUR_CIKIS || m.tur == TUR_SERVO || m.tur == TUR_MESAFE) {
      pinMode(m.pin1, OUTPUT);
      digitalWrite(m.pin1, LOW);
    } else if (m.tur == TUR_DUGME) {
      pinMode(m.pin1, INPUT_PULLUP);
    } else if (m.tur == TUR_GIRIS) {
      pinMode(m.pin1, INPUT);
    }
    if (m.tur == TUR_MESAFE && m.pin2 != 255) pinMode(m.pin2, INPUT);
  }
}

static bool calistir(const FabModul& m, char* s, uint8_t b) {
  switch (m.tur) {
    case TUR_CIKIS:                       // 3 kez yak-söndür; sonucu kullanıcı gözler
      for (uint8_t i = 0; i < 3; i++) {
        digitalWrite(m.pin1, HIGH);
        delay(250);
        digitalWrite(m.pin1, LOW);
        delay(250);
      }
      yaz(s, b, PSTR("GOZLE"));
      return true;
    case TUR_DUGME: {                     // 5 sn içinde basılmasını bekler (düğme GND'ye bağlı)
      uint32_t t = millis();
      while (millis() - t < 5000) {
        if (digitalRead(m.pin1) == LOW) {
          yaz(s, b, PSTR("BASILDI"));
          return true;
        }
        delay(5);
      }
      yaz(s, b, PSTR("BASILMADI"));
      return false;
    }
    case TUR_GIRIS:
      yaz(s, b, PSTR("deger="), digitalRead(m.pin1));
      return true;
    case TUR_ANALOG:
      yaz(s, b, PSTR("deger="), analogRead(m.pin1));
      return true;
    case TUR_I2C:
#if FAB_I2C
      if (i2c_var(m.adres)) {
        yaz(s, b, PSTR("adres="), m.adres);
        return true;
      }
#endif
      yaz(s, b, PSTR("CEVAP_YOK"));
      return false;
    case TUR_SERVO:                       // kütüphanesiz: 0° → 180° → 90° (50 Hz darbe)
      for (uint8_t adim = 0; adim < 3; adim++) {
        uint16_t us = adim == 0 ? 600 : (adim == 1 ? 2400 : 1500);
        for (uint8_t i = 0; i < 25; i++) {
          digitalWrite(m.pin1, HIGH);
          delayMicroseconds(us);
          digitalWrite(m.pin1, LOW);
          delay(18);
        }
      }
      yaz(s, b, PSTR("GOZLE"));
      return true;
    case TUR_MESAFE: {
      digitalWrite(m.pin1, HIGH);
      delayMicroseconds(10);
      digitalWrite(m.pin1, LOW);
      unsigned long us = m.pin2 == 255 ? 0 : pulseIn(m.pin2, HIGH, 30000UL);
      if (!us) {
        yaz(s, b, PSTR("CEVAP_YOK"));
        return false;
      }
      yaz(s, b, PSTR("cm="), (long)(us / 58));
      return true;
    }
    default:                              // TUR_EKRAN, TUR_ELLE: ekranda yazı görünüyorsa çalışıyordur
      yaz(s, b, PSTR("GOZLE"));
      return true;
  }
}

int8_t test_calistir(const char* id, char* sonuc, uint8_t boyut) {
  FabModul m;
  for (uint8_t i = 0; i < FAB_MODUL_SAYISI; i++) {
    testler_modul(i, &m);
    if (strcmp_P(id, m.id)) continue;
    bool ok = calistir(m, sonuc, boyut);
    gunluk_yaz(ok ? OLAY_TEST_OK : OLAY_TEST_ERR, i);
    return ok ? 1 : 0;
  }
  return -1;
}

// Açılış testi: kullanıcı gerektirmeyenler (I2C yoklaması). Eksik modül günlüğe yazılır.
bool testler_otomatik() {
  bool hepsi = true;
#if FAB_I2C
  FabModul m;
  for (uint8_t i = 0; i < FAB_MODUL_SAYISI; i++) {
    testler_modul(i, &m);
    if (m.tur == TUR_I2C && !i2c_var(m.adres)) {
      hepsi = false;
      gunluk_yaz(OLAY_TEST_ERR, i);
    }
  }
#endif
  return hepsi;
}
