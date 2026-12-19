@echo off
rem Used by the zuoyi-ppt .bat entry points: Node.js 20 or newer must be on PATH.
where node >nul 2>nul
if errorlevel 1 (
  echo [FAIL] Node.js was not found.
  echo        Install Node.js 20 or newer from https://nodejs.org/ ^(LTS^), then run this again.
  exit /b 1
)
node -e "process.exit(Number(process.versions.node.split('.')[0])>=20?0:1)"
if errorlevel 1 (
  for /f "delims=" %%v in ('node -v') do echo [FAIL] Node.js %%v is too old. zuoyi-ppt needs Node.js 20 or newer: https://nodejs.org/
  exit /b 1
)
exit /b 0
