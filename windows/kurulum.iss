; Kurulum dosyası (Ad_vX.Y.Z_setup.exe) — Inno Setup. Değerler paketle_windows.py'den /D ile gelir:
;   UygAd (görünen ad), KisaAd, Surum, AppKimlik (projeye özgü sabit GUID), ExeYolu, CiktiKlasoru
; Yönetici izni istemez: kullanıcı klasörüne kurar; böylece uygulama kendini aynı klasörde güncelleyebilir.
#define ExeAdi KisaAd + "_v" + Surum + ".exe"

[Setup]
AppId={{{#AppKimlik}}
AppName={#UygAd}
AppVersion={#Surum}
AppPublisher={#UygAd}
DefaultDirName={localappdata}\Programs\{#KisaAd}
DefaultGroupName={#UygAd}
DisableProgramGroupPage=yes
DisableDirPage=yes
PrivilegesRequired=lowest
OutputDir={#CiktiKlasoru}
OutputBaseFilename={#KisaAd}_v{#Surum}_setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayName={#UygAd}
CloseApplications=yes

[Languages]
Name: "tr"; MessagesFile: "compiler:Languages\Turkish.isl"

[Tasks]
Name: "masaustu"; Description: "Masaüstüne kısayol koy"; Flags: checkedonce

[InstallDelete]
; Önceki sürümün exe'si (adı sürümlü olduğu için üzerine yazılmaz)
Type: files; Name: "{app}\{#KisaAd}_v*.exe"

[Files]
Source: "{#ExeYolu}"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\{#UygAd}"; Filename: "{app}\{#ExeAdi}"
Name: "{autodesktop}\{#UygAd}"; Filename: "{app}\{#ExeAdi}"; Tasks: masaustu

[Run]
Filename: "{app}\{#ExeAdi}"; Description: "{#UygAd} uygulamasını aç"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Uygulama kendini güncellediyse klasörde kurulumun bilmediği yeni exe kalır
Type: filesandordirs; Name: "{app}"
