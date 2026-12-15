@echo off
setlocal

rem Reuse the Android builder in signed Play Store app-bundle mode.
rem Extra arguments are forwarded, for example: -SkipDependencyInstall -Target aarch64
rem Clear PowerShell 7's inherited module path before starting Windows PowerShell.
set "PSModulePath="

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-android.ps1" -AppBundle %*
set "BUILD_EXIT=%ERRORLEVEL%"

echo.
if "%BUILD_EXIT%"=="0" (
    echo Android AAB build finished successfully.
) else (
    echo Android AAB build FAILED with exit code %BUILD_EXIT%.
)

rem Keep a double-clicked window open. Set CI to skip the pause.
echo %cmdcmdline% | find /i "%~nx0" >nul
if not errorlevel 1 if not defined CI pause

endlocal & exit /b %BUILD_EXIT%
