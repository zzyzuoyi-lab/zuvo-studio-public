@echo off
rem zuoyi-ppt: daily start. Reuses a running server, otherwise starts one in the
rem background, waits for its health check, then opens the Studio in your browser.
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title zuoyi-ppt
call "%~dp0scripts\windows\check-node.cmd"
if errorlevel 1 goto fail
node "%~dp0src\app\cli.js" start
if errorlevel 1 goto fail
echo.
echo You can close this window. zuoyi-ppt keeps running in the background.
echo To stop it, double-click Stop-Zuoyi-PPT.bat
timeout /t 10 >nul
exit /b 0
:fail
echo.
echo zuoyi-ppt did not start. Read the message above.
echo First time on this computer? Double-click Install-Zuoyi-PPT.bat first.
pause
exit /b 1
