// Kablosuz güncelleme (OTA).
//  • Kaynak: release'teki manifest.json (FAB_MANIFEST_URL). Açılışta denetlenir ve bildirilir;
//    kurulum yalnızca paneldeki "Güncelle" düğmesiyle başlar.
//  • HTTPS: çekirdeğin yerleşik kök sertifika paketi (esp_crt_bundle); tek sertifika gömülmez. Yönlendirme takibi açık.
//  • İndirirken akan veri üzerinden SHA256 hesaplanır; manifestle tutmazsa güncelleme iptal, eski sürüm çalışır.
//  • İndirme, panel isteğine yanıt döndükten SONRA ayrı görevde başlar; panel ilerlemeyi ayrı sorguyla izler.
//  • Geri dönüş: bootloader rollback (CONFIG_APP_ROLLBACK_ENABLE, Arduino-ESP32'de açık). Yeni sürüm açılışta
//    donanım testi + 30 sn kararlı çalışmadan sonra kendini geçerli işaretler. Destek yoksa NVS sayaçlı yedek yol.
//  • Çöken sürüm NVS'te blocked_version olarak işaretlenir; daha yeni sürüm çıkınca engel kalkar.
#include "ag.h"
#include <ArduinoJson.h>
#include <HTTPClient.h>
#include <Update.h>
#include <WiFiClientSecure.h>
#include <esp_ota_ops.h>
#include <mbedtls/sha256.h>
#include "../src/uretilen/metinler.h"

extern const uint8_t kok_paket_bas[] asm("_binary_x509_crt_bundle_start");
extern const uint8_t kok_paket_son[] asm("_binary_x509_crt_bundle_end");

enum Durum : uint8_t { BOS, DENETLENIYOR, GUNCEL, VAR, INDIRILIYOR, BITTI, HATA };
static const char* const DURUM_ADI[] = {"bos", "denetleniyor", "guncel", "var", "indiriliyor", "bitti", "hata"};
enum Istek : uint8_t { ISTEK_YOK, ISTEK_DENETLE, ISTEK_INDIR };

static volatile Durum durum = BOS;
static volatile Istek istek = ISTEK_YOK;
static volatile uint8_t yuzde = 0;
static volatile bool gorev_calisiyor = false;
static bool dogrulama_bekliyor = false, gecerli_isaretlendi = false, acilis_denetimi_yapildi = false;
static char yeni_surum[16], engelli_surum[16], adres[220], ozet[65], mesaj[64], notlar[3][72];

static long surum_sayi(const char* s) {
  int a = 0, b = 0, c = 0;
  sscanf(s, "%d.%d.%d", &a, &b, &c);
  return a * 1000000L + b * 1000L + c;
}

static void tls_hazirla(WiFiClientSecure& istemci) {
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  istemci.setCACertBundle(kok_paket_bas, kok_paket_son - kok_paket_bas);
#else
  istemci.setCACertBundle(kok_paket_bas);
#endif
}

static void hata(const char* neden) {
  strlcpy(mesaj, neden, sizeof(mesaj));
  durum = HATA;
  gunluk_yaz(OLAY_OTA_HATA);
}

