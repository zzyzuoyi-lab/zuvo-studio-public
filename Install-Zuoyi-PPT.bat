@echo off
rem zuoyi-ppt: first-time setup. Installs dependencies from package-lock.json (only
rem when needed), then offers to install the Codex Skill and Codex MCP config. It asks
rem before changing anything outside this folder and backs up what it changes.
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title zuoyi-ppt setup
call "%~dp0scripts\windows\check-node.cmd"
if errorlevel 1 goto fail
where npm >nul 2>nul
if errorlevel 1 (
  echo [FAIL] npm was not found. Reinstall Node.js from https://nodejs.org/
  goto fail
)
node "%~dp0src\app\cli.js" deps-ok
if errorlevel 1 (
  node "%~dp0src\app\cli.js" running
  if not errorlevel 1 (
    echo zuoyi-ppt is running. Double-click Stop-Zuoyi-PPT.bat first, then run setup again.
    goto fail
  )
  echo Installing dependencies from package-lock.json ...
  call npm ci --no-audit --no-fund
  if errorlevel 1 (
    echo [FAIL] npm ci failed. Check your network connection and run setup again.
    goto fail
  )
)
node "%~dp0src\app\cli.js" install
if errorlevel 1 goto fail
echo.
pause
exit /b 0
:fail
echo.
pause
exit /b 1
