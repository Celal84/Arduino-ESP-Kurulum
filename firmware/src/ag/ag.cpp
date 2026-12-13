#include "ag.h"

void ag_baslat() {
  tani_baslat();
  ota_baslat();
  wifi_baslat();
  panel_baslat();
}

void ag_dongu() {
  wifi_dongu();
  sunucu.handleClient();
  ota_dongu();
}
