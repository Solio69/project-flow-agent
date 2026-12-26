import { EMPTY_STRING } from "../../../../shared/lib";
import { MARKDOWN_EXTENSION, MARKDOWN_EXTENSION_PATTERN } from "../../../../shared/lib/note-path";
import { TASK_ID_FIELD, TASK_ID_PREFIX } from "../current-tasks.constants";
import { FRONTMATTER_DELIMITER } from "../parse-current-tasks.constants";
import {
  assertFreeTaskGap, assertWritableGroup, findTaskGroup, formatTaskLink, markdownEndBoundary, PRESERVED_LINE_ENDING,
  readEditableList, rowPartIndex, SECTION_GAP_OPTIONS, TaskEditError, type EditableTask, type TaskRow,
} from "../task-edit";
import { isTodayGroup } from "../task-group";
import type { CurrentTaskGroup } from "../types";
import {
  DEFAULT_LINE_ENDING, FILENAME_DOT, GENERATED_COMPLETION_SUFFIX, INVALID_TITLE_CHARACTERS, SESSION_TITLE_SUFFIX,
  NEW_TASK_ROW_PREFIX, RESERVED_FILENAME, TASK_CREATE_COPY,
  TASK_RECURRING_FIELD, TASK_TITLE_LIMIT, UUID_SEPARATOR, YAML_PROPERTY_SEPARATOR,
} from "./constants";

const { emptyTitle, invalidTitle, titleTooLong, projectMissing, partial, partialSessions } = TASK_CREATE_COPY;

export type CreatedNote = { path: string; id: string };
export type CreatedSessionsReceipt = {
  title: string;
  projectPath: string;
  count: number;
  notes: CreatedNote[];
  createdCount: number;
  linkedCount: number;
  linkedPaths: string[];
};
export type CreatedTaskReceipt = CreatedNote & { sessions?: CreatedSessionsReceipt };
export type CreateTaskRequest = {
  title: string;
  projectPath: string;
  pending?: CreatedTaskReceipt;
  afterTask?: EditableTask;
  sessionCount?: number;
};
export type CreateTaskResult = { ok: true; taskPath: string } | { ok: false; message: string; pending?: CreatedTaskReceipt };
export type CreateTask = (request: CreateTaskRequest) => Promise<CreateTaskResult>;

export class PartialTaskCreation extends TaskEditError {
  constructor(readonly receipt: CreatedTaskReceipt, cause: string) {
    const { path, sessions } = receipt;
    super(sessions
      ? partialSessions(sessions.createdCount, sessions.linkedCount, sessions.count, cause)
      : partial(path, cause));
  }
}

export function sessionBaseTitle(title: string) {
  const name = title.trim().replace(MARKDOWN_EXTENSION_PATTERN, EMPTY_STRING);
  const numbered = name.replace(GENERATED_COMPLETION_SUFFIX, EMPTY_STRING);
  if (!SESSION_TITLE_SUFFIX.test(numbered)) return name;
  return numbered.replace(SESSION_TITLE_SUFFIX, EMPTY_STRING).trimEnd();
}

export function taskTitleLength(title: string) {
  return title.trim().replace(MARKDOWN_EXTENSION_PATTERN, EMPTY_STRING).length;
}

export function taskFilename(title: string): string {
  const normalized = title.trim();
  if (!normalized) throw new TaskEditError(emptyTitle);
  if (taskTitleLength(normalized) > TASK_TITLE_LIMIT) throw new TaskEditError(titleTooLong);

  const isInvalid = normalized.startsWith(FILENAME_DOT) || normalized.endsWith(FILENAME_DOT) ||
    MARKDOWN_EXTENSION_PATTERN.test(normalized) || INVALID_TITLE_CHARACTERS.test(normalized) ||
    RESERVED_FILENAME.test(normalized);
  if (isInvalid) throw new TaskEditError(invalidTitle);
  return `${normalized}${MARKDOWN_EXTENSION}`;
}

export function newTaskNote(isRecurring = false) {
  const id = `${TASK_ID_PREFIX}${globalThis.crypto.randomUUID().replaceAll(UUID_SEPARATOR, EMPTY_STRING)}`;
  return { id, markdown: taskNoteMarkdown(id, isRecurring) };
}

export function taskNoteMarkdown(id: string, isRecurring: boolean) {
  const property = `${TASK_ID_FIELD}${YAML_PROPERTY_SEPARATOR}${id}`;
  const recurring = isRecurring ? [`${TASK_RECURRING_FIELD}${YAML_PROPERTY_SEPARATOR}${isRecurring}`] : [];
  return [FRONTMATTER_DELIMITER, property, ...recurring, FRONTMATTER_DELIMITER, EMPTY_STRING].join(DEFAULT_LINE_ENDING);
}

export function appendProjectTask(markdown: string, headingLine: number, path: string) {
  return appendProjectTasks(markdown, headingLine, [path]);
}

export function appendProjectTasks(markdown: string, headingLine: number, paths: readonly string[]) {
  const { groups, diagnostics } = readEditableList(markdown);
  const group = groups.find(({ line }) => line === headingLine);
  if (!group || isTodayGroup(group)) throw new TaskEditError(projectMissing);
  assertWritableGroup(group, diagnostics);

  const { tasks } = group;
  let anchor = headingLine;
  for (const { line, completed } of tasks) {
    if (!completed) anchor = line;
  }
  return insertTaskRows(markdown, group, anchor, paths);
}

export function insertCopyAfterTask(markdown: string, task: TaskRow, path: string) {
  return insertTasksAfterTask(markdown, task, [path]);
}

export function insertTasksAfterTask(markdown: string, task: TaskRow, paths: readonly string[]) {
  const { groups, diagnostics } = readEditableList(markdown);
  const group = findTaskGroup(groups, task);
  assertWritableGroup(group, diagnostics);
  const { line } = task;
  return insertTaskRows(markdown, group, line, paths);
}

export function prependProjectTasks(markdown: string, headingLine: number, paths: readonly string[]) {
  const { groups, diagnostics } = readEditableList(markdown);
  const group = groups.find(({ line }) => line === headingLine);
  if (!group || isTodayGroup(group)) throw new TaskEditError(projectMissing);
  assertWritableGroup(group, diagnostics);
  return insertTaskRows(markdown, group, headingLine, paths);
}

function insertTaskRows(markdown: string, group: CurrentTaskGroup, anchor: number, paths: readonly string[]) {
  const parts = markdown.split(PRESERVED_LINE_ENDING);
  const { tasks, nextHeadingLine = markdownEndBoundary(parts) } = group;
  const next = tasks.find(({ line }) => line > anchor);
  assertFreeTaskGap(parts, anchor, next?.line ?? nextHeadingLine, next ? undefined : SECTION_GAP_OPTIONS);

  const index = rowPartIndex(anchor) + 1;
  const lineEnding = parts[index] ?? parts[index - 2] ?? DEFAULT_LINE_ENDING;
  const rows = paths.flatMap((path) => [lineEnding, `${NEW_TASK_ROW_PREFIX}${formatTaskLink(path)}`]);
  return `${parts.slice(0, index).join(EMPTY_STRING)}${rows.join(EMPTY_STRING)}${parts.slice(index).join(EMPTY_STRING)}`;
}
