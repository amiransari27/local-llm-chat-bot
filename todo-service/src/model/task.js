export const TASK_STATUSES = ["pending", "completed"];

export function toTaskResponse(task) {
  return {
    id: task._id.toString(),
    title: task.title,
    status: task.status,
    created_at: task.created_at,
    due_date: task.due_date
  };
}

export function validateCreateTask(input) {
  const title = String(input?.title || "").trim();
  const dueDate = input?.due_date === undefined ? undefined : String(input.due_date).trim();

  if (!title) {
    return { ok: false, error: "Task title is required." };
  }

  return {
    ok: true,
    value: {
      title,
      status: "pending",
      created_at: new Date(),
      ...(dueDate ? { due_date: dueDate } : {})
    }
  };
}

export function validateStatus(status) {
  const value = String(status || "").trim();

  if (!TASK_STATUSES.includes(value)) {
    return { ok: false, error: "Status must be pending or completed." };
  }

  return { ok: true, value };
}
