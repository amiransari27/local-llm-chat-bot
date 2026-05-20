import { Router } from "express";

export function createTaskRouter(taskService) {
  const router = Router();

  router.post("/tasks", async (req, res, next) => {
    try {
      const result = await taskService.createTask(req.body, req.header("Idempotency-Key"));
      res.status(result.duplicate ? 200 : 201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.get("/tasks", async (req, res, next) => {
    try {
      const result = await taskService.listTasks({ status: req.query.status });
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.patch("/tasks/:id", async (req, res, next) => {
    try {
      const result = await taskService.updateTaskStatus(req.params.id, req.body?.status);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/tasks/:id", async (req, res, next) => {
    try {
      const result = await taskService.deleteTask(req.params.id);
      res.json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
