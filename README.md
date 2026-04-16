# Local LLM Chatbot POC

A fully local chatbot proof of concept using Docker Model Runner, a Node.js WebSocket backend, and a React + Vite frontend.

The app streams responses from a local Gemma model to the browser. No external APIs are used by the application at runtime.

## What This Builds

- A React chat UI running on Vite.
- A Node.js backend using WebSockets.
- A local LLM connection through Docker Model Runner.
- Streaming assistant responses.
- Per-browser-tab conversation context.
- Docker-based local development with hot reloading.

## Architecture

```text
Browser
  |
  | WebSocket
  v
Node.js backend
  |
  | HTTP streaming request
  v
Docker Model Runner
  |
  v
docker.io/gemma4:E2B
```

The frontend only talks to the backend. The backend is responsible for calling the local model and forwarding response chunks to the browser.

## Folder Structure

```text
.
├── backend
│   ├── Dockerfile
│   ├── package.json
│   └── src
│       └── server.js
├── frontend
│   ├── Dockerfile
│   ├── index.html
│   ├── package.json
│   └── src
│       ├── main.jsx
│       └── styles.css
├── docker-compose.yml
└── README.md
```

## Prerequisites

- Docker Desktop installed and running.
- Docker Model Runner enabled in Docker Desktop.
- The model available in Docker Models:

```text
docker.io/gemma4:E2B
```

## Run The App

Start the full stack:

```bash
docker compose up --build
```

Open the frontend:

```text
http://localhost:5173
```

Stop the stack:

```bash
docker compose down
```

Run in detached mode:

```bash
docker compose up --build -d
```

View logs:

```bash
docker compose logs -f backend
docker compose logs -f frontend
```

## Services

| Service | Purpose | URL |
| --- | --- | --- |
| `frontend` | React + Vite chat UI | `http://localhost:5173` |
| `backend` | Node.js WebSocket server | `ws://localhost:3001` |
| Docker Model Runner | Local model runtime | Injected into backend by Compose |

## Docker Model Runner Setup

The Compose file uses Docker's top-level `models` feature:

```yaml
models:
  llm:
    model: docker.io/gemma4:E2B
    context_size: 2048
```

The backend receives these environment variables from Compose:

- `LLM_URL`
- `LLM_MODEL`

For the current model, the backend calls Docker Model Runner's `/completions` endpoint instead of `/chat/completions`. This was chosen because this model can stream chat output as `reasoning_content`, while `/completions` streams normal answer text as `choices[0].text`.

## Backend

The backend lives in:

```text
backend/src/server.js
```

Responsibilities:

- Start a WebSocket server on port `3001`.
- Accept user messages from the frontend.
- Keep recent chat history per WebSocket connection.
- Format the system prompt and recent conversation into a model prompt.
- Call Docker Model Runner over HTTP.
- Stream model chunks back to the frontend.
- Send clear error messages when the model returns an empty response or fails.

Important environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | Backend WebSocket port |
| `LLM_URL` | Docker Compose injected | Docker Model Runner endpoint |
| `LLM_MODEL` | Docker Compose injected | Model name |
| `MAX_HISTORY_MESSAGES` | `12` | Number of recent user/assistant messages to keep |
| `SYSTEM_PROMPT` | Built-in helpful assistant prompt | Controls assistant behavior |

## Frontend

The frontend lives in:

```text
frontend/src/main.jsx
frontend/src/styles.css
```

Responsibilities:

- Connect to the backend at `ws://localhost:3001`.
- Send user messages over WebSocket.
- Render user, assistant, and system messages.
- Update the latest assistant message as chunks arrive.
- Reconnect automatically if the backend restarts during development.

Important environment variable:

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_WS_URL` | `ws://localhost:3001` | WebSocket URL used by the frontend |

## WebSocket Message Flow

Frontend sends:

```json
{
  "message": "tell me about python"
}
```

Backend sends status:

```json
{
  "type": "status",
  "content": "connected"
}
```

Backend starts a response:

```json
{
  "type": "start"
}
```

Backend streams chunks:

```json
{
  "type": "chunk",
  "content": " Python"
}
```

Backend ends a response:

```json
{
  "type": "end"
}
```

Backend can send errors:

```json
{
  "type": "error",
  "content": "LLM returned an empty response."
}
```

## Context Strategy

This POC keeps recent messages in memory inside the backend. The memory is scoped to a single WebSocket connection, which usually means one browser tab.

This is enough for follow-ups like:

- "thanks"
- "awesome"
- "what did you mean by that?"
- "can you explain the second point?"

Current behavior:

