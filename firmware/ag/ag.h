// Ağ parçaları (yalnızca Wi-Fi + OTA yeteneği olan kartlarda derlenir).
#pragma once
#include "../src/fab.h"
#include <WiFi.h>
#include <WebServer.h>
#include <Preferences.h>

extern WebServer sunucu;

// wifi_kurulum.cpp — kayıtlı ağa bağlanır; yoksa kurulum ağı + captive portal açar
void wifi_baslat();
void wifi_dongu();
bool wifi_kurulum_modu();

// panel.cpp — gömülü web paneli ve API
void panel_baslat();

// ota.cpp — manifest denetimi, SHA256 doğrulamalı indirme (ayrı görev), geri dönüş, blocked_version
void ota_baslat();
void ota_dongu();
void ota_denetle_iste();
bool ota_indir_iste();
size_t ota_durum_json(char* hedef, size_t boyut);

// tani.cpp — çökme nedeni, en düşük bellek, voltaj düşmesi sayacı, kalıcı olay günlüğü (LittleFS)
void tani_baslat();
size_t tani_json(char* hedef, size_t boyut);
void tani_gunluk_gonder();
