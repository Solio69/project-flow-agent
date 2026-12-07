import { EMPTY_STRING } from "../../../../shared/lib";
import { TASK_PATTERN, UNCHECKED_MARK } from "../parse-current-tasks.constants";
import {
  arrangeTaskRows, assertWritableGroup, findTaskGroup, PRESERVED_LINE_ENDING, readEditableList,
  rowPartIndex, TASK_EDIT_COPY, TaskEditError, type EditableTask, type TaskRow,
} from "../task-edit";
import { isTodayGroup } from "../task-group";
import { moveTaskRow } from "../task-move";
import type { TaskCompletionState } from "../types";
import { CHECKBOX_START, CHECKED_MARK } from "./constants";

const { conflict } = TASK_EDIT_COPY;

export type SetCompleted = (task: EditableTask, completed: boolean) => Promise<void>;

export function partitionTasksByCompletion<T extends TaskCompletionState>(tasks: readonly T[]) {
  const active: T[] = [];
  const completed: T[] = [];

  for (const task of tasks) {
    const destination = task.completed ? completed : active;
    destination.push(task);
  }

  return { active, completed };
}

export function updateCompletionMark(markdown: string, target: TaskRow, completed: boolean) {
  const { line } = target;
  const { groups, diagnostics } = readEditableList(markdown);
  const group = findTaskGroup(groups, target);
  assertWritableGroup(group, diagnostics);
  const { tasks } = group;

  const parts = markdown.split(PRESERVED_LINE_ENDING);
  const rowIndex = rowPartIndex(line);
  const row = parts[rowIndex];
  const updatedRow = markRow(row, completed);
  if (updatedRow === row) return markdown;

  const otherTasks = tasks.filter((task) => task.line !== line);
  const { active, completed: done } = partitionTasksByCompletion(otherTasks);
  const orderedLines = [...active, target, ...done].map((task) => task.line);
  parts[rowIndex] = updatedRow;
  return arrangeTaskRows(parts, group, orderedLines);
}

export function completeTodayRow(markdown: string, task: TaskRow, projectHeading: number) {
  const { groups } = readEditableList(markdown);
  const origin = findTaskGroup(groups, task);
  const project = groups.find(({ line }) => line === projectHeading);
  if (!isTodayGroup(origin) || !project || isTodayGroup(project)) throw new TaskEditError(conflict);

  const { tasks } = project;
  const firstCompleted = tasks.findIndex(({ completed }) => completed);
  const insertionIndex = firstCompleted === -1 ? tasks.length : firstCompleted;
  const afterLine = tasks[insertionIndex - 1]?.line ?? projectHeading;
  const parts = markdown.split(PRESERVED_LINE_ENDING);
  const rowIndex = rowPartIndex(task.line);
  parts[rowIndex] = markRow(parts[rowIndex], true);
  return moveTaskRow(parts.join(EMPTY_STRING), task, { headingLine: projectHeading, afterLine }, { allowCompleted: true });
}

function markRow(row: string, completed: boolean) {
  const match = row && TASK_PATTERN.exec(row.trimEnd());
  if (!match) throw new TaskEditError(conflict);

  const [, previousMark] = match;
  if ((previousMark !== UNCHECKED_MARK) === completed) return row;
  const markIndex = row.indexOf(CHECKBOX_START) + CHECKBOX_START.length;
  const mark = completed ? CHECKED_MARK : UNCHECKED_MARK;
  return `${row.slice(0, markIndex)}${mark}${row.slice(markIndex + mark.length)}`;
}
