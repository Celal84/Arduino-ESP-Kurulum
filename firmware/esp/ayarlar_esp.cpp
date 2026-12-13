// Kalıcı ayarlar — ESP: NVS (Preferences). Wi-Fi şifresi ve anahtarlar yalnızca burada, cihazda durur.
// Bu klasör yalnızca ESP kartlarında derlemeye girer (PlatformIO kütüphane taraması diğer kartlarda görmesin).
#include "../src/fab.h"
#include <Preferences.h>

static uint16_t acilis = 0;

void ayarlar_baslat() {
  Preferences p;
  p.begin("fab", false);
  acilis = p.getUShort("acilis", 0) + 1;
  p.putUShort("acilis", acilis);
  p.end();
}

uint16_t ayarlar_acilis_sayisi() { return acilis; }
