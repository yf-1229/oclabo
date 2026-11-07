import { taskInput, taskPatch, type TaskInput, type TaskPatch } from "../validation";

export function parseTaskInput(data: unknown) {
  return taskInput.safeParse(data);
}

export function parseTaskPatch(data: unknown) {
  return taskPatch.safeParse(data);
}

export type { TaskInput, TaskPatch };
