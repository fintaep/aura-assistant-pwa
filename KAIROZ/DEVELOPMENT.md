# KAIROZ development

## Desktop workspace and integrations

Expand **GPU, battery and network** in System monitor to read available counters. The panel refreshes every ten seconds while visible. NVIDIA readings require nvidia-smi. Windows network rates are per adapter and can overlap for virtual adapters. Battery capacity readings come from a temporary Windows power report, cached as numeric values for ten minutes. Full capacity can exceed the design rating. The alert threshold is a personal display preference and only runs in the open panel.

The Windows launcher defaults `KAIROZ_WORKSPACE` to the repository folder. Set it to a different approved folder before starting the launcher to search that folder. Search missions inspect up to 500 supported text files, skip hidden directories and symlinks, and write checkpoints and reports under `.kairoz/`. Scheduled searches run only while the desktop server is running. Remove schedules in the workspace panel.

The desktop vision panel accepts a file, an explicitly captured camera image, or a screen snapshot. It sends the image to the local Ollama model selected in the panel. A vision-capable model must be installed. Camera and screen permissions are requested by the browser.

For Home Assistant, set `HOME_ASSISTANT_URL`, `HOME_ASSISTANT_TOKEN` and `HOME_ASSISTANT_ENTITIES` in the environment before starting the desktop server. Use a comma-separated allowlist such as `light.office,switch.desk,fan.room`. Use HTTPS or a trusted local network. Device actions require confirmation. The token stays in the server environment.

For read-only sensor values include sensor and binary_sensor IDs. Add climate and media_player IDs for power controls on supported AC units and TVs. Use Create routine to save up to ten power actions per routine in this browser. Running a routine previews each entity and power state. If a request fails, earlier changes may already have happened. Refresh to see reported device states.

## Optional LAN handoff

Connect is disabled by default. Configure `KAIROZ_CONNECT=1`, `KAIROZ_CONNECT_HOST` with the desktop's LAN hostname or IP, `KAIROZ_TLS_CERT` and `KAIROZ_TLS_KEY` with paths to a certificate and private key, and `KAIROZ_WORKSPACE` before starting the desktop launcher. The certificate must be trusted by the mobile device and cover the chosen host. Keep the private key outside the repository.

The desktop panel shows a short-lived pairing code and HTTPS address. Paired browsers can send notes and files up to 5 MB to the workspace inbox. Sessions expire after 12 hours and can be revoked from the desktop. Files are stored without execution. This feature requires a reachable LAN and trusted TLS. Remote desktop and screen streaming are still pending.

Set KAIROZ_CONNECT_CHAT=1 alongside Connect and a working GGUF runtime to make Ask your PC available after pairing. Each prompt runs independently on the PC, with no cloud fallback, memory, documents or tool calls. One paired-device request can run at a time. Use Stop to cancel it. Forget this session revokes the current device token when the desktop is reachable.

The settings dialog can export and restore an encrypted backup of local memories, opted-in conversation history, documents, missions, reminders and personal entries. The passphrase must contain at least 12 characters. Browser storage itself remains unencrypted.

The full requested scope is tracked in [the feature acceptance checklist](FEATURE-ACCEPTANCE.md). Partial entries require further implementation or verification.

## Frontend development

On desktop, install a local embedding model in Ollama, for example with `ollama pull embeddinggemma`. Open Local documents and expand Search documents and memories by meaning. Select the installed model and enter a query. The panel compares the query to batches of up to forty passages including saved facts when memory is enabled. Results are ranked using cosine similarity. Closing the panel clears results. This manual search is separate from automatic keyword retrieval in chat.

React components live in `frontend/src/`. Vite builds the workspace bundle into `site/kairoz-workspace.js` for the PWA and desktop launcher.

Run `npm ci --prefix frontend` and `npm run build --prefix frontend` after editing components. Commit the generated bundle with the source. Run `npx playwright install chromium` from `frontend/`, then `node smoke.mjs` for browser checks.

The chat composer, chat messages, missions, documents, reminder cards and settings dialogs use React. The original orb, voice handling and device command logic still use JavaScript. Android remains native Kotlin. Migration is ongoing.

The existing Aura PWA and Android companion remain in place. The development branch adds a local-first chat adapter and opt-in, explicit memory.

## Desktop cloud providers

The loopback desktop backend supports OpenAI, Gemini, Claude, DeepSeek and Grok text chat. Local Ollama remains the first choice. To enable a provider, set both environment variables in the shell that starts `desktop/server.cjs`, then select the provider and enable cloud fallback in Settings.

