# KAIROZ development

## Frontend development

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
3. Install Node.js 18 or newer and double-click `desktop/Start-KAIROZ.cmd`.
4. Open `http://127.0.0.1:3210`, choose the installed model in Settings and ask a question. Keep the command window open while using KAIROZ.

The desktop server forwards chat to the local Ollama API. It listens on loopback only and checks request origins. No Ollama CORS configuration is needed for this mode.

The adapter contacts 127.0.0.1 on the device running the browser. Android and iOS require a separate on-device runtime or authenticated LAN service, which is not implemented here. The hosted Android WebView currently loads the production site, so development changes require a test deployment before they appear there.

## Privacy and memory

Cloud fallback is off by default. Enabling it permits sending the conversation and enabled saved facts to the existing OVHcloud endpoint when local inference fails. Availability and model access depend on the provider.

Enable local memory in Settings and type `remember <fact>` to save an explicit fact. Settings shows saved facts and offers deletion. Browser storage is unencrypted and scoped to the site and device. Avoid sensitive data. This is explicit memory storage, not model training.

## Verification

Run `node --test tests/*.test.*` with Node.js 18 or newer. Tests use mocked providers. The development workflow runs tests and builds a debug APK as a GitHub Actions artifact when triggered.

The sidebar supports local mission checklists and importing text, Markdown, CSV and JSON documents. Chat retrieves matching excerpts using keyword matching. Documents and missions are stored unencrypted in browser storage. Cloud fallback can transmit matching excerpts when enabled.

The Android background assistant asks for separate cloud consent when hands-free listening starts. Without consent, device commands remain available and general background AI answers are unavailable. Speech recognition may use the device's configured speech service.

Real Ollama, browser behavior, Android devices and cloud endpoints require separate integration testing.

The remaining roadmap includes authenticated device connectivity, encrypted storage, native inference, voice and vision improvements, agent execution, creative adapters and release verification. See [the engineering roadmap](KAIROZ/ROADMAP.md).
