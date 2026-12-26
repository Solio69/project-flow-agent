import type { App } from "obsidian";
import type { TasksSnapshot } from "../model/linked-tasks";
import { reorderProjectSections } from "../model/project-reorder";
import { TASK_EDIT_COPY, TaskEditError } from "../model/task-edit";
import { assertCurrentSource, requireSource } from "./source-note";

const { conflict } = TASK_EDIT_COPY;

export async function reorderProjects(app: App, snapshot: TasksSnapshot, sourceLine: number, destinationLine: number) {
  const { sourcePath, sourceMarkdown, groups } = snapshot;
  const source = requireSource(app, sourcePath);
  const next = reorderProjectSections(sourceMarkdown, groups, sourceLine, destinationLine);
  if (next === sourceMarkdown) return;
  const saved = await app.vault.process(source, (current) => {
    assertCurrentSource(app, source, sourcePath);
    if (current !== sourceMarkdown) throw new TaskEditError(conflict);
    return next;
  });
  if (saved !== next) throw new TaskEditError(conflict);
}
