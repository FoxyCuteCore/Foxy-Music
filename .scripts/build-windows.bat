@echo off
setlocal

rem Builds the Windows installers (MSI + Microsoft Store) by running build-windows.ps1.
rem Extra arguments are passed through, for example:
rem   build-windows.bat -SkipDependencyInstall
rem   build-windows.bat -StopDevServers

rem Windows PowerShell cannot load its own modules when it inherits the module path of
rem PowerShell 7, which happens when this file is started from a pwsh terminal.
set "PSModulePath="

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0build-windows.ps1" %*
set "BUILD_EXIT=%ERRORLEVEL%"

echo.
if "%BUILD_EXIT%"=="0" (
    echo Windows build finished successfully.
) else (
    echo Windows build FAILED with exit code %BUILD_EXIT%.
)

rem Keep the window open when Windows started this file through "cmd /c": a double-click, but
rem also a PowerShell prompt. Set CI to skip the pause.
echo %cmdcmdline% | find /i "%~nx0" >nul
if not errorlevel 1 if not defined CI pause

endlocal & exit /b %BUILD_EXIT%
