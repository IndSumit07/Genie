!include "nsDialogs.nsh"
!include "LogicLib.nsh"
!ifndef BUILD_UNINSTALLER
Var GenieContextBox
Var GenieStartupBox
Var GenieDesktopBox
Var GenieContext
Var GenieStartup
Var GenieDesktop

!macro customPageAfterChangeDir
  Page custom GenieOptions GenieOptionsLeave
!macroend

Function GenieOptions
  nsDialogs::Create 1018
  Pop $0
  ${If} $0 == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 25u "A little magic, right where you need it."
  Pop $0
  ${NSD_CreateCheckbox} 0 35u 100% 12u "Add Convert with Genie to the right-click menu"
  Pop $GenieContextBox
  ${NSD_Check} $GenieContextBox
  ${NSD_CreateCheckbox} 0 60u 100% 12u "Start Genie with Windows"
  Pop $GenieStartupBox
  ${NSD_CreateCheckbox} 0 85u 100% 12u "Create a desktop shortcut"
  Pop $GenieDesktopBox
  ${NSD_Check} $GenieDesktopBox
  ${NSD_CreateLabel} 0 115u 100% 30u "All conversions run locally. Optional AI and Office engines can be connected later in Settings."
  Pop $0
  nsDialogs::Show
FunctionEnd

Function GenieOptionsLeave
  ${NSD_GetState} $GenieContextBox $GenieContext
  ${NSD_GetState} $GenieStartupBox $GenieStartup
  ${NSD_GetState} $GenieDesktopBox $GenieDesktop
FunctionEnd

!macro customInstall
  ${IfNot} ${Silent}
    ${If} $GenieDesktop != ${BST_CHECKED}
      Delete "$DESKTOP\Genie.lnk"
    ${EndIf}
  ${EndIf}
  ${If} $GenieContext == ${BST_CHECKED}
    WriteRegStr HKCU "Software\Classes\*\shell\Genie" "" "Convert with Genie"
    WriteRegStr HKCU "Software\Classes\*\shell\Genie" "Icon" "$INSTDIR\Genie.exe"
    WriteRegStr HKCU "Software\Classes\*\shell\Genie\command" "" '$\"$INSTDIR\Genie.exe$\" --convert $\"%1$\"'
  ${EndIf}
  ${If} $GenieStartup == ${BST_CHECKED}
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Genie" '$\"$INSTDIR\Genie.exe$\" --background'
  ${EndIf}
  CreateShortCut "$SENDTO\Genie.lnk" "$INSTDIR\Genie.exe" "--convert"
!macroend

!else
Var GenieCleanBox
Var GenieClean
!macro customUnWelcomePage
  UninstPage custom un.GenieDataOptions un.GenieDataOptionsLeave
!macroend

Function un.GenieDataOptions
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateLabel} 0 0 100% 35u "Uninstall Genie. Your original and converted files will never be removed."
  Pop $0
  ${NSD_CreateCheckbox} 0 45u 100% 12u "Also remove my settings, conversion history, and logs"
  Pop $GenieCleanBox
  nsDialogs::Show
FunctionEnd

Function un.GenieDataOptionsLeave
  ${NSD_GetState} $GenieCleanBox $GenieClean
FunctionEnd

!macro customUnInstall
  DeleteRegKey HKCU "Software\Classes\*\shell\Genie"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Genie"
  Delete "$SENDTO\Genie.lnk"
  RMDir /r "$TEMP\genie-previews"
  ${If} $GenieClean == ${BST_CHECKED}
    RMDir /r "$APPDATA\Genie"
  ${EndIf}
!macroend
!endif
