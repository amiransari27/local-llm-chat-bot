import { WebSocketServer } from "ws";

const port = Number(process.env.PORT || 3001);
const llmUrl = process.env.LLM_URL || "http://localhost:12434/engines/llama.cpp/v1";
const llmModel = process.env.LLM_MODEL || "gemma4:E2B";
const maxHistoryMessages = Number(process.env.MAX_HISTORY_MESSAGES || 12);
const systemPrompt =
  process.env.SYSTEM_PROMPT ||
  "You are a helpful local chatbot. Use the conversation history to answer follow-up messages naturally.";

const wss = new WebSocketServer({ port });

function sendJson(ws, payload) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function parseCompletionLine(line) {
  const value = line.startsWith("data:") ? line.slice(5).trim() : line.trim();

  if (!value || value === "[DONE]" || value.startsWith(":")) {
    return null;
  }

  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function extractChunk(json) {
  if (!json || typeof json !== "object") {
    return "";
  }

  if (typeof json.content === "string") {
    return json.content;
  }

  if (typeof json.response === "string") {
    return json.response;
  }

  if (typeof json.text === "string") {
    return json.text;
  }

  const delta = json.choices?.[0]?.delta?.content;

  if (typeof delta === "string") {
    return delta;
  }

  const completionText = json.choices?.[0]?.text;

  if (typeof completionText === "string") {
    return completionText;
  }

  const messageContent = json.choices?.[0]?.message?.content;

  if (typeof messageContent === "string") {
    return messageContent;
  }

  return "";
}

function getCompletionUrl() {
  const baseUrl = llmUrl.replace(/\/$/, "");

  if (baseUrl.endsWith("/completions")) {
    return baseUrl;
  }

  return `${baseUrl}/completions`;
}

function buildPrompt(messages) {
  const turns = messages
    .map((message) => {
      const speaker = message.role === "assistant" ? "Assistant" : "User";
      return `${speaker}: ${message.content}`;
    })
    .join("\n");

  return `${systemPrompt}\n\n${turns}\nAssistant:`;
}

async function streamCompletion(messages, ws) {
  const response = await fetch(getCompletionUrl(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: llmModel,
      prompt: buildPrompt(messages),
      max_tokens: 200,
      stop: ["\nUser:"],
      stream: true
    })
  });

  if (!response.ok || !response.body) {
    const message = await response.text().catch(() => response.statusText);
    throw new Error(`LLM request failed: ${response.status} ${message}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let assistantMessage = "";

  function processLine(line) {
    const json = parseCompletionLine(line);
    const chunk = extractChunk(json);

    if (chunk) {
      assistantMessage += chunk;
      sendJson(ws, { type: "chunk", content: chunk });
    }
  }

  while (true) {
    const { value, done } = await reader.read();

    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";

    for (const line of lines) {
      processLine(line);
    }
  }

  if (buffer.trim()) {
    for (const line of buffer.split(/\r?\n/)) {
      processLine(line);
    }
  }

  if (!assistantMessage.trim()) {
    throw new Error("LLM returned an empty response.");
  }

  return assistantMessage;
}

function trimHistory(history) {
  return history.slice(-maxHistoryMessages);
}

wss.on("connection", (ws) => {
  let history = [];
  let isBusy = false;

  sendJson(ws, { type: "status", content: "connected" });

  ws.on("message", async (raw) => {
    let payload;

    try {
      payload = JSON.parse(raw.toString());
    } catch {
      sendJson(ws, { type: "error", content: "Invalid JSON message." });
      return;
    }

    const prompt = String(payload.message || "").trim();

    if (!prompt) {
      sendJson(ws, { type: "error", content: "Message cannot be empty." });
      return;
    }

    if (isBusy) {
      sendJson(ws, { type: "error", content: "Please wait for the current response to finish." });
      return;
    }

    try {
      isBusy = true;
      history = trimHistory([...history, { role: "user", content: prompt }]);
      sendJson(ws, { type: "start" });
      const assistantMessage = await streamCompletion(history, ws);
      history = trimHistory([...history, { role: "assistant", content: assistantMessage }]);
      sendJson(ws, { type: "end" });
    } catch (error) {
      history = history.at(-1)?.content === prompt ? history.slice(0, -1) : history;
      sendJson(ws, {
        type: "error",
        content: error instanceof Error ? error.message : "Unknown error"
      });
      sendJson(ws, { type: "end" });
    } finally {
      isBusy = false;
    }
  });
});

console.log(`WebSocket backend listening on ws://localhost:${port}`);
console.log(`Using LLM endpoint: ${llmUrl}`);
console.log(`Using LLM model: ${llmModel}`);
console.log(`Keeping up to ${maxHistoryMessages} conversation messages per connection`);
