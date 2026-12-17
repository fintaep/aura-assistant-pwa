# KAIROZ AI

Current direction: **agent/backend development only; UI design is handled by the user**. Run `backend/Start-Agent.cmd` for the standalone local API. See [Agent API integration](KAIROZ/AGENT-API.md). The interface below remains available for compatibility.

KAIROZ is a local first AI assistant with a mobile friendly web app and an optional Windows desktop backend. The desktop backend connects the interface to local Ollama, workspace tools and optional creative applications.

## Run on Windows

1. Install Node.js 22.
2. Choose a local runtime. Install [Ollama](https://ollama.com/download) and a model with `ollama pull llama3.2`, or configure llama.cpp below.
3. Double click [`desktop/Start-KAIROZ.cmd`](desktop/Start-KAIROZ.cmd).
4. Open `http://127.0.0.1:3210` in a browser.

The starter uses the repository folder as its workspace when `KAIROZ_WORKSPACE` is not set. To use another folder, set `$env:KAIROZ_WORKSPACE` in PowerShell before starting KAIROZ.

### Desktop GGUF chat

On Windows x64, run [Install-LocalAI.ps1](desktop/Install-LocalAI.ps1) in PowerShell to download a pinned llama.cpp build and the Qwen3.5 4B Q4_K_M model (about 2.8 GB combined). The installer checks SHA-256 before use. Use the -CpuOnly switch for a CPU installation on a fresh system. The launcher prefers the Vulkan directory when both versions are present. To override the adapter, set KAIROZ_LLAMA_DEVICE to a device identifier from llama-server --list-devices.

Set `KAIROZ_LLAMA_SERVER` to the full path of a trusted llama-server executable and `KAIROZ_GGUF` to the full path of a local chat model file. The Windows launcher also recognizes sibling paths `KAIROZ-Runtime/llama-b13361/llama-server.exe` and `KAIROZ-Runtime/qwen.gguf`. Keep model files outside the repository.

Choose **auto** in Settings for Ollama first and GGUF when no Ollama chat models are available. Choose **llama.cpp** to use only the GGUF engine for local text generation. The server starts on demand on loopback with a temporary key and stops after five idle minutes. Local multi-agent tasks can use the same GGUF model. Vision and embeddings currently use Ollama. Cloud fallback is a separate opt-in option.

## Android development build

The Android app loads the interface packaged in the APK. Build the React bundle before assembling the APK when changing frontend code. Local reminders, saved entries and the interface can run without the public website. Cloud replies still require a connection and consent. The app prefers an installed Tamil voice when available. The voice engine determines pronunciation and available voices.

The packaged interface uses a separate storage origin. Previous website data stays in its original browser or WebView storage. Use encrypted backup and restore for supported entries when moving between them.

## Optional desktop tools

Install FFmpeg and make both `ffmpeg` and `ffprobe` available on `PATH` for video analysis, contact sheets and quality reports. Set `KAIROZ_FFMPEG` or `KAIROZ_FFPROBE` to a full executable path when they are elsewhere.

Set these environment variables before starting the desktop server to enable the matching features.

| Variable | Purpose |
| --- | --- |
| `KAIROZ_AFTERFX` | Full path to `AfterFX.exe` for running generated After Effects scripts |
| `KAIROZ_BLENDER` | Full path to `blender.exe` for creating a Blender title project and render |
| `KAIROZ_WHISPER` | Path to a local Whisper command for SRT caption generation |
| `HOME_ASSISTANT_URL` | Home Assistant server origin, for example `http://homeassistant.local:8123` |
| `HOME_ASSISTANT_TOKEN` | Home Assistant long lived access token |
| `HOME_ASSISTANT_ENTITIES` | Comma separated allowed entity IDs, such as `light.desk,switch.lamp` |
| `KAIROZ_MCP_COMMAND` | Absolute path to a trusted local MCP server executable |
| `KAIROZ_MCP_ARGS` | JSON array of server arguments |
| `KAIROZ_MCP_ENV` | JSON object of additional environment variables for the server |
| `KAIROZ_MCP_TOOLS` | Comma separated tool names permitted to run |

For MCP, set these variables before starting KAIROZ. The desktop workspace can list tools and run permitted tools after confirmation. Each operation starts a new stdio server process. Only configure executables you trust; keep credentials outside the repository. Remote MCP transports are not supported.

For device pairing on a trusted LAN, configure `KAIROZ_CONNECT=1`, `KAIROZ_CONNECT_HOST`, `KAIROZ_TLS_CERT`, and `KAIROZ_TLS_KEY`. Connect requires a certificate valid for the host name and listens on port 3211.

## Build and check

```powershell
npm ci --prefix frontend
npm run build --prefix frontend
node --test tests/*.test.*
```

The build writes the compiled workspace bundle to `site/kairoz-workspace.js`. Development checks run from the `kairoz-development` branch. The feature acceptance tracker is [`KAIROZ/FEATURE-ACCEPTANCE.md`](KAIROZ/FEATURE-ACCEPTANCE.md).
