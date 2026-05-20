# AI Todo Agent Chatbot

This project is an LLM-powered chatbot that can do two things:

1. Answer normal questions like a regular chatbot.
2. Perform todo actions from natural language, such as creating a task, listing tasks, or marking a task as completed.

The important design rule is: the LLM does not execute business logic. The LLM only decides whether the user is asking for a normal text response or a structured tool call. The backend validates the tool call and executes the real action by calling the todo service.

## What Happens In The System

Example user message:

```text
create a task to prepare saga pattern presentation
```

High-level flow:

```text
User
  -> Frontend chat UI
  -> Chatbot service
  -> LLM with tool definitions
  -> LLM returns create_task tool call
  -> Chatbot service validates arguments
  -> Chatbot service calls Todo service
  -> Todo service stores task in MongoDB
  -> Chatbot service returns confirmation
  -> Frontend refreshes task list
```

If the user asks a normal question, the flow is shorter:

```text
User
  -> Frontend chat UI
  -> Chatbot service
  -> LLM
  -> Text response
  -> Frontend renders assistant message
```

## Architecture

```text
Browser
  | WebSocket chat
  | HTTP task list refresh
  v
Frontend

Frontend
  | WebSocket
  v
Chatbot service
  | OpenAI-compatible Chat Completions API with tools
  v
LLM

Chatbot service
  | HTTP REST calls
  v
Todo service
  | MongoDB driver
  v
MongoDB
```

## Services

| Service | Purpose | URL |
| --- | --- | --- |
| `frontend` | React UI with todo dashboard and chat | `http://localhost:5173` |
| `chatbot-service` | Handles chat, calls the LLM, routes tool calls | `http://localhost:3001` |
| `todo-service` | Owns todo validation, CRUD logic, and MongoDB access | `http://localhost:3002` |
| `mongodb` | Stores tasks | `mongodb://localhost:27017` |

## Frontend

Location:

```text
frontend/src/main.jsx
frontend/src/styles.css
```

The UI has two panels:

- Left panel: todo dashboard.
- Right panel: chat interface.

The todo dashboard shows:

- task title
- task status
- task id
- optional due date
- a `Done` button for pending tasks
- a `Delete` button for removing tasks
- a grid/table view switcher

The task id is visible because the chatbot needs an id for update actions. For example:

```text
complete task 681fabc123...
```

The chat interface connects to the chatbot service through WebSocket:

```text
ws://localhost:3001
```

When the backend sends a `tasks_changed` WebSocket event, the frontend refreshes the task list from:

```text
GET http://localhost:3002/tasks
```

While the chatbot service is working on a response, the chat panel shows an animated typing indicator in the assistant message bubble.

## Chatbot Service

Location:

```text
backend/src
```

Important files:

| File | Responsibility |
| --- | --- |
| `server.js` | Starts Express HTTP API and WebSocket server |
| `agent/agent.js` | Runs the LLM call and executes validated tool calls |
| `agent/tools.js` | Defines available LLM tools and validates tool arguments |
| `llm/openaiClient.js` | Configures the OpenAI-compatible client |
| `service/todoClient.js` | Calls the todo service API |

The chatbot service exposes:

```text
POST /chat
GET /health
WebSocket /
```

### POST /chat

Used for direct API calls to the agent.

Request:

```json
{
  "user_id": "demo",
  "message": "create a task to prepare system design notes",
  "history": []
}
```

Response:

```json
{
  "response": "Task created successfully: prepare system design notes",
  "type": "tool",
  "tool": "create_task",
  "result": {
    "duplicate": false,
    "task": {
      "id": "681fabc123...",
      "title": "prepare system design notes",
      "status": "pending",
      "created_at": "2026-05-10T...",
      "due_date": null
    }
  },
  "history": []
}
```

For normal questions, the response type is `text`.

### WebSocket Flow

The frontend sends:

```json
{
  "user_id": "web-user",
  "message": "list my pending tasks"
}
```

The backend sends events:

```json
{ "type": "start" }
{ "type": "chunk", "content": "..." }
{ "type": "tasks_changed", "tool": "list_tasks" }
{ "type": "end" }
```

The current WebSocket response is not token-streamed from the model. It sends the final agent response as one `chunk`. This keeps tool execution simple because the backend must wait until it knows whether the model returned text or a tool call.

## LLM Tool Calling

Tool definitions live in:

```text
backend/src/agent/tools.js
```

Available tools:

### create_task

Creates a new todo task.

```json
{
  "title": "prepare saga pattern presentation",
  "due_date": "tomorrow"
}
```

Required:

- `title`

Optional:

- `due_date`

### list_tasks

Lists tasks.

```json
{
  "status": "pending"
}
```

Optional:

