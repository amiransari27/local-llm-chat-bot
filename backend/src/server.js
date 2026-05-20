import http from "node:http";
import cors from "cors";
import express from "express";
import { WebSocketServer } from "ws";
import { runAgent, trimHistory } from "./agent/agent.js";
import { getLlmEndpointLabel, llmModel } from "./llm/openaiClient.js";

const port = Number(process.env.PORT || 3001);
const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(cors());
app.use(express.json({ limit: "1mb" }));

function sendJson(ws, payload) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

async function handleChat({ message, history = [], userId = "anonymous" }) {
  const prompt = String(message || "").trim();

  if (!prompt) {
    const error = new Error("Message cannot be empty.");
    error.status = 400;
    throw error;
  }

  const trimmedHistory = trimHistory([...history, { role: "user", content: prompt }]);
  const result = await runAgent({
    history: trimmedHistory,
    message: prompt,
    model: llmModel,
    userId
  });

  return {
    response: result.content,
    type: result.type,
    tool: result.toolName,
    result: result.result,
    history: trimHistory([...trimmedHistory, { role: "assistant", content: result.content }])
  };
}

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

app.post("/chat", async (req, res) => {
  try {
    const result = await handleChat({
      message: req.body?.message,
      history: Array.isArray(req.body?.history) ? req.body.history : [],
      userId: req.body?.user_id || req.body?.userId || "anonymous"
    });
    res.json(result);
  } catch (error) {
    res.status(error.status || 500).json({
      error: error instanceof Error ? error.message : "Unknown error"
    });
  }
});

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
      sendJson(ws, { type: "start" });

      const result = await handleChat({
        message: prompt,
        history,
        userId: payload.user_id || payload.userId || "anonymous"
      });

      history = result.history;
      sendJson(ws, { type: "chunk", content: result.response });

      if (result.type === "tool") {
        sendJson(ws, { type: "tasks_changed", tool: result.tool, result: result.result });
      }

      sendJson(ws, { type: "end" });
    } catch (error) {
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

server.listen(port, () => {
  console.log(`Chatbot service listening on http://localhost:${port}`);
  console.log(`WebSocket chat available on ws://localhost:${port}`);
  console.log(`Using LLM endpoint: ${getLlmEndpointLabel()}`);
  console.log(`Using LLM model: ${llmModel}`);
});
