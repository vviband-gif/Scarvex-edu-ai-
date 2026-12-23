; SCARVEX EDU AI — Custom NSIS running-app check
; Fixes false-positive "SCARVEX EDU AI cannot be closed" retry loops on Wine / Winlator
; while keeping safe close/kill detection on native Windows 10/11 via nsProcess.
; Uses zero named labels so it compiles cleanly in both installer and uninstaller.
!macro customCheckAppRunning
  System::Call 'kernel32::GetModuleHandle(t "ntdll.dll") p .r0'
  System::Call 'kernel32::GetProcAddress(p r0, m "wine_get_version") p .r1'
  ${If} $1 == 0
    ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
    ${If} $R0 == 0
      MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(appRunning)" /SD IDOK IDOK +2
      Quit
      DetailPrint "$(appClosing)"
      ${nsProcess::CloseProcess} "${APP_EXECUTABLE_FILENAME}" $R0
      Sleep 500
      StrCpy $R1 0
      ${Do}
        IntOp $R1 $R1 + 1
        ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
        ${If} $R0 != 0
          ${ExitDo}
        ${EndIf}
        ${nsProcess::KillProcess} "${APP_EXECUTABLE_FILENAME}" $R0
        Sleep 800
        ${nsProcess::FindProcess} "${APP_EXECUTABLE_FILENAME}" $R0
        ${If} $R0 != 0
          ${ExitDo}
        ${EndIf}
        ${If} $R1 > 2
          MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY +2
          Quit
        ${EndIf}
      ${Loop}
    ${EndIf}
    ${nsProcess::Unload}
  ${EndIf}
!macroend
