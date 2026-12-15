@echo off
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 18 or newer is required.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:3210 in your browser.
if not defined KAIROZ_WORKSPACE set "KAIROZ_WORKSPACE=%~dp0.."
node "%~dp0server.cjs"
if errorlevel 1 pause
