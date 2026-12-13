// Kalıcı ayarlar. Wi-Fi'sız kartlarda EEPROM; ESP'de NVS (Preferences). Şifre/anahtar yalnızca cihazda durur.
#include "fab.h"

static uint16_t acilis = 0;

#if FAB_ESP
#include <Preferences.h>
void ayarlar_baslat() {
  Preferences p;
  p.begin("fab", false);
  acilis = p.getUShort("acilis", 0) + 1;
  p.putUShort("acilis", acilis);
  p.end();
}
#elif FAB_EEPROM
#include <EEPROM.h>
#define SIHIR 0xFAB1
void ayarlar_baslat() {
  uint16_t sihir;
  EEPROM.get(0, sihir);
  if (sihir != SIHIR) {
    sihir = SIHIR;
    EEPROM.put(0, sihir);
    acilis = 0;
  } else {
    EEPROM.get(2, acilis);
  }
  acilis++;
  EEPROM.put(2, acilis);
}
#else
void ayarlar_baslat() { acilis = 1; }     // bu kartta kalıcı bellek kullanılmıyor
#endif

uint16_t ayarlar_acilis_sayisi() { return acilis; }
