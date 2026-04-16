import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const wsUrl = import.meta.env.VITE_WS_URL || "ws://localhost:3001";

function App() {
  const socketRef = useRef(null);
  const bottomRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState("connecting");
  const [isStreaming, setIsStreaming] = useState(false);

  const canSend = useMemo(() => input.trim().length > 0 && status === "connected" && !isStreaming, [
    input,
    isStreaming,
    status
  ]);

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
    socketRef.current.send(JSON.stringify({ message }));
    setInput("");
  }

  return (
    <main className="app-shell">
      <section className="chat-panel" aria-label="Chat">
        <header className="top-bar">
          <div>
            <h1>Local LLM Chat</h1>
            <p>Gemma via llama.cpp</p>
          </div>
          <span className={`status status-${status}`}>{status}</span>
        </header>

        <div className="messages">
          {messages.length === 0 ? (
            <div className="empty-state">
              <h2>Start a conversation</h2>
              <p>Ask your local model anything.</p>
            </div>
          ) : (
            messages.map((message, index) => (
              <article className={`message ${message.role}`} key={`${message.role}-${index}`}>
                <span>{message.role}</span>
                <p>{message.content || (message.role === "assistant" ? "..." : "")}</p>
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
            placeholder="Type your message..."
            rows="2"
            value={input}
          />
          <button disabled={!canSend} type="submit">
            Send
          </button>
        </form>
      </section>
    </main>
  );
}

createRoot(document.getElementById("root")).render(<App />);
