@echo off
rem zuoyi-ppt: stop the server this folder started. Never stops other programs.
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title zuoyi-ppt
call "%~dp0scripts\windows\check-node.cmd"
if errorlevel 1 goto fail
node "%~dp0src\app\cli.js" stop
if errorlevel 1 goto fail
timeout /t 5 >nul
exit /b 0
:fail
echo.
pause
exit /b 1
