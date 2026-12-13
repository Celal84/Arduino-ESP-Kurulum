// Web paneli: arayüz firmware'in içine gömülüdür (uretilen/panel_gz.h); LittleFS'ten bağımsızdır.
#include "ag.h"
#include <ArduinoJson.h>
#include "../src/uretilen/panel_gz.h"

WebServer sunucu(80);

static void json_gonder(const JsonDocument& belge) {
  String cikti;
  serializeJson(belge, cikti);
  sunucu.send(200, "application/json", cikti);
}

static void ana_sayfa() {
  sunucu.sendHeader("Content-Encoding", "gzip");
  sunucu.sendHeader("Cache-Control", "no-cache");
  sunucu.send_P(200, "text/html; charset=utf-8", (const char*)PANEL_GZ, PANEL_GZ_BOYUT);
}

static void durum() {
  JsonDocument b;
  b["ad"] = FAB_AD;
  b["surum"] = FAB_SURUM;
  b["kart"] = FAB_KART;
  b["kurulum"] = wifi_kurulum_modu();
  b["ssid"] = WiFi.SSID();
  b["ip"] = WiFi.localIP().toString();
  b["rssi"] = WiFi.RSSI();
  JsonArray liste = b["moduller"].to<JsonArray>();
  FabModul m;
  for (uint8_t i = 0; i < FAB_MODUL_SAYISI; i++) {
    testler_modul(i, &m);
    JsonObject o = liste.add<JsonObject>();
    o["id"] = m.id;
    o["ad"] = m.ad;
    o["tur"] = m.tur;
  }
  json_gonder(b);
}

static void test() {
  char sonuc[24] = "YOK";
  int8_t r = test_calistir(sunucu.arg("id").c_str(), sonuc, sizeof(sonuc));
  JsonDocument b;
  b["ok"] = r == 1;
  b["sonuc"] = sonuc;
  json_gonder(b);
}

static void wifi_tara() {
  JsonDocument b;
  JsonArray liste = b.to<JsonArray>();
  int n = WiFi.scanNetworks();
  for (int i = 0; i < n && i < 20; i++) {
    if (!WiFi.SSID(i).length()) continue;
    JsonObject o = liste.add<JsonObject>();
    o["ssid"] = WiFi.SSID(i);
    o["rssi"] = WiFi.RSSI(i);
    o["sifreli"] = WiFi.encryptionType(i) != WIFI_AUTH_OPEN;
  }
  WiFi.scanDelete();
  json_gonder(b);
}

static void wifi_kaydet() {
  if (!sunucu.hasArg("ssid") || !sunucu.arg("ssid").length()) {
    sunucu.send(400, "application/json", "{\"ok\":false}");
    return;
  }
  Preferences p;
  p.begin("fab", false);
  p.putString("ssid", sunucu.arg("ssid"));
  p.putString("sifre", sunucu.arg("sifre"));
  p.end();
  sunucu.send(200, "application/json", "{\"ok\":true}");
  delay(800);
  ESP.restart();
}

static void yonlendir() {             // captive portal: her adres panele gider
  sunucu.sendHeader("Location", String("http://") + WiFi.softAPIP().toString() + "/");
  sunucu.send(302, "text/plain", "");
}

void panel_baslat() {
  static char tampon[512];
  sunucu.on("/", HTTP_GET, ana_sayfa);
  sunucu.on("/api/durum", HTTP_GET, durum);
  sunucu.on("/api/test", HTTP_POST, test);
  sunucu.on("/api/tani", HTTP_GET, []() {
    tani_json(tampon, sizeof(tampon));
    sunucu.send(200, "application/json", tampon);
  });
  sunucu.on("/api/gunluk", HTTP_GET, tani_gunluk_gonder);
  sunucu.on("/api/wifi/tara", HTTP_GET, wifi_tara);
  sunucu.on("/api/wifi", HTTP_POST, wifi_kaydet);
  sunucu.on("/api/guncelle/durum", HTTP_GET, []() {
    ota_durum_json(tampon, sizeof(tampon));
    sunucu.send(200, "application/json", tampon);
  });
  // İndirme, yanıt DÖNDÜKTEN sonra ayrı görevde başlar (web isteği + TLS aynı anda bellek taşırmasın).
  sunucu.on("/api/guncelle/denetle", HTTP_POST, []() {
    ota_denetle_iste();
    sunucu.send(200, "application/json", "{\"ok\":true}");
  });
  sunucu.on("/api/guncelle/baslat", HTTP_POST, []() {
    bool ok = ota_indir_iste();
    sunucu.send(200, "application/json", ok ? "{\"ok\":true}" : "{\"ok\":false}");
  });
  sunucu.onNotFound([]() {
    if (wifi_kurulum_modu()) yonlendir();
    else sunucu.send(404, "text/plain", "Yok");
  });
  sunucu.begin();
}
