@echo off
setlocal
set "NODE_OPTIONS="
set "NODE_PATH="
set "NODE_COMPILE_CACHE="
set "ELECTRON_RUN_AS_NODE="
cd /d "%~dp0app" || exit /b 1
set "NODE=%ProgramFiles%\nodejs\node.exe"
if not exist "%NODE%" set "NODE=%~dp0app\node.exe"
"%NODE%" "desktop\windows\launch.mjs"
