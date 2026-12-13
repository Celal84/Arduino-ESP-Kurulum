// Ekran katmanı. OLED: U8g2 (AVR'de sayfa sayfa, ESP'de tam tampon). TFT: Adafruit GFX + U8g2 fontları;
// PSRAM varsa tüm ekran bellekte çizilip tek seferde basılır, yoksa 40 piksellik şeritlerle.
// Yazılar F() ile flash'ta tutulur; font Türkçe karakterleri içerir (*_te).
#include "fab.h"
#include "uretilen/metinler.h"

#if FAB_EKRAN == 0
void ekran_baslat() {}
void ekran_ciz(EkranCizici) {}
void ekran_yazi(uint8_t, const __FlashStringHelper*) {}
void ekran_yazi_ram(uint8_t, const char*) {}
void ekran_kutu(int16_t, int16_t, int16_t, int16_t) {}
void ekran_durum(const __FlashStringHelper*, const char*) {}

#else
static const __FlashStringHelper* d_satir2;
static const char* d_satir3;

#if FAB_EKRAN == 1   // ───────────── OLED (I2C)
#include <U8g2lib.h>
#if FAB_AVR
#define TAMPON 1     // sayfa sayfa çizim (128 bayt RAM)
#else
#define TAMPON F     // tam tampon
#endif
#define U8_SINIF_(surucu, boyut, t) U8G2_##surucu##_##boyut##_##t##_HW_I2C
#define U8_SINIF(surucu, boyut, t) U8_SINIF_(surucu, boyut, t)
#if EKRAN_H <= 32
#define U8_TIP U8_SINIF(SSD1306, 128X32_UNIVISION, TAMPON)
#elif defined(EKRAN_SURUCU_SH1106)
#define U8_TIP U8_SINIF(SH1106, 128X64_NONAME, TAMPON)
#else
#define U8_TIP U8_SINIF(SSD1306, 128X64_NONAME, TAMPON)
#endif
#ifdef FAB_I2C_SDA
static U8_TIP oled(U8G2_R0, U8X8_PIN_NONE, FAB_I2C_SCL, FAB_I2C_SDA);
#else
static U8_TIP oled(U8G2_R0, U8X8_PIN_NONE);
#endif

void ekran_baslat() {
  oled.begin();
  oled.enableUTF8Print();
  oled.setFont(EKRAN_FONT);
  ekran_durum(F(METIN_SURUM));
}
void ekran_ciz(EkranCizici f) {
  oled.firstPage();
  do { f(); } while (oled.nextPage());
}
static void imlec(uint8_t satir) { oled.setCursor(0, (satir + 1) * EKRAN_SATIR_H - 2); }
void ekran_yazi(uint8_t satir, const __FlashStringHelper* yazi) {
  imlec(satir);
  oled.print(yazi);
}
void ekran_yazi_ram(uint8_t satir, const char* yazi) {
  imlec(satir);
  oled.print(yazi);
}
void ekran_kutu(int16_t x, int16_t y, int16_t w, int16_t h) { oled.drawBox(x, y, w, h); }

#else                // ───────────── TFT (SPI, yalnızca ESP)
#include <SPI.h>
#include <Adafruit_GFX.h>
#include <U8g2_for_Adafruit_GFX.h>
#ifdef EKRAN_SURUCU_ILI9341
#include <Adafruit_ILI9341.h>
static Adafruit_ILI9341 tft(EKRAN_CS, EKRAN_DC, EKRAN_RST);
#else
#include <Adafruit_ST7789.h>
static Adafruit_ST7789 tft(EKRAN_CS, EKRAN_DC, EKRAN_RST);
#endif
#define SERIT_H (FAB_PSRAM ? EKRAN_H : 40)
static GFXcanvas16* tuval;
static U8G2_FOR_ADAFRUIT_GFX yazici;
static int16_t kayma = 0;

void ekran_baslat() {
#ifdef FAB_SPI_SCK
  SPI.begin(FAB_SPI_SCK, FAB_SPI_MISO, FAB_SPI_MOSI, EKRAN_CS);
#endif
#ifdef EKRAN_SURUCU_ILI9341
  tft.begin(EKRAN_SPI_HZ);
#else
  tft.init(EKRAN_DONUS % 2 ? EKRAN_H : EKRAN_W, EKRAN_DONUS % 2 ? EKRAN_W : EKRAN_H);
  tft.setSPISpeed(EKRAN_SPI_HZ);       // uzun jumper kabloda donanim.yaml'da spi_hz düşürülür
#endif
  tft.setRotation(EKRAN_DONUS);
  if (EKRAN_BL >= 0) {                 // arka ışık pine bağlı değilse parlaklık ayarlanamaz
    pinMode(EKRAN_BL, OUTPUT);
    digitalWrite(EKRAN_BL, HIGH);
  }
  tuval = new GFXcanvas16(EKRAN_W, SERIT_H);
  yazici.begin(*tuval);
  yazici.setFont(EKRAN_FONT);
  yazici.setFontMode(1);
  yazici.setForegroundColor(0xFFFF);
  ekran_durum(F(METIN_SURUM));
}
void ekran_ciz(EkranCizici f) {
  if (!tuval || !tuval->getBuffer()) return;
  for (kayma = 0; kayma < EKRAN_H; kayma += SERIT_H) {
    tuval->fillScreen(0);
    f();
    tft.drawRGBBitmap(0, kayma, tuval->getBuffer(), EKRAN_W, SERIT_H);
  }
  kayma = 0;
}
static void imlec(uint8_t satir) { yazici.setCursor(4, (satir + 1) * (EKRAN_SATIR_H + 4) - kayma); }
void ekran_yazi(uint8_t satir, const __FlashStringHelper* yazi) {
  imlec(satir);
  yazici.print(yazi);
}
void ekran_yazi_ram(uint8_t satir, const char* yazi) {
  imlec(satir);
  yazici.print(yazi);
}
void ekran_kutu(int16_t x, int16_t y, int16_t w, int16_t h) { tuval->fillRect(x, y - kayma, w, h, 0xFFFF); }
#endif

static void durum_ciz() {
  ekran_yazi(0, F(METIN_ACILIS));
  if (d_satir2) ekran_yazi(1, d_satir2);
  if (d_satir3) ekran_yazi_ram(2, d_satir3);
}
void ekran_durum(const __FlashStringHelper* satir2, const char* satir3) {
  d_satir2 = satir2;
  d_satir3 = satir3;
  ekran_ciz(durum_ciz);
}
#endif
