# KAIROZ agent integration

Development now targets the agent and its APIs. The user owns UI design. Existing frontend files are retained for compatibility, but new UI design work is out of scope.

## Start without a UI

Requires Node.js 22 or newer and a configured local model. Run `backend/Start-Agent.cmd`, or `node backend/server.cjs`. The service listens only on `http://127.0.0.1:3212`. Override the port with `KAIROZ_PORT`. The existing runtime detection, GGUF selection and tool configuration still apply.

For a separate local frontend, set its exact origin before starting:

```powershell
$env:KAIROZ_UI_ORIGIN = 'http://localhost:5173'
$env:KAIROZ_WORKSPACE = 'D:\MyProject'
node backend/server.cjs
```

Only this configured origin and the API's own origin are accepted. `localhost` and `127.0.0.1` are distinct origins. Do not include a path or trailing slash. This is a local integration API; it is not an authenticated public internet service. Cross-origin preflight permits GET, POST and Content-Type only. Non-browser clients must also send an accepted Origin header on POST requests.

## Run an agent task

```javascript
const controller = new AbortController();
const response = await fetch('http://127.0.0.1:3212/api/agents/run', {
  method: 'POST',
  headers: {'Content-Type': 'application/json'},
  body: JSON.stringify({question: 'Oru study plan create pannu', model: 'llama.cpp'}),
  signal: controller.signal
});
const result = await response.json();
if (!response.ok) throw new Error(result.error);
console.log(result.answer);
// Call controller.abort() from your Stop action while the request is pending.
```

`question` is required, nonempty, and limited to 2,400 characters. `model: "llama.cpp"` explicitly selects the installed GGUF runtime; otherwise the agent chooses a local Ollama model with GGUF fallback. Optional `skill` is the ID of a saved local SKILL.md. The response is `{answer, model, agents}`; `agents` contains planner, solver, reviewer and supervisor. All four are currently text-generation roles, not autonomous tool execution. The response arrives when the workflow finishes; streaming events are not implemented. Tanglish is requested by the backend; natural language quality remains model-dependent.

## Available endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Service name, API version and headless/desktop mode |
| POST | `/api/agents/run` | Local multi-role response |
| POST | `/api/chat` | Single local-model response; `{model, messages}` |
| GET | `/api/models` | Available local models |
| GET | `/api/llama-runtime` | GGUF load state and installed files |
| POST | `/api/llama-model` | Select installed GGUF; `{name}` |
| GET | `/api/skills` | List local skill IDs |
| GET | `/api/skills?id=study-helper` | Read skill Markdown |
| POST | `/api/skills` | Create skill; `{id, content}`; existing IDs are not overwritten |

Existing workspace, mission, MCP, vision, semantic search and creative endpoints remain available with their configuration requirements. Voice currently uses client/device adapters; a standalone voice API is not yet implemented.

## Conversations and opt-in memory

These APIs require `KAIROZ_WORKSPACE`. Data is stored locally, unencrypted, in `.kairoz/agent-state.json`. Existing browser-local data is not imported automatically. Use one agent server process per workspace; concurrent processes are not supported for this state file. Writes are atomic and mutations within that process are serialized.

| Method | Path | JSON body / result |
| --- | --- | --- |
| POST | `/api/sessions` | `{title}` creates a session and returns its generated `id` |
| GET | `/api/sessions` | `{sessions: [...]}` with metadata and message counts |
| GET | `/api/sessions?id=...` | Session metadata and saved `messages` |
| POST | `/api/sessions/delete` | `{id}` permanently removes that session |
| GET | `/api/memory` | `{enabled, facts}`; disabled by default |
| POST | `/api/memory` | `{action:"configure", enabled:true}` enables explicit memory |
| POST | `/api/memory` | `{action:"add", text}` saves one explicit fact |
| POST | `/api/memory` | `{action:"remove", id}` removes one fact |
| POST | `/api/memory` | `{action:"clear"}` deletes all saved facts |

Pass `sessionId` to `/api/agents/run` to include recent history and save the successful question/answer pair. Without `sessionId`, conversations are not saved. Enabled memory applies to local agent runs; pass `useMemory:false` to exclude it from a particular run. Neither feature automatically adds context to `/api/chat` or cloud endpoints.

Limits: 20 sessions, 20 messages per session (6,000 characters per saved message), 100 facts of up to 500 characters each. Model context uses the last six messages (1,500 characters each) and latest 20 saved facts. Stored history is bounded; it is not an unlimited transcript archive. Session titles are limited to 120 characters. An overlapping request for the same session returns 409. Deleting a session during generation prevents the late response from recreating it. Failed or cancelled runs do not append messages.

`{action:"configure", enabled:false}` disables memory and deletes the saved facts. Existing conversation text remains until its session is deleted. Turning memory off cannot retract context already sent to a running local model. Corrupt state is reported as an error rather than silently overwritten.

The headless service returns 404 for `/` and frontend assets. `desktop/server.cjs` remains a compatibility wrapper on port 3210 for the old interface.
