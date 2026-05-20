import cors from "cors";
import express from "express";
import { MongoClient } from "mongodb";
import { createTaskRouter } from "./api/taskRoutes.js";
import { TaskRepository } from "./repository/taskRepository.js";
import { TaskService } from "./service/taskService.js";

const port = Number(process.env.PORT || 3002);
const mongoUri = process.env.MONGODB_URI || "mongodb://localhost:27017";
const mongoDatabase = process.env.MONGODB_DATABASE || "agent_todos";

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok" });
});

function errorHandler(error, _req, res, _next) {
  console.error("todo_service_error", {
    message: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined
  });

  res.status(error.status || 500).json({
    error: error instanceof Error ? error.message : "Unknown error"
  });
}

async function start() {
  const mongoClient = new MongoClient(mongoUri);
  await mongoClient.connect();

  const repository = new TaskRepository(mongoClient.db(mongoDatabase));
  await repository.ensureIndexes();

  const taskService = new TaskService(repository);
  app.use(createTaskRouter(taskService));
  app.use(errorHandler);

  app.listen(port, () => {
    console.log(`Todo service listening on http://localhost:${port}`);
    console.log(`Using MongoDB database: ${mongoDatabase}`);
  });

  process.on("SIGTERM", async () => {
    await mongoClient.close();
    process.exit(0);
  });
}

start().catch((error) => {
  console.error("failed_to_start_todo_service", error);
  process.exit(1);
});