static void denetle() {
  durum = DENETLENIYOR;
  WiFiClientSecure istemci;
  tls_hazirla(istemci);
  HTTPClient http;
  http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
  http.setTimeout(10000);
  if (!http.begin(istemci, FAB_MANIFEST_URL)) return hata("Sunucuya bağlanılamadı");
  int kod = http.GET();
  if (kod != HTTP_CODE_OK) {
    http.end();
    return hata(kod == 404 ? "Henüz yayınlanmış sürüm yok" : "İnternet yok ya da sunucu yanıt vermedi");
  }
  JsonDocument b;
  DeserializationError e = deserializeJson(b, http.getString());
  http.end();
  const char* surum = b["yazilim_surumu"] | "";
  const char* url = b["dosyalar"]["yazilim"]["url"] | "";
  const char* sha = b["dosyalar"]["yazilim"]["sha256"] | "";
  if (e || !*surum || !*url || strlen(sha) != 64 || strcmp(b["kart"] | "", FAB_KART)) return hata("Sürüm bilgisi okunamadı");
  strlcpy(yeni_surum, surum, sizeof(yeni_surum));
  strlcpy(adres, url, sizeof(adres));
  strlcpy(ozet, sha, sizeof(ozet));
  for (uint8_t i = 0; i < 3; i++) strlcpy(notlar[i], b["notlar"][i] | "", sizeof(notlar[i]));
  if (*engelli_surum && surum_sayi(yeni_surum) > surum_sayi(engelli_surum)) {   // daha yeni sürüm: engel kalkar
    Preferences p;
    p.begin("fab", false);
    p.remove("blocked");
    p.end();
    engelli_surum[0] = 0;
  }
  durum = surum_sayi(yeni_surum) > surum_sayi(FAB_SURUM) ? VAR : GUNCEL;
}

static void indir() {
  durum = INDIRILIYOR;
  yuzde = 0;
  gunluk_yaz(OLAY_OTA_BASLADI);
  WiFiClientSecure istemci;
  tls_hazirla(istemci);
  HTTPClient http;
  http.setFollowRedirects(HTTPC_STRICT_FOLLOW_REDIRECTS);
  http.setTimeout(15000);
  if (!http.begin(istemci, adres) || http.GET() != HTTP_CODE_OK) {
    http.end();
    return hata("Dosya indirilemedi");
  }
  int toplam = http.getSize();
  if (!Update.begin(toplam > 0 ? (size_t)toplam : UPDATE_SIZE_UNKNOWN)) {
    http.end();
    return hata("Güncelleme için yer yok");
  }
  mbedtls_sha256_context sha;
  mbedtls_sha256_init(&sha);
  mbedtls_sha256_starts(&sha, 0);
  WiFiClient* akis = http.getStreamPtr();
  uint8_t* tampon = (uint8_t*)malloc(4096);
  size_t alinan = 0;
  uint32_t son_veri = millis();
  bool tamam = tampon != nullptr;
  while (tamam && (toplam <= 0 || alinan < (size_t)toplam)) {
    size_t hazir = akis->available();
    if (hazir) {
      int n = akis->readBytes(tampon, hazir > 4096 ? 4096 : hazir);
      mbedtls_sha256_update(&sha, tampon, n);                 // akan veri üzerinden özet
      if (Update.write(tampon, n) != (size_t)n) tamam = false;
      alinan += n;
      son_veri = millis();
      if (toplam > 0) yuzde = (uint8_t)(alinan * 100ULL / toplam);
    } else if (!http.connected() && toplam <= 0) {
      break;
    } else if (millis() - son_veri > 15000) {
      tamam = false;
    } else {
      delay(5);
    }
  }
  free(tampon);
  http.end();
  uint8_t ham[32];
  mbedtls_sha256_finish(&sha, ham);
  mbedtls_sha256_free(&sha);
  char hesaplanan[65];
  for (uint8_t i = 0; i < 32; i++) sprintf(hesaplanan + i * 2, "%02x", ham[i]);
  if (!tamam || strcasecmp(hesaplanan, ozet)) {               // tutmuyorsa iptal: eski sürüm çalışmaya devam eder
    Update.abort();
    return hata(tamam ? "Dosya doğrulanamadı (SHA256)" : "İndirme yarıda kaldı");
  }
  if (!Update.end(true)) return hata("Güncelleme yazılamadı");
  Preferences p;
  p.begin("fab", false);
  p.putString("ota_hedef", yeni_surum);
  p.putUChar("ota_deneme", 0);
  p.end();
  yuzde = 100;
  durum = BITTI;
  delay(1500);
  ESP.restart();
}

static void gorev(void*) {
  Istek i = istek;
  istek = ISTEK_YOK;
  if (i == ISTEK_DENETLE) denetle();
  else if (i == ISTEK_INDIR) indir();
  gorev_calisiyor = false;
  vTaskDelete(nullptr);
}

