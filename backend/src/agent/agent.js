import crypto from "node:crypto";
import { openai } from "../llm/openaiClient.js";
import { createTask, deleteTask, listTasks, updateTaskStatus } from "../service/todoClient.js";
import { parseToolArguments, todoTools, validateToolCall } from "./tools.js";

const maxHistoryMessages = Number(process.env.MAX_HISTORY_MESSAGES || 12);
const systemPrompt =
  process.env.SYSTEM_PROMPT ||
  [
    "You are a helpful AI assistant.",
    "Answer normal questions directly.",
    "When the user wants to create, list, or update todo tasks, call the provided tool.",
    "Do not claim that a task was changed unless a tool call is made and the backend confirms it."
  ].join(" ");

export function trimHistory(history) {
  return history.slice(-maxHistoryMessages);
}

function makeRequestId(userId, message) {
  return crypto.createHash("sha256").update(`${userId}:${message}`).digest("hex");
}

function buildMessages(history) {
  return [{ role: "system", content: systemPrompt }, ...history];
}

function summarizeToolResult(toolName, result) {
  if (toolName === "create_task") {
    const task = result.task;
    const duplicatePrefix = result.duplicate ? "Task already exists" : "Task created successfully";
    return `${duplicatePrefix}: ${task.title}${task.due_date ? ` (due ${task.due_date})` : ""}`;
  }

  if (toolName === "list_tasks") {
    const tasks = result.tasks || [];

    if (tasks.length === 0) {
      return "No tasks found.";
    }

    return tasks.map((task) => `${task.status === "completed" ? "[x]" : "[ ]"} ${task.title} (${task.id})`).join("\n");
  }

  if (toolName === "update_task_status") {
    return `Task updated successfully: ${result.task.title} is ${result.task.status}.`;
  }

  if (toolName === "delete_task") {
    return `Task deleted successfully: ${result.task.title}.`;
  }

  return "Action completed.";
}

async function executeToolCall(toolCall, context) {
  const name = toolCall.function?.name;
  const rawArgs = toolCall.function?.arguments;
  const args = parseToolArguments(rawArgs);
  const validation = validateToolCall(name, args);

  console.log("tool_call", { name, rawArgs });

  if (!validation.ok) {
    return {
      type: "tool",
      toolName: name,
      content: validation.error,
      error: validation.error
    };
  }

  if (name === "create_task") {
    const requestId = makeRequestId(context.userId, context.userMessage);
    const result = await createTask(validation.value, requestId);
    return {
      type: "tool",
      toolName: name,
      content: summarizeToolResult(name, result),
      result
    };
  }

  if (name === "list_tasks") {
    const result = await listTasks(validation.value);
    return {
      type: "tool",
      toolName: name,
      content: summarizeToolResult(name, result),
      result
    };
  }

  if (name === "update_task_status") {
    const result = await updateTaskStatus(validation.value.id, validation.value.status);
    return {
      type: "tool",
      toolName: name,
      content: summarizeToolResult(name, result),
      result
    };
  }

  if (name === "delete_task") {
    const result = await deleteTask(validation.value.id);
    return {
      type: "tool",
      toolName: name,
      content: summarizeToolResult(name, result),
      result
    };
  }

  return {
    type: "tool",
    toolName: name,
    content: `Unsupported tool: ${name}`,
    error: `Unsupported tool: ${name}`
  };
}

export async function runAgent({ history, message, model, userId = "anonymous" }) {
  console.log("user_input", { userId, message });

  const response = await openai.chat.completions.create({
    model,
    messages: buildMessages(history),
    tools: todoTools,
    tool_choice: "auto",
    temperature: 0.2
  });

  const assistantMessage = response.choices?.[0]?.message;

  console.log("llm_output", {
    content: assistantMessage?.content,
    toolCalls: assistantMessage?.tool_calls?.map((toolCall) => ({
      id: toolCall.id,
      name: toolCall.function?.name,
      arguments: toolCall.function?.arguments
    }))
  });

  const toolCall = assistantMessage?.tool_calls?.[0];

  if (!toolCall) {
    return {
      type: "text",
      content: assistantMessage?.content?.trim() || "I could not generate a response."
    };
  }

  return executeToolCall(toolCall, { userId, userMessage: message });
}
