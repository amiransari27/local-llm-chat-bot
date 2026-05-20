const todoServiceUrl = (process.env.TODO_SERVICE_URL || "http://localhost:3002").replace(/\/$/, "");

async function request(path, options = {}) {
  const response = await fetch(`${todoServiceUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload.error || `Todo service request failed with ${response.status}`);
  }

  return payload;
}

export async function createTask(input, requestId) {
  return request("/tasks", {
    method: "POST",
    headers: requestId ? { "Idempotency-Key": requestId } : {},
    body: JSON.stringify(input)
  });
}

export async function listTasks(filters = {}) {
  const params = new URLSearchParams();

  if (filters.status) {
    params.set("status", filters.status);
  }

  const query = params.toString();
  return request(`/tasks${query ? `?${query}` : ""}`, { method: "GET" });
}

export async function updateTaskStatus(id, status) {
  return request(`/tasks/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ status })
  });
}

export async function deleteTask(id) {
  return request(`/tasks/${encodeURIComponent(id)}`, {
    method: "DELETE"
  });
}
