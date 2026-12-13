// Arıza tespiti: yeniden başlama nedeni, en düşük bellek, voltaj düşmesi sayacı, kalıcı olay günlüğü.
// LittleFS yalnızca günlük/veri içindir; ilk açılışta kendiliğinden biçimlenir.
#include "ag.h"
#include <LittleFS.h>
#include <esp_system.h>

#define GUNLUK_DOSYA "/gunluk.txt"
#define GUNLUK_ESKI "/gunluk.eski"
#define GUNLUK_SINIR 24000

static bool fs_hazir = false, fs_denendi = false;
static uint16_t voltaj_sayaci = 0, acilis_no = 0;
static esp_reset_reason_t neden;

static bool fs_ac() {
  if (!fs_denendi) {
    fs_denendi = true;
    fs_hazir = LittleFS.begin(true);    // true: bozuk/boşsa biçimlendir
  }
  return fs_hazir;
}

static const char* neden_yazi(esp_reset_reason_t r) {
  switch (r) {
    case ESP_RST_POWERON: return "Güç verildi";
    case ESP_RST_SW: return "Yazılım yeniden başlattı";
    case ESP_RST_PANIC: return "Çökme";
    case ESP_RST_INT_WDT:
    case ESP_RST_TASK_WDT:
    case ESP_RST_WDT: return "Kilitlenme (watchdog)";
    case ESP_RST_BROWNOUT: return "Voltaj düştü";
    case ESP_RST_DEEPSLEEP: return "Uykudan uyandı";
    case ESP_RST_EXT: return "Reset düğmesi";
    default: return "Bilinmiyor";
  }
}
static bool cokme_mi(esp_reset_reason_t r) {
  return r == ESP_RST_PANIC || r == ESP_RST_INT_WDT || r == ESP_RST_TASK_WDT || r == ESP_RST_WDT || r == ESP_RST_BROWNOUT;
}

void tani_kaydet(uint8_t, const char* ad, int16_t deger) {
  if (!fs_ac()) return;
  File f = LittleFS.open(GUNLUK_DOSYA, FILE_APPEND);
  if (!f) return;
  if (f.size() > GUNLUK_SINIR) {        // dosya büyüdüyse eskisini bir kez sakla
    f.close();
    LittleFS.remove(GUNLUK_ESKI);
    LittleFS.rename(GUNLUK_DOSYA, GUNLUK_ESKI);
    f = LittleFS.open(GUNLUK_DOSYA, FILE_APPEND);
    if (!f) return;
  }
  f.printf("%u;%lu;%s;%d\n", acilis_no, (unsigned long)millis(), ad, deger);
  f.close();
}

void tani_baslat() {
  neden = esp_reset_reason();
  acilis_no = ayarlar_acilis_sayisi();
  Preferences p;
  p.begin("fab", false);
  voltaj_sayaci = p.getUShort("voltaj", 0);
  if (neden == ESP_RST_BROWNOUT) p.putUShort("voltaj", ++voltaj_sayaci);
  p.end();
  if (neden == ESP_RST_BROWNOUT) gunluk_yaz(OLAY_VOLTAJ, (int16_t)voltaj_sayaci);
  else if (cokme_mi(neden)) gunluk_yaz(OLAY_COKME, (int16_t)neden);
}

size_t tani_json(char* hedef, size_t boyut) {
  return snprintf(hedef, boyut,
                  "{\"reset_nedeni\":\"%s\",\"cokme\":%s,\"calisma_sn\":%lu,\"acilis_sayisi\":%u,"
                  "\"bos_bellek\":%u,\"en_dusuk_bellek\":%u,\"voltaj_dusmesi\":%u,\"psram\":%u}",
                  neden_yazi(neden), cokme_mi(neden) ? "true" : "false", (unsigned long)(millis() / 1000), acilis_no,
                  (unsigned)ESP.getFreeHeap(), (unsigned)ESP.getMinFreeHeap(), voltaj_sayaci, (unsigned)ESP.getPsramSize());
}

void tani_gunluk_gonder() {
  sunucu.setContentLength(CONTENT_LENGTH_UNKNOWN);
  sunucu.send(200, "text/plain; charset=utf-8", "");
  if (!fs_ac()) return;
  for (const char* yol : {GUNLUK_ESKI, GUNLUK_DOSYA}) {
    File f = LittleFS.open(yol, FILE_READ);
    if (!f) continue;
    char tampon[512];
    size_t n;
    while ((n = f.read((uint8_t*)tampon, sizeof(tampon))) > 0) sunucu.sendContent(tampon, n);
    f.close();
  }
  sunucu.sendContent("");
}