- `status`: `pending` or `completed`

### update_task_status

Updates a task status.

```json
{
  "id": "681fabc123...",
  "status": "completed"
}
```

Required:

- `id`
- `status`

Valid statuses:

- `pending`
- `completed`

### delete_task

Deletes a task by id.

```json
{
  "id": "681fabc123..."
}
```

Required:

- `id`

## Why The LLM Does Not Execute Logic

The LLM receives tool definitions and returns either:

- regular text, or
- a structured tool call like `create_task`

The chatbot service is responsible for:

- parsing tool arguments
- rejecting invalid JSON
- validating required fields
- rejecting empty titles
- rejecting invalid statuses
- calling the todo service
- formatting the final user-facing response

This keeps business logic deterministic and testable. The model can choose intent, but the backend owns execution.

## Todo Service

Location:

```text
todo-service/src
```

Important files:

| File | Responsibility |
| --- | --- |
| `server.js` | Starts Express and connects to MongoDB |
| `api/taskRoutes.js` | Defines task HTTP routes |
| `model/task.js` | Task validation and response mapping |
| `service/taskService.js` | Business rules and idempotency behavior |
| `repository/taskRepository.js` | MongoDB queries and indexes |

The todo service exposes:

```text
POST /tasks
GET /tasks
PATCH /tasks/:id
DELETE /tasks/:id
GET /health
```

### POST /tasks

Creates a task.

Request:

```json
{
  "title": "prepare saga pattern presentation",
  "due_date": "tomorrow"
}
```

Response:

```json
{
  "duplicate": false,
  "task": {
    "id": "681fabc123...",
    "title": "prepare saga pattern presentation",
    "status": "pending",
    "created_at": "2026-05-10T...",
    "due_date": "tomorrow"
  }
}
```

### GET /tasks

Lists all tasks:

```text
GET /tasks
```

Lists pending tasks:

```text
GET /tasks?status=pending
```

### PATCH /tasks/:id

Updates status:

```json
{
  "status": "completed"
}
```

### DELETE /tasks/:id

Deletes a task and returns the deleted task:

```json
{
  "task": {
    "id": "681fabc123...",
    "title": "prepare saga pattern presentation",
    "status": "pending",
    "created_at": "2026-05-10T...",
    "due_date": "tomorrow"
  }
}
```

## MongoDB Schema

Collection:

```text
tasks
```

Document shape:

```json
{
  "_id": "ObjectId",
  "title": "string",
  "status": "pending",
  "created_at": "Date",
  "due_date": "optional string",
  "request_hash": "optional string"
}
```

Indexes:

```text
created_at descending
status ascending
request_hash unique sparse
```

`request_hash` is used for idempotency.

## Idempotency

Duplicate task creation is prevented across retries.

The chatbot service generates a hash from:

```text
user_id + message
```

It sends that hash to the todo service as:

```text
Idempotency-Key
```

The todo service stores the key as `request_hash`. If the same request comes in again, it returns the existing task instead of creating a duplicate.

This is useful when:

- the frontend retries
- the user double-submits
- the network fails after the task was created
- the chatbot service retries the todo API call

## Docker Compose

`docker-compose.yml` starts:

- `chatbot-service`
- `todo-service`
- `mongodb`
- `frontend`

MongoDB data is persisted in:

```text
mongodb-data
```

The chatbot service talks to the todo service over Docker's internal network:

```text
http://todo-service:3002
```

The todo service talks to MongoDB over Docker's internal network:

```text
mongodb://mongodb:27017
```

The browser uses localhost URLs:

```text
ws://localhost:3001
http://localhost:3002
http://localhost:5173
```

## Run The Stack

Start everything:

```bash
docker compose up --build
```

Run in the background:

```bash
docker compose up --build -d
```

Stop:

```bash
docker compose down
```

Stop and remove MongoDB data:

```bash
docker compose down -v
```

View logs:

```bash
docker compose logs -f chatbot-service
docker compose logs -f todo-service
docker compose logs -f frontend
docker compose logs -f mongodb
```

## Environment Variables

### Chatbot Service

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3001` | HTTP and WebSocket port |
| `OPENAI_API_KEY` | `local-dev-key` | API key for OpenAI or compatible runtime |
| `OPENAI_BASE_URL` | `https://api.openai.com/v1` or Compose model endpoint | OpenAI-compatible API base URL |
| `OPENAI_MODEL` | `LLM_MODEL` or `gpt-4.1-mini` | Model used for chat completions |
| `TODO_SERVICE_URL` | `http://localhost:3002` | Todo service URL |
| `MAX_HISTORY_MESSAGES` | `12` | Number of recent chat messages to keep |
| `SYSTEM_PROMPT` | built in | Agent behavior instruction |

