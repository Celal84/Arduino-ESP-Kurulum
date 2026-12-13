# Seri protokol (sabit)

115200 baud, 8N1. Satır tabanlı yalın metin; her satır `\n` ile biter (`\r` yok sayılır). JSON yok.
Komut harfleri büyük/küçük olabilir, en çok 32 karakter. Her komutun SON satırı `OK:` ya da `ERR:` ile başlar.
`#` ile başlayan satırlar serbest günlük yazısıdır, protokol dışıdır.

| Komut | Yanıt |
|---|---|
| `VER` | `OK:VER <KisaAd> <X.Y.Z> <kart>` |
| `LIST` | modül başına `MOD:<id>;<tür>;<ad>`, sonra `OK:LIST <n>` |
| `TEST <id>` | `OK:TEST <id> <sonuç>` ya da `ERR:TEST <id> <neden>` |
| `LOG` | kayıt başına `LOG:<ms>;<olay>;<değer>`, sonra `OK:LOG <n>` |
| diğer | `ERR:KOMUT` |

Sonuçlar: `GOZLE` (LED/servo çalıştı, kullanıcı gözler), `BASILDI`, `deger=<n>`, `adres=<n>`, `cm=<n>`.
Nedenler: `BASILMADI` (5 sn içinde), `CEVAP_YOK`, `YOK` (böyle modül yok).
Olaylar: `ACILIS`, `TEST_OK`, `TEST_ERR`, `WIFI_BAGLANDI`, `WIFI_KOPTU`, `OTA_BASLADI`, `OTA_OK`, `OTA_HATA`,
`GERI_DONUS`, `VOLTAJ_DUSTU`, `COKME`.

Windows uygulaması bu komutları düğmelerle çağırır; karttaki sürümü `VER` ile öğrenir.
