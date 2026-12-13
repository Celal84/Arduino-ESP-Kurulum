// Wi-Fi kurulumu: kayıtlı ağ yoksa ya da bağlanılamıyorsa "<Ad>-Kurulum" ağı + captive portal.
// Ekran varsa kurulum ağının QR kodu ekranda gösterilir. Şifre yalnızca NVS'te durur.
#include "ag.h"
#include <DNSServer.h>
#include <ESPmDNS.h>
#include "../src/uretilen/metinler.h"
#if FAB_EKRAN
#include "qrcode.h"   // ESP-IDF'in yerleşik QR üreticisi (ek kütüphane yok)
#endif

static DNSServer dns;
static bool kurulum = false, bagli = false;
static char ip_yazi[20];

bool wifi_kurulum_modu() { return kurulum; }

#if FAB_EKRAN
static esp_qrcode_handle_t qr;
static void qr_ciz() {
  int n = esp_qrcode_get_size(qr);
  int olcek = EKRAN_H / n;              // 128x64 OLED'de 29 modül × 2 piksel
  if (olcek < 1) olcek = 1;
  int x0 = (EKRAN_W - n * olcek) / 2, y0 = EKRAN_H - n * olcek;
  if (y0 >= EKRAN_SATIR_H) ekran_yazi(0, F(METIN_WIFI_KUR));
  for (int y = 0; y < n; y++)
    for (int x = 0; x < n; x++)
      if (esp_qrcode_get_module(qr, x, y)) ekran_kutu(x0 + x * olcek, y0 + y * olcek, olcek, olcek);
}
static void qr_goster(esp_qrcode_handle_t h) {
  qr = h;
  ekran_ciz(qr_ciz);
}
#endif

static void kurulum_ac() {
  kurulum = true;
  WiFi.mode(WIFI_AP_STA);
  WiFi.softAP(FAB_AP_ADI);
  dns.start(53, "*", WiFi.softAPIP());
  Serial.print(F("# Wi-Fi kurulumu: \"" FAB_AP_ADI "\" agina baglan, http://192.168.4.1\n"));
#if FAB_EKRAN
  esp_qrcode_config_t ayar = ESP_QRCODE_CONFIG_DEFAULT();
  ayar.display_func = qr_goster;
  ayar.max_qrcode_version = 5;
  ayar.qrcode_ecc_level = ESP_QRCODE_ECC_LOW;
  esp_qrcode_generate(&ayar, "WIFI:T:nopass;S:" FAB_AP_ADI ";;");
#endif
}

static void baglandi() {
  bagli = true;
  IPAddress ip = WiFi.localIP();
  snprintf(ip_yazi, sizeof(ip_yazi), "%u.%u.%u.%u", ip[0], ip[1], ip[2], ip[3]);
  gunluk_yaz(OLAY_WIFI, (int16_t)WiFi.RSSI());
  Serial.printf("# Wi-Fi baglandi: http://%s\n", ip_yazi);
  if (kurulum) {                      // ağ sonradan geldiyse kurulum ağını kapat
    dns.stop();
    WiFi.softAPdisconnect(true);
    WiFi.mode(WIFI_STA);
    kurulum = false;
  }
  MDNS.begin(FAB_KISA_AD);            // http://<ad>.local
  MDNS.addService("http", "tcp", 80);
  ekran_durum(F(METIN_WIFI_BAGLI), ip_yazi);
}

void wifi_baslat() {
  Preferences p;
  p.begin("fab", true);
  String ssid = p.getString("ssid", ""), sifre = p.getString("sifre", "");
  p.end();
  WiFi.persistent(false);
  WiFi.setHostname(FAB_KISA_AD);
  WiFi.setAutoReconnect(true);
  if (ssid.length()) {
    WiFi.mode(WIFI_STA);
    WiFi.begin(ssid.c_str(), sifre.c_str());
    for (uint8_t i = 0; i < 60 && WiFi.status() != WL_CONNECTED; i++) {   // en çok 15 sn
      delay(250);
      seri_dongu();
    }
  }
  if (WiFi.status() == WL_CONNECTED) baglandi();
  else kurulum_ac();                  // kayıtlı ağ varsa arka planda denemeye devam eder (AP+STA)
}

void wifi_dongu() {
  if (kurulum) dns.processNextRequest();
  bool simdi = WiFi.status() == WL_CONNECTED;
  if (simdi && !bagli) baglandi();
  else if (!simdi && bagli) {
    bagli = false;
    gunluk_yaz(OLAY_WIFI_KOPTU);
  }
}
