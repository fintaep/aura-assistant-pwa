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

Existing workspace, mission, MCP, vision, semantic search and creative endpoints remain available with their configuration requirements. Browser-local memory and preferences have not yet been migrated into an agent-owned persistence API. Voice currently uses client/device adapters; a standalone voice API is not yet implemented.

The headless service returns 404 for `/` and frontend assets. `desktop/server.cjs` remains a compatibility wrapper on port 3210 for the old interface.
