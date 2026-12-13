"""Derleme sonrası (yalnızca esptool kartları): esptool merge_bin ile tek parça factory.bin.
Parçalar PlatformIO'nun FLASH_EXTRA_IMAGES listesinden alınır; bootloader, profildeki
bootloader_offset adresine konur (ESP32/S2: 0x1000, S3/C3/C6: 0x0). Ortaya çıkan dosya
karta HER ZAMAN factory_flash_offset (0x0) adresine yazılır."""
import shutil
from os.path import basename, join

Import("env")  # noqa: F821


def birlestir(source, target, env):
    yapi = env.subst("$BUILD_DIR")
    parcalar = [env.subst(str(x)) for x in env.Flatten(env.get("FLASH_EXTRA_IMAGES", []))]
    beklenen = int(env.GetProjectOption("custom_bootloader_offset"), 0)
    if int(parcalar[0], 0) != beklenen:
        raise SystemExit(f"HATA: bootloader adresi profilde 0x{beklenen:x}, derleme 0x{int(parcalar[0], 0):x} diyor.")
    parcalar[0] = hex(beklenen)
    for i in range(1, len(parcalar), 2):
        if basename(parcalar[i]) == "boot_app0.bin":
            shutil.copyfile(parcalar[i], join(yapi, "boot_app0.bin"))
    komut = ['"$PYTHONEXE"', '"$OBJCOPY"', "--chip", env.BoardConfig().get("build.mcu"), "merge_bin",
             "-o", '"%s"' % join(yapi, "factory.bin"), "--flash_mode", "keep", "--flash_freq", "keep", "--flash_size", "keep"]
    komut += [p if i % 2 == 0 else '"%s"' % p for i, p in enumerate(parcalar)]
    komut += [env.subst("$ESP32_APP_OFFSET"), '"%s"' % join(yapi, env.subst("${PROGNAME}.bin"))]
    if env.Execute(" ".join(komut)):
        raise SystemExit("HATA: factory.bin birleştirilemedi.")


env.AddPostAction("$BUILD_DIR/${PROGNAME}.bin", birlestir)  # noqa: F821
