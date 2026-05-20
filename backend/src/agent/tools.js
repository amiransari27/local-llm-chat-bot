export const todoTools = [
  {
    type: "function",
    function: {
      name: "create_task",
      description: "Create a new todo task",
      parameters: {
        type: "object",
        properties: {
          title: { type: "string" },
          due_date: { type: "string" }
        },
        required: ["title"],
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "list_tasks",
      description: "List todo tasks, optionally filtered by status",
      parameters: {
        type: "object",
        properties: {
          status: {
            type: "string",
            enum: ["pending", "completed"]
          }
        },
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "update_task_status",
      description: "Update a todo task status",
      parameters: {
        type: "object",
        properties: {
          id: { type: "string" },
          status: {
            type: "string",
            enum: ["pending", "completed"]
          }
        },
        required: ["id", "status"],
        additionalProperties: false
      }
    }
  },
  {
    type: "function",
    function: {
      name: "delete_task",
      description: "Delete a todo task by id",
      parameters: {
        type: "object",
        properties: {
          id: { type: "string" }
        },
        required: ["id"],
        additionalProperties: false
      }
    }
  }
];

export function parseToolArguments(rawArguments) {
  if (!rawArguments) {
    return {};
  }

  if (typeof rawArguments === "object") {
    return rawArguments;
  }

  try {
    const parsed = JSON.parse(rawArguments);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function validateToolCall(name, args) {
  if (!args) {
    return { ok: false, error: "The model returned invalid JSON for the tool arguments." };
  }

  if (name === "create_task") {
    const title = String(args.title || "").trim();
    const dueDate = args.due_date === undefined ? undefined : String(args.due_date).trim();

    if (!title) {
      return { ok: false, error: "Task title cannot be empty." };
    }

    return {
      ok: true,
      value: {
        title,
        ...(dueDate ? { due_date: dueDate } : {})
      }
    };
  }

  if (name === "list_tasks") {
    const status = args.status === undefined ? undefined : String(args.status).trim();

    if (status && !["pending", "completed"].includes(status)) {
      return { ok: false, error: "Task status must be pending or completed." };
    }

    return {
      ok: true,
      value: status ? { status } : {}
    };
  }

  if (name === "update_task_status") {
    const id = String(args.id || "").trim();
    const status = String(args.status || "").trim();

    if (!id) {
      return { ok: false, error: "Task id is required." };
    }

    if (!["pending", "completed"].includes(status)) {
      return { ok: false, error: "Task status must be pending or completed." };
    }

    return {
      ok: true,
      value: { id, status }
    };
  }

  if (name === "delete_task") {
    const id = String(args.id || "").trim();

    if (!id) {
      return { ok: false, error: "Task id is required." };
    }

    return {
      ok: true,
      value: { id }
    };
  }

  return { ok: false, error: `Unsupported tool: ${name}` };
}
