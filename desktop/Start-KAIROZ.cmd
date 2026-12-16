@echo off
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 18 or newer is required.
  pause
  exit /b 1
)
echo Open http://127.0.0.1:3210 in your browser.
if not defined KAIROZ_WORKSPACE set "KAIROZ_WORKSPACE=%~dp0.."
if not defined KAIROZ_LLAMA_SERVER if exist "%~dp0..\..\KAIROZ-Runtime\llama-vulkan\llama-server.exe" (
  set "KAIROZ_LLAMA_SERVER=%~dp0..\..\KAIROZ-Runtime\llama-vulkan\llama-server.exe"
  if not defined KAIROZ_LLAMA_DEVICE set "KAIROZ_LLAMA_DEVICE=Vulkan0"
)
if not defined KAIROZ_LLAMA_SERVER set "KAIROZ_LLAMA_SERVER=%~dp0..\..\KAIROZ-Runtime\llama-b13361\llama-server.exe"
if not defined KAIROZ_GGUF if exist "%~dp0..\..\KAIROZ-Runtime\Qwen3.5-4B.gguf" set "KAIROZ_GGUF=%~dp0..\..\KAIROZ-Runtime\Qwen3.5-4B.gguf"
if not defined KAIROZ_GGUF set "KAIROZ_GGUF=%~dp0..\..\KAIROZ-Runtime\qwen.gguf"
node "%~dp0server.cjs"
if errorlevel 1 pause
