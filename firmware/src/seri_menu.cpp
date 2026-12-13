// Seri menü — satır tabanlı yalın metin protokolü (docs/seri-protokol.md). JSON ve String sınıfı yok.
#include "fab.h"

static char tampon[33];
static uint8_t uzunluk = 0;

static void ver_yaz() {
  Serial.print(F("OK:VER " FAB_KISA_AD " " FAB_SURUM " " FAB_KART "\n"));
}

static void liste_yaz() {
  FabModul m;
  for (uint8_t i = 0; i < FAB_MODUL_SAYISI; i++) {
    if (!testler_modul(i, &m)) continue;
    Serial.print(F("MOD:"));
    Serial.print((const __FlashStringHelper*)m.id);
    Serial.print(';');
    Serial.print(m.tur);
    Serial.print(';');
    Serial.print((const __FlashStringHelper*)m.ad);
    Serial.print('\n');
  }
  Serial.print(F("OK:LIST "));
  Serial.print(FAB_MODUL_SAYISI);
  Serial.print('\n');
}

static void test_yaz(const char* id) {
  char sonuc[24];
  int8_t r = test_calistir(id, sonuc, sizeof(sonuc));
  Serial.print(r == 1 ? F("OK:TEST ") : F("ERR:TEST "));
  Serial.print(id);
  Serial.print(' ');
  Serial.print(r < 0 ? "YOK" : sonuc);
  Serial.print('\n');
}

static void komut_isle(char* satir) {
  char* arg = strchr(satir, ' ');
  if (arg) {
    *arg++ = 0;
    while (*arg == ' ') arg++;
  }
  for (char* p = satir; *p; p++) *p = toupper(*p);
  if (!strcmp_P(satir, PSTR("VER"))) ver_yaz();
  else if (!strcmp_P(satir, PSTR("LIST"))) liste_yaz();
  else if (!strcmp_P(satir, PSTR("TEST")) && arg && *arg) test_yaz(arg);
  else if (!strcmp_P(satir, PSTR("LOG"))) gunluk_seri();
  else if (*satir) Serial.print(F("ERR:KOMUT\n"));
}

void seri_baslat() {
  Serial.begin(115200);
  Serial.print(F("\n# " FAB_AD " v" FAB_SURUM " (" FAB_KART ")\n"));
}

void seri_dongu() {
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\r') continue;
    if (c == '\n') {
      tampon[uzunluk] = 0;
      uzunluk = 0;
      komut_isle(tampon);
    } else if (uzunluk < sizeof(tampon) - 1) {
      tampon[uzunluk++] = c;
    }
  }
}