| Provider | Key variable | Model variable |
| --- | --- | --- |
| OpenAI | OPENAI_API_KEY | OPENAI_MODEL |
| Gemini | GEMINI_API_KEY | GEMINI_MODEL |
| Claude | ANTHROPIC_API_KEY | ANTHROPIC_MODEL |
| DeepSeek | DEEPSEEK_API_KEY | DEEPSEEK_MODEL |
| Grok | XAI_API_KEY | XAI_MODEL |

Use a model ID available to your account. Cloud usage may incur charges. Keys stay in the backend process environment. Never commit keys or put them in browser storage. The hosted PWA cannot use these desktop credentials. Provider tests use mocked responses and require separate live verification with your own keys.

## Run locally

1. Install Ollama on the computer and download a model, for example `ollama pull llama3.2`.
2. Start Ollama with `ollama serve` if it is not already running.
3. Install Node.js 22 or newer and double-click `desktop/Start-KAIROZ.cmd`.
4. Open `http://127.0.0.1:3210`, choose the installed model in Settings and ask a question. Keep the command window open while using KAIROZ.

The desktop server supports local Ollama and a managed llama.cpp GGUF runtime. The launcher detects a runtime installed in the sibling `KAIROZ-Runtime` directory; explicit `KAIROZ_LLAMA_SERVER`, `KAIROZ_GGUF` and optional `KAIROZ_LLAMA_DEVICE` values override detection. It listens on loopback only and checks request origins. No Ollama CORS configuration is needed for this mode.

The detected runtime saves the selected and previous GGUF filenames in `KAIROZ-Runtime/model-selection.json`. Switching is disabled during active requests or model loading. The next reply loads the selected file. An explicit `KAIROZ_GGUF` uses session-only selection unless an absolute `KAIROZ_LLAMA_STATE` path is also configured; its parent directory must exist. Invalid or missing saved models fall back to the configured default. A failed preference write leaves the running model unchanged.

The adapter contacts 127.0.0.1 on the device running the browser. Mobile local inference is not implemented. Optional HTTPS Connect supports paired LAN access, including desktop GGUF questions when enabled. Physical phone pairing remains unverified. Development Android APKs bundle the current interface; the public website remains a separate release.

## Local skills

With `KAIROZ_WORKSPACE` configured, the desktop Local skills panel imports or creates a Markdown workflow, previews its instructions, and runs a task through the local agent team. Each skill is saved at `.kairoz/skills/<name>/SKILL.md` inside that workspace. Names use lowercase letters, numbers and hyphens. Files are limited to 16 KB and the inventory to 50 skills. Existing names cannot be overwritten through this panel.

Skills are used only after explicit selection for that task. They guide text responses and do not execute scripts, follow linked resources, or grant tool permissions. Agent output still depends on the installed model. Skills are unencrypted local files. Automated tests cover import, path boundaries, duplicate protection and propagation to all four local roles; browser smoke covers the save/select/run flow.

Describe a workflow and choose **Draft skill with local AI** to generate editable instructions. Drafting uses the local agent team and does not create a file until **Save new skill** is selected. Both drafting and running can be stopped.

## Privacy and memory

Cloud fallback is off by default. Enabling it permits sending the conversation and enabled saved facts to the existing OVHcloud endpoint when local inference fails. Availability and model access depend on the provider.

Enable local memory in Settings and type `remember <fact>` to save an explicit fact. Settings shows saved facts and offers deletion. Browser storage is unencrypted and scoped to the site and device. Avoid sensitive data. This is explicit memory storage, not model training.

## Verification

Run `node --test tests/*.test.*` with Node.js 22 or newer. Provider tests use mocked responses; selected filesystem, HTTPS and FFmpeg tests use real local resources. The development workflow runs tests, browser smoke checks and builds a debug APK as a GitHub Actions artifact.

The sidebar supports local mission checklists and importing text, Markdown, CSV and JSON documents. Chat retrieves matching excerpts using keyword matching. Documents and missions are stored unencrypted in browser storage. Cloud fallback can transmit matching excerpts when enabled.

The Android background assistant asks for separate cloud consent when hands-free listening starts. Without consent, device commands remain available and general background AI answers are unavailable. Speech recognition may use the device's configured speech service.

Real Ollama, browser behavior, Android devices and cloud endpoints require separate integration testing.

The remaining roadmap includes authenticated device connectivity, encrypted storage, native inference, voice and vision improvements, agent execution, creative adapters and release verification. See [the engineering roadmap](KAIROZ/ROADMAP.md).