void ota_denetle_iste() {
  if (!gorev_calisiyor && durum != INDIRILIYOR) {
    durum = DENETLENIYOR;
    istek = ISTEK_DENETLE;
  }
}

bool ota_indir_iste() {
  if (gorev_calisiyor || durum != VAR || !strcmp(yeni_surum, engelli_surum)) return false;
  durum = INDIRILIYOR;
  istek = ISTEK_INDIR;
  return true;
}

size_t ota_durum_json(char* hedef, size_t boyut) {
  JsonDocument b;
  b["durum"] = DURUM_ADI[durum];
  b["yeni_surum"] = yeni_surum;
  b["yuzde"] = yuzde;
  b["mesaj"] = mesaj;
  b["engelli"] = *engelli_surum && !strcmp(yeni_surum, engelli_surum);
  JsonArray n = b["notlar"].to<JsonArray>();
  for (uint8_t i = 0; i < 3; i++)
    if (*notlar[i]) n.add(notlar[i]);
  return serializeJson(b, hedef, boyut);
}

// Çekirdek, açılışta bu işlev true dönerse "geçerli" işaretini bize bırakır (bootloader rollback).
extern "C" bool verifyRollbackLater() { return true; }

void ota_baslat() {
  Preferences p;
  p.begin("fab", false);
  String hedef = p.getString("ota_hedef", "");
  strlcpy(engelli_surum, p.getString("blocked", "").c_str(), sizeof(engelli_surum));
  if (hedef.length()) {
    if (hedef != FAB_SURUM) {           // hedef sürüm açılamadı, eski sürüme dönüldü → o sürümü engelle
      p.putString("blocked", hedef);
      p.remove("ota_hedef");
      strlcpy(engelli_surum, hedef.c_str(), sizeof(engelli_surum));
      gunluk_yaz(OLAY_GERI_DONUS);
    } else {
      dogrulama_bekliyor = true;
#ifndef CONFIG_APP_ROLLBACK_ENABLE      // yedek yol: başarısız açılış sayacı
      uint8_t deneme = p.getUChar("ota_deneme", 0) + 1;
      p.putUChar("ota_deneme", deneme);
      if (deneme >= 3) {
        p.end();
        esp_ota_set_boot_partition(esp_ota_get_next_update_partition(nullptr));
        ESP.restart();
      }
#endif
    }
  }
  p.end();
}

void ota_dongu() {
  // Donanım testi (setup) + 30 sn kararlı çalışma → bu sürüm geçerli
  if (!gecerli_isaretlendi && millis() > 30000) {
    gecerli_isaretlendi = true;
    esp_ota_mark_app_valid_cancel_rollback();
    if (dogrulama_bekliyor) {
      Preferences p;
      p.begin("fab", false);
      p.remove("ota_hedef");
      p.remove("ota_deneme");
      p.end();
      gunluk_yaz(OLAY_OTA_OK);
    }
  }
  // Açılışta bir kez: yeni sürüm var mı (yalnızca bildirir, kurmaz)
  if (!acilis_denetimi_yapildi && WiFi.status() == WL_CONNECTED && millis() > 8000) {
    acilis_denetimi_yapildi = true;
    ota_denetle_iste();
  }
  if (istek != ISTEK_YOK && !gorev_calisiyor) {
    gorev_calisiyor = true;
    if (xTaskCreate(gorev, "ota", 16384, nullptr, 1, nullptr) != pdPASS) {
      gorev_calisiyor = false;
      istek = ISTEK_YOK;
      hata("Bellek yetersiz");
    }
  }
  static Durum onceki = BOS;
  if (durum != onceki) {
    onceki = durum;
    if (durum == VAR && strcmp(yeni_surum, engelli_surum)) ekran_durum(F(METIN_YENI_SURUM));
    else if (durum == INDIRILIYOR) ekran_durum(F(METIN_GUNCELLENIYOR));
  }
}
