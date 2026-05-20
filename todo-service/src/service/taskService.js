import { toTaskResponse, validateCreateTask, validateStatus } from "../model/task.js";

export class TaskService {
  constructor(taskRepository) {
    this.taskRepository = taskRepository;
  }

  async createTask(input, requestHash) {
    const validation = validateCreateTask(input);

    if (!validation.ok) {
      const error = new Error(validation.error);
      error.status = 400;
      throw error;
    }

    const existing = await this.taskRepository.findByRequestHash(requestHash);

    if (existing) {
      return {
        duplicate: true,
        task: toTaskResponse(existing)
      };
    }

    try {
      const task = await this.taskRepository.create(validation.value, requestHash);
      return {
        duplicate: false,
        task: toTaskResponse(task)
      };
    } catch (error) {
      if (error?.code === 11000) {
        const duplicate = await this.taskRepository.findByRequestHash(requestHash);

        if (duplicate) {
          return {
            duplicate: true,
            task: toTaskResponse(duplicate)
          };
        }
      }

      throw error;
    }
  }

  async listTasks(filters = {}) {
    const statusValidation = filters.status === undefined ? { ok: true } : validateStatus(filters.status);

    if (!statusValidation.ok) {
      const error = new Error(statusValidation.error);
      error.status = 400;
      throw error;
    }

    const tasks = await this.taskRepository.list(statusValidation.value ? { status: statusValidation.value } : {});
    return {
      tasks: tasks.map(toTaskResponse)
    };
  }

  async updateTaskStatus(id, status) {
    const validation = validateStatus(status);

    if (!validation.ok) {
      const error = new Error(validation.error);
      error.status = 400;
      throw error;
    }

    const task = await this.taskRepository.updateStatus(id, validation.value);

    if (!task) {
      const error = new Error("Task not found.");
      error.status = 404;
      throw error;
    }

    return {
      task: toTaskResponse(task)
    };
  }

  async deleteTask(id) {
    const task = await this.taskRepository.delete(id);

    if (!task) {
      const error = new Error("Task not found.");
      error.status = 404;
      throw error;
    }

    return {
      task: toTaskResponse(task)
    };
  }
}
