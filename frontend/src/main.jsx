import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const wsUrl = import.meta.env.VITE_WS_URL || "ws://localhost:3001";
const todoApiUrl = (import.meta.env.VITE_TODO_API_URL || "http://localhost:3002").replace(/\/$/, "");

function App() {
  const socketRef = useRef(null);
  const bottomRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);
  const [messages, setMessages] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState("connecting");
  const [taskStatus, setTaskStatus] = useState("loading");
  const [isStreaming, setIsStreaming] = useState(false);
  const [taskView, setTaskView] = useState("grid");

  const pendingCount = tasks.filter((task) => task.status === "pending").length;
  const canSend = useMemo(() => input.trim().length > 0 && status === "connected" && !isStreaming, [
    input,
    isStreaming,
    status
  ]);

  async function fetchTasks() {
    try {
      setTaskStatus("loading");
      const response = await fetch(`${todoApiUrl}/tasks`);

      if (!response.ok) {
        throw new Error("Failed to load tasks.");
      }

      const payload = await response.json();
      setTasks(payload.tasks || []);
      setTaskStatus("ready");
    } catch {
      setTaskStatus("error");
    }
  }

  async function markComplete(task) {
    try {
      await fetch(`${todoApiUrl}/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "completed" })
      });
      fetchTasks();
    } catch {
      setTaskStatus("error");
    }
  }

  async function deleteTask(task) {
    const shouldDelete = window.confirm(`Delete "${task.title}"?`);

    if (!shouldDelete) {
      return;
    }

    try {
      const response = await fetch(`${todoApiUrl}/tasks/${task.id}`, {
        method: "DELETE"
      });

      if (!response.ok) {
        throw new Error("Failed to delete task.");
      }

      fetchTasks();
    } catch {
      setTaskStatus("error");
    }
  }

  useEffect(() => {
    fetchTasks();
  }, []);

  useEffect(() => {
    let shouldReconnect = true;

    function connect() {
      setStatus("connecting");

      const socket = new WebSocket(wsUrl);
      socketRef.current = socket;

      socket.addEventListener("open", () => setStatus("connected"));
      socket.addEventListener("close", () => {
        setStatus("disconnected");
        setIsStreaming(false);

        if (shouldReconnect) {
          reconnectTimeoutRef.current = window.setTimeout(connect, 1000);
        }
      });
      socket.addEventListener("error", () => setStatus("error"));

      socket.addEventListener("message", (event) => {
        const payload = JSON.parse(event.data);

        if (payload.type === "start") {
          setIsStreaming(true);
          setMessages((current) => [...current, { role: "assistant", content: "" }]);
        }

        if (payload.type === "chunk") {
          setMessages((current) => {
            const next = [...current];
            const last = next[next.length - 1];

            if (last?.role === "assistant") {
              next[next.length - 1] = {
                ...last,
                content: last.content + payload.content
              };
            }

            return next;
          });
        }

        if (payload.type === "tasks_changed") {
          fetchTasks();
        }

        if (payload.type === "end") {
          setIsStreaming(false);
        }

        if (payload.type === "error") {
          setIsStreaming(false);
          setMessages((current) => [
            ...current,
            { role: "system", content: payload.content || "Something went wrong." }
          ]);
        }
      });
    }

    connect();

    return () => {
      shouldReconnect = false;
      window.clearTimeout(reconnectTimeoutRef.current);
      socketRef.current?.close();
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  function sendMessage(event) {
    event.preventDefault();

    const message = input.trim();

    if (!message || !socketRef.current || socketRef.current.readyState !== WebSocket.OPEN) {
      return;
    }

    setMessages((current) => [...current, { role: "user", content: message }]);
    socketRef.current.send(JSON.stringify({ message, user_id: "web-user" }));
    setInput("");
  }

  function renderTaskActions(task) {
    return (
      <div className="task-actions">
        {task.status !== "completed" ? (
          <button className="done-button" onClick={() => markComplete(task)} type="button">
            Done
          </button>
        ) : null}
        <button className="delete-button" onClick={() => deleteTask(task)} type="button">
          Delete
        </button>
      </div>
    );
  }

  return (
    <main className="app-shell">
      <section className="chat-panel" aria-label="Chat">
        <header className="panel-header">
          <div>
            <h1>Chat</h1>
            <p>Ask questions or manage tasks in natural language.</p>
          </div>
          <span className={`status status-${status}`}>{status}</span>
        </header>

        <div className="messages">
          {messages.length === 0 ? (
            <div className="empty-state">
              <h2>Start a conversation</h2>
              <p>Try “create a task to prepare system design notes”.</p>
            </div>
          ) : (
            messages.map((message, index) => (
              <article className={`message ${message.role}`} key={`${message.role}-${index}`}>
                <span>{message.role}</span>
                <p>
                  {message.content || message.role !== "assistant" ? (
                    message.content
                  ) : (
                    <span className="typing-dots" aria-label="Assistant is responding">
                      <i />
                      <i />
                      <i />
                    </span>
                  )}
                </p>
              </article>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        <form className="composer" onSubmit={sendMessage}>
          <textarea
            aria-label="Message"
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                sendMessage(event);
              }
            }}
            placeholder="Type a message or task command..."
            rows="2"
            value={input}
          />
          <button disabled={!canSend} type="submit">
            Send
          </button>
        </form>
      </section>

      <section className="todo-panel" aria-label="Todo dashboard">
        <header className="panel-header">
          <div>
            <h1>Todo Agent</h1>
            <p>
              {pendingCount} pending · {tasks.length} total
            </p>
          </div>
          <div className="todo-toolbar">
            <div className="view-toggle" aria-label="Task view">
              <button className={taskView === "grid" ? "active" : ""} onClick={() => setTaskView("grid")} type="button">
                Grid
              </button>
              <button className={taskView === "table" ? "active" : ""} onClick={() => setTaskView("table")} type="button">
                Table
              </button>
            </div>
            <button className="refresh-button" onClick={fetchTasks} type="button">
              Refresh
            </button>
          </div>
        </header>

        <div className={`task-list view-${taskView}`}>
          {taskStatus === "error" ? <p className="task-note">Task service unavailable.</p> : null}

          {taskStatus !== "error" && tasks.length === 0 ? <p className="task-note">No tasks yet.</p> : null}

          {taskStatus !== "error" && tasks.length > 0 && taskView === "grid" ? (
            tasks.map((task) => (
              <article className={`task-item task-${task.status}`} key={task.id}>
                <div>
                  <span>{task.status}</span>
                  <h2>{task.title}</h2>
                  <p className="task-id">ID: {task.id}</p>
                  {task.due_date ? <p>Due {task.due_date}</p> : null}
                </div>
                {renderTaskActions(task)}
              </article>
            ))
          ) : null}

          {taskStatus !== "error" && tasks.length > 0 && taskView === "table" ? (
            <div className="task-table-wrap">
              <table className="task-table">
                <thead>
                  <tr>
                    <th>Task</th>
                    <th>Status</th>
                    <th>Due</th>
                    <th>ID</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {tasks.map((task) => (
                    <tr className={`task-${task.status}`} key={task.id}>
                      <td>{task.title}</td>
                      <td>{task.status}</td>
                      <td>{task.due_date || "—"}</td>
                      <td className="task-id">{task.id}</td>
                      <td>{renderTaskActions(task)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