- Context is not stored in a database.
- Context is lost when the backend restarts.
- Context is lost when the browser reconnects.
- Context is limited by `MAX_HISTORY_MESSAGES`.

For this POC, in-memory history is the right starting point because it is simple, fast, and fully local.

## Hot Reloading

Hot reloading is enabled for local development.

Backend:

- `backend/src` is mounted into the container.
- The backend runs `npm run dev`.
- `npm run dev` uses `node --watch src/server.js`.
- Backend changes restart the Node process automatically.

Frontend:

- `frontend/src` and `frontend/index.html` are mounted into the container.
- Vite handles hot module reload.
- `CHOKIDAR_USEPOLLING=true` is enabled for more reliable file watching in Docker.

Because the frontend has WebSocket reconnect logic, backend restarts during development should not require a full browser refresh in most cases.

## Troubleshooting

### Browser shows connected but no answer appears

Check backend logs:

```bash
docker compose logs -f backend
```

The backend should send either `chunk` messages or an `error` message. If you only see `start` and `end` in the browser network tab, inspect the model response shape. This project currently uses `/completions` because it streams normal text for `docker.io/gemma4:E2B`.

### Backend cannot connect to the model

Confirm Docker Model Runner is enabled and the model is available:

```text
docker.io/gemma4:E2B
```

Then restart:

```bash
docker compose down
docker compose up --build
```

### Frontend does not update after code changes

Restart the frontend container:

```bash
docker compose restart frontend
```

### Backend does not pick up code changes

Restart the backend container:

```bash
docker compose restart backend
```

### Ports are already in use

The app uses:

- `5173` for frontend
- `3001` for backend

Stop the existing process or change the port mapping in `docker-compose.yml`.

## Current Limitations

- No persistent chat history.
- No user accounts.
- No multi-user session isolation beyond one WebSocket connection.
- No authentication.
- No file upload support.
- No markdown renderer.
- No cancellation button for long responses.
- No retry button for failed model calls.
- No automated test suite yet.
- No production deployment setup.
- No vector database or RAG.

## Future Improvement Areas

### Conversation Persistence

Add a database when chat history should survive page refreshes, backend restarts, or device changes.

Good options:

- SQLite for a simple local-first app.
- Postgres for a more production-like setup.
- MongoDB if flexible document-shaped conversation storage is preferred.

### Session Cache

Add Redis when multiple backend replicas need to share short-lived chat state.

Redis is useful for:

- Temporary conversation memory.
- Rate limiting.
- Request locks.
- Multi-instance backend deployments.

For the current single-container local POC, Redis is not necessary.

### Better Prompt Management

Move prompt configuration out of code and into environment variables or prompt files.

Possible additions:

- System prompt editor.
- Persona presets.
- Prompt templates.
- Per-conversation settings.

### Context Window Management

Improve history trimming beyond "last N messages".

Possible strategies:

- Token-based trimming.
- Summarize older conversation turns.
- Keep important facts separately.
- Let the user clear memory.

### Streaming Controls

Add richer streaming behavior.

Possible additions:

- Stop generating button.
- Retry last message.
- Regenerate answer.
- Response timeout handling.
- Better loading and error states.

### UI Improvements

Improve the chat experience.

Possible additions:

- Markdown rendering.
- Code block formatting.
- Copy button for assistant messages.
- Message timestamps.
- Clear chat button.
- Model/status indicator.
- Responsive sidebar for conversations.

### RAG

Add retrieval-augmented generation when the bot should answer from local documents.

Possible components:

- Local embeddings model.
- Vector database such as Qdrant, Chroma, LanceDB, or pgvector.
- Document upload and chunking.
- Source citations in answers.

### Multi-User Support

Add real session and user boundaries.

Possible additions:

- User IDs.
- Conversation IDs.
- Auth.
- Per-user history.
- Per-user settings.

### Testing

Add tests around the important behavior.

Good first tests:

- WebSocket message validation.
- Streaming parser behavior.
- Empty model response handling.
- Context prompt construction.
- Frontend chunk rendering.

### Production Hardening

Prepare the app for a more serious environment.

Possible additions:

- Health checks.
- Structured logging.
- Request IDs.
- Rate limits.
- CORS/origin checks.
- Config validation.
- Graceful shutdown.
- Smaller production frontend image using static assets.

## Recommended Next Steps

1. Add a "clear chat" button.
2. Add markdown rendering for assistant responses.
3. Add SQLite persistence for conversations.
4. Add a stop-generation button.
5. Add a small test suite for backend streaming behavior.


## Preview 

<video controls src="Screen Recording 2026-04-16 at 7.53.26 PM.mov" title="Title"></video>