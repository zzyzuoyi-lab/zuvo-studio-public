Unicode true
RequestExecutionLevel user
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"
!include "x64.nsh"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Zuvo Studio"
Name "Zuvo Studio"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\Zuvo Studio"
BrandingText "Zuvo Studio   /   1.3.9"
VIProductVersion 1.3.9.0
VIAddVersionKey "ProductName" "Zuvo Studio"
VIAddVersionKey "FileDescription" "Zuvo Studio Setup"
VIAddVersionKey "FileVersion" "1.3.9"
VIAddVersionKey "LegalCopyright" "Zuvo Studio"
SetCompressor /SOLID lzma
SetCompressorDictSize 32
AllowSkipFiles off
!define MUI_ICON "${ASSETS}\zuvo.ico"
!define MUI_UNICON "${ASSETS}\zuvo.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION StartStudio
!define MUI_LANGDLL_ALLLANGUAGES
!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE CheckDestination
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "SimpChinese"
LangString BadPath ${LANG_ENGLISH} "Select an empty folder or an installed copy of Zuvo Studio. Keep portable copies separate."
LangString BadPath ${LANG_SIMPCHINESE} "请选择空目录或原安装目录，避免覆盖便携版。"
LangString Active ${LANG_ENGLISH} "Close the copy of Zuvo Studio running in this folder, then retry."
LangString Active ${LANG_SIMPCHINESE} "请先退出此目录下运行的 Zuvo Studio，再重试。"
LangString NoRegistration ${LANG_ENGLISH} "Windows blocked the Installed apps entry. Studio is installed. To remove it, run Uninstall.exe in the installation folder."
LangString NoRegistration ${LANG_SIMPCHINESE} "Windows 不允许写入已安装应用列表。程序已安装，可在安装目录运行 Uninstall.exe 卸载。"
LangString NoWrite ${LANG_ENGLISH} "Cannot create or write to this folder:$\r$\n$INSTDIR$\r$\n$\r$\nChoose a writable folder, for example a new folder beside Setup."
LangString NoWrite ${LANG_SIMPCHINESE} "无法创建或写入此目录：$\r$\n$INSTDIR$\r$\n$\r$\n请选择可写入的位置，例如安装包旁的新文件夹。"
LangString BlockedFile ${LANG_ENGLISH} "Cannot update this file:$\r$\n$2$\r$\n$\r$\nClose applications using it and check write permissions, or select another folder."
LangString BlockedFile ${LANG_SIMPCHINESE} "无法更新此文件：$\r$\n$2$\r$\n$\r$\n请关闭占用它的程序并检查写入权限，或选择其他目录。"
!macro StudioLink file
  ${If} ${FileExists} "$PROGRAMFILES64\nodejs\node.exe"
    CreateShortCut "${file}" "$PROGRAMFILES64\nodejs\node.exe" '"$INSTDIR\app\desktop\windows\launch.mjs"' "$INSTDIR\Zuvo Studio.exe" 0 SW_SHOWMINIMIZED
  ${Else}
    CreateShortCut "${file}" "$INSTDIR\app\node.exe" '"$INSTDIR\app\desktop\windows\launch.mjs"' "$INSTDIR\Zuvo Studio.exe" 0 SW_SHOWMINIMIZED
  ${EndIf}
!macroend
Function StartStudio
  ExecShell "open" "$INSTDIR\Start Zuvo Studio.lnk"
FunctionEnd
!macro CheckOpen
  ; Test the actual destination after directory selection. Independent
  ; portable workspaces may be running. OPEN_EXISTING never creates a file.
  ${If} ${FileExists} "$INSTDIR\Zuvo Studio.exe"
    System::Call 'kernel32::CreateFileW(w "$INSTDIR\Zuvo Studio.exe", i 0x40000000, i 0, p 0, i 3, i 0, p 0) p.r1'
    ${If} $1 == -1
      MessageBox MB_OK|MB_ICONSTOP "$(Active)" /SD IDOK
      SetErrorLevel 21
      Abort
    ${EndIf}
    System::Call 'kernel32::CloseHandle(p r1)'
  ${EndIf}
!macroend
Var ExtractOnly
Function .onInit
  SetRegView 64
  SetShellVarContext current
  ${IfNot} ${RunningX64}
    MessageBox MB_OK "Windows x64 required." /SD IDOK
    Abort
  ${EndIf}
  ; The updater extracts to a fresh staging directory. It owns the switch
  ; and registration after verification. Ordinary Setup still uses its wizard.
  StrCpy $ExtractOnly 0
  IfSilent 0 installNormally
  ${GetParameters} $R8
  ClearErrors
  ${GetOptions} $R8 "/ZUVO-STAGE=" $R9
  IfErrors installNormally
  StrCmp $R9 "1" 0 installNormally
  IfFileExists "$INSTDIR\*.*" 0 +3
  SetErrorLevel 22
  Abort
  StrCpy $ExtractOnly 1
  installNormally:
  IfSilent done
  !insertmacro MUI_LANGDLL_DISPLAY
  ; Preserve /D and an existing installation. No hard-coded drive.
  StrCmp $INSTDIR "$LOCALAPPDATA\Programs\Zuvo Studio" 0 done
  ReadRegStr $0 HKCU "${KEY}" "InstallLocation"
  ${If} $0 != ""
  ${AndIf} ${FileExists} "$0\app\desktop\windows\host.mjs"
    StrCpy $INSTDIR "$0"
  ${Else}
    ${GetRoot} "$EXEDIR" $0
    ${GetRoot} "$WINDIR" $1
    ${If} $0 != $1
      StrCpy $INSTDIR "$EXEDIR\Zuvo Studio"
    ${EndIf}
  ${EndIf}
  done:
FunctionEnd
Function un.onInit
  SetRegView 64
  ReadINIStr $0 "$INSTDIR\ZuvoInstall.ini" "Setup" "Language"
  ${If} $0 != ""
    StrCpy $LANGUAGE $0
  ${EndIf}
  !insertmacro CheckOpen
FunctionEnd
Function CheckExistingFile
  ; OPEN_EXISTING checks write access without truncating existing files.
  IfFileExists "$2" 0 done
  System::Call 'kernel32::CreateFileW(w r2, i 0x40000000, i 1, p 0, i 3, i 0, p 0) p.r3'
  ${If} $3 == -1
    MessageBox MB_OK|MB_ICONSTOP "$(BlockedFile)" /SD IDOK
    SetErrorLevel 25
    Abort
  ${EndIf}
  System::Call 'kernel32::CloseHandle(p r3)'
  done:
FunctionEnd

Function CheckDestination
  ${If} ${FileExists} "$INSTDIR\runtime\portable.host"
  ${OrIf} ${FileExists} "$INSTDIR\desktop\windows\portable.mjs"
    Goto unrelated
  ${EndIf}
  !insertmacro CheckOpen
  ${IfNot} ${FileExists} "$INSTDIR\app\desktop\windows\host.mjs"
  ${AndIfNot} ${FileExists} "$INSTDIR\Workspace\.zppt\server.json"
    FindFirst $0 $1 "$INSTDIR\*"
    ${DoWhile} $1 != ""
      ${If} $1 != "."
      ${AndIf} $1 != ".."
        FindClose $0
        Goto unrelated
      ${EndIf}
      FindNext $0 $1
    ${Loop}
    FindClose $0
  ${EndIf}
  ClearErrors
  CreateDirectory "$INSTDIR"
  IfErrors no_write
  ; Check creation, writing and removal in the exact target directory.
  System::Call 'kernel32::GetTempFileNameW(w "$INSTDIR", w "zuv", i 0, w .r3) i.r4'
  StrCmp $4 0 no_write
  ClearErrors
  FileOpen $4 "$3" w
  IfErrors cleanup_probe
  FileWrite $4 "Zuvo Studio"
  FileClose $4
  IfErrors cleanup_probe
  Delete "$3"
  IfErrors no_write
  ${If} ${FileExists} "$INSTDIR\app\desktop\windows\host.mjs"
  ${OrIf} ${FileExists} "$INSTDIR\Workspace\.zppt\server.json"
    !include "${ASSETS}\check-files.nsh"
  ${EndIf}
  ClearErrors
  Return
  cleanup_probe:
  Delete "$3"
  no_write:
  MessageBox MB_OK|MB_ICONSTOP "$(NoWrite)" /SD IDOK
  SetErrorLevel 23
  Abort
  unrelated:
  MessageBox MB_OK|MB_ICONSTOP "$(BadPath)" /SD IDOK
  SetErrorLevel 22
  Abort
FunctionEnd
Section
  ; Silent installations bypass the directory page.
  Call CheckDestination
  ClearErrors
  SetOutPath "$INSTDIR"
  IfErrors install_failed
  SetOverwrite on
  File /r "${PAYLOAD}\*"
  IfErrors install_failed
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  IfErrors install_failed
  StrCmp $ExtractOnly 1 skipLinks
  !insertmacro StudioLink "$INSTDIR\Start Zuvo Studio.lnk"
  WriteINIStr "$INSTDIR\ZuvoInstall.ini" "Setup" "Language" "$LANGUAGE"
  IfErrors install_failed
  ClearErrors
  ExecWait '"$INSTDIR\Zuvo Studio.exe" --register $LANGUAGE' $R7
  IfErrors registration_failed
  StrCmp $R7 "0" registry_ok
  registration_failed:
  WriteINIStr "$INSTDIR\ZuvoInstall.ini" "Setup" "Registered" "0"
  MessageBox MB_ICONEXCLAMATION|MB_OK "$(NoRegistration)" /SD IDOK
  Goto links
  registry_ok:
  WriteINIStr "$INSTDIR\ZuvoInstall.ini" "Setup" "Registered" "1"
  links:
  IfSilent skipLinks
  ${IfNot} ${FileExists} "$SMPROGRAMS\Zuvo Studio.lnk"
    !insertmacro StudioLink "$SMPROGRAMS\Zuvo Studio.lnk"
    WriteINIStr "$INSTDIR\ZuvoInstall.ini" "Setup" "Menu" "1"
  ${EndIf}
  ${IfNot} ${FileExists} "$DESKTOP\Zuvo Studio.lnk"
    !insertmacro StudioLink "$DESKTOP\Zuvo Studio.lnk"
    WriteINIStr "$INSTDIR\ZuvoInstall.ini" "Setup" "Desktop" "1"
  ${EndIf}
  Goto skipLinks
  install_failed:
  MessageBox MB_OK|MB_ICONSTOP "$(NoWrite)" /SD IDOK
  SetErrorLevel 24
  Abort
  skipLinks:
  SetErrorLevel 0
SectionEnd
Section "Uninstall"
  ReadINIStr $0 "$INSTDIR\ZuvoInstall.ini" "Setup" "Menu"
  ${If} $0 == 1
    Delete "$SMPROGRAMS\Zuvo Studio.lnk"
  ${EndIf}
  ReadINIStr $0 "$INSTDIR\ZuvoInstall.ini" "Setup" "Desktop"
  ${If} $0 == 1
    Delete "$DESKTOP\Zuvo Studio.lnk"
  ${EndIf}
  Delete "$INSTDIR\ZuvoInstall.ini"
  Delete "$INSTDIR\Start Zuvo Studio.lnk"
  ExecWait '"$INSTDIR\Zuvo Studio.exe" --unregister' $R7
  !include "${ASSETS}\uninstall-files.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
