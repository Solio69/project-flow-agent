import type { App, TFile, Vault } from "obsidian";
import { resolveLink } from "../../../../shared/api/obsidian";
import { filenameAt, noteName, vaultParentPath } from "../../../../shared/lib/note-path";
import {
  PartialTaskCreation, TASK_CREATE_COPY, type CreatedNote, type CreatedSessionsReceipt, type CreatedTaskReceipt,
} from "../../model/task-create";
import { GENERATED_SESSION_ID } from "../../model/task-create/constants";
import { readEditableList, TaskEditError } from "../../model/task-edit";
import { taskPropertiesFromMarkdown } from "../task-note-id";
import { isSessionFilename } from "./session-filename";
import { createTaskReferenceMatcher } from "./task-reference";

const { failed, retryChanged } = TASK_CREATE_COPY;

export function verifyReceipt(
  { id, path, sessions }: CreatedTaskReceipt, projectPath: string, inboxPath: string, title: string, count: number,
) {
  if (!sessions) throw new TaskEditError(retryChanged);
  const { notes, linkedCount, linkedPaths } = sessions;
  const [first] = notes;
  const isSameRequest = sessions.count === count && sessions.title === title && sessions.projectPath === projectPath;
  const isSameFirstFile = first?.id === id && first.path === path;
  if (!isSameRequest || !isSameFirstFile || notes.length > count) throw new TaskEditError(retryChanged);

  const ids = new Set<string>();
  const paths = new Set<string>();
  for (const note of notes) {
    const isValidPath = vaultParentPath(note.path) === inboxPath && isSessionFilename(title, filenameAt(note.path));
    const isDuplicate = paths.has(note.path) || ids.has(note.id);
    if (isDuplicate || !isValidPath || !GENERATED_SESSION_ID.test(note.id)) throw new TaskEditError(retryChanged);
    ids.add(note.id);
    paths.add(note.path);
  }

  const isProgressValid = Number.isSafeInteger(linkedCount) && linkedCount >= 0 && linkedCount <= linkedPaths.length;
  const isSelectionValid = new Set(linkedPaths).size === linkedPaths.length && linkedPaths.every((path) => paths.has(path));
  if (!isProgressValid || !isSelectionValid) throw new TaskEditError(retryChanged);
  return sessions;
}

export function inspectReferences(app: App, sourcePath: string, projectPath: string, title: string, markdown: string, notes: readonly CreatedNote[]) {
  const { groups } = readEditableList(markdown);
  const linkedPaths = new Set<string>();
  let isConflicting = false;
  for (const { path } of notes) {
    const match = createTaskReferenceMatcher(app, sourcePath, path, noteName(path));
    const references = groups.flatMap((group) => group.tasks.filter(match).map((task) => ({ group, task })));
    const [reference, duplicate] = references;
    if (!reference) continue;
    const { group, task } = reference;
    const project = group.link ? resolveLink(app, sourcePath, group.link).file : undefined;
    const file = task.link ? resolveLink(app, sourcePath, task.link).file : undefined;
    const isExpectedProject = project?.path === projectPath;
    const isExpectedTask = file?.path === path && isSessionFilename(title, filenameAt(path)) && !task.completed;
    if (!duplicate && isExpectedProject && isExpectedTask) linkedPaths.add(path);
    else isConflicting = true;
  }
  return { linkedPaths, isConflicting };
}

export async function confirmSessionOnDisk(vault: Vault, { path, id }: CreatedNote) {
  const markdown = await vault.adapter.read(path).catch(() => undefined);
  const properties = markdown === undefined ? undefined : taskPropertiesFromMarkdown(markdown);
  return properties?.id === id && properties.isRecurring === true;
}

type SessionBatch = Pick<CreatedSessionsReceipt, "title" | "projectPath" | "count" | "notes">;

export async function partialSessionCreation(
  app: App, source: TFile, assertCurrent: () => void, batch: SessionBatch, confirmedPaths: Set<string>, error: unknown,
) {
  const { vault } = app;
  const { title, projectPath, notes } = batch;
  const [first] = notes;
  if (!first) throw error;
  const progress = await Promise.all(notes.map(async (note) => await confirmSessionOnDisk(vault, note) ? note : undefined));
  const confirmed = progress.filter((note): note is CreatedNote => note !== undefined);
  let linkedCount = confirmed.filter(({ path }) => confirmedPaths.has(path)).length;
  try {
    const current = await vault.read(source);
    assertCurrent();
    const { linkedPaths } = inspectReferences(app, source.path, projectPath, title, current, confirmed);
    linkedCount = linkedPaths.size;
    linkedPaths.forEach((path) => confirmedPaths.add(path));
  } catch {
    //TODO: Если источник изменился, сохраняем последнюю подтверждённую часть пакета.
  }
  const cause = error instanceof TaskEditError ? error.message : failed;
  const sessions = { ...batch, createdCount: confirmed.length, linkedCount, linkedPaths: [...confirmedPaths] };
  return new PartialTaskCreation({ ...first, sessions }, cause);
}