### Todo Service

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3002` | Todo service port |
| `MONGODB_URI` | `mongodb://localhost:27017` | MongoDB connection string |
| `MONGODB_DATABASE` | `agent_todos` | MongoDB database name |

### Frontend

| Variable | Default | Purpose |
| --- | --- | --- |
| `VITE_WS_URL` | `ws://localhost:3001` | Chatbot WebSocket URL |
| `VITE_TODO_API_URL` | `http://localhost:3002` | Todo service API URL |

## API Examples

Create a task through the chatbot agent:

```bash
curl -X POST http://localhost:3001/chat \
  -H 'Content-Type: application/json' \
  -d '{"user_id":"demo","message":"create a task to prepare system design notes"}'
```

Ask a normal question:

```bash
curl -X POST http://localhost:3001/chat \
  -H 'Content-Type: application/json' \
  -d '{"user_id":"demo","message":"what is the saga pattern?"}'
```

List tasks directly:

```bash
curl http://localhost:3002/tasks
```

List pending tasks directly:

```bash
curl 'http://localhost:3002/tasks?status=pending'
```

Create a task directly:

```bash
curl -X POST http://localhost:3002/tasks \
  -H 'Content-Type: application/json' \
  -d '{"title":"prepare demo","due_date":"tomorrow"}'
```

Create a task directly with idempotency:

```bash
curl -X POST http://localhost:3002/tasks \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: demo-request-1' \
  -d '{"title":"prepare demo","due_date":"tomorrow"}'
```

Mark a task completed:

```bash
curl -X PATCH http://localhost:3002/tasks/<task-id> \
  -H 'Content-Type: application/json' \
  -d '{"status":"completed"}'
```

Delete a task:

```bash
curl -X DELETE http://localhost:3002/tasks/<task-id>
```

## Observability

The chatbot service logs:

- user input
- LLM output
- tool calls
- todo service failures

The todo service logs:

- API errors
- validation failures
- startup failures

Useful log commands:

```bash
docker compose logs -f chatbot-service
docker compose logs -f todo-service
```

## Project Structure

```text
.
├── backend
│   ├── Dockerfile
│   ├── package.json
│   └── src
│       ├── agent
│       │   ├── agent.js
│       │   └── tools.js
│       ├── llm
│       │   └── openaiClient.js
│       ├── service
│       │   └── todoClient.js
│       └── server.js
├── frontend
│   ├── Dockerfile
│   ├── package.json
│   └── src
│       ├── main.jsx
│       └── styles.css
├── todo-service
│   ├── Dockerfile
│   ├── package.json
│   └── src
│       ├── api
│       │   └── taskRoutes.js
│       ├── model
│       │   └── task.js
│       ├── repository
│       │   └── taskRepository.js
│       ├── service
│       │   └── taskService.js
│       └── server.js
└── docker-compose.yml
```

## Development Notes

The backend and todo service run with:

```bash
node --watch
```

The frontend runs with Vite hot reload.

Source folders are mounted into containers, so most code changes are picked up without rebuilding the image.

Rebuild when dependencies change:

```bash
docker compose up --build
```

## Troubleshooting

### Docker cannot start

Make sure Docker Desktop is running.

### Chat works but task actions fail

Check the chatbot service logs:

```bash
docker compose logs -f chatbot-service
```

Common causes:

- LLM endpoint does not support tool calling.
- `OPENAI_MODEL` is missing or invalid.
- `TODO_SERVICE_URL` is wrong.
- Todo service is not running.

### Todo dashboard does not load

Check the todo service:

```bash
curl http://localhost:3002/health
curl http://localhost:3002/tasks
```

Check logs:

```bash
docker compose logs -f todo-service
docker compose logs -f mongodb
```

### Duplicate tasks are created

Task creation from the chatbot is idempotent only when the same `user_id` and same message are used. A different message or user id creates a different idempotency key.

### Model answers instead of creating a task

The model must support OpenAI-style tool calling. If the runtime ignores tools, it may return plain text instead of a tool call.

## Current Limitations

- Chat history is stored in memory per WebSocket connection.
- No authentication.
- No per-user task ownership in MongoDB yet.
- No natural date normalization. Due dates are stored as strings.
- No automated backend test suite yet.
- WebSocket responses are sent as final messages, not token-by-token model streaming.
- Task update by natural language requires the user to provide the task id.
- Task delete by natural language also requires the user to provide the task id.

## Good Next Improvements

1. Add user ownership to task documents.
2. Add natural date parsing for due dates.
3. Add task search by title.
4. Add automated tests for tool validation and todo service APIs.
5. Add conversation persistence.
6. Add a copy button next to task IDs.


![alt text](image.png)
<video controls src="llm_todo.mov" title="Title"></video>