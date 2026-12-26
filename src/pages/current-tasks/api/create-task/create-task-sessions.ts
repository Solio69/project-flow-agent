import type { App, Vault } from "obsidian";
import { filenameAt, noteName, VAULT_PATH_SEPARATOR, vaultParentPath } from "../../../../shared/lib/note-path";
import type { TasksSnapshot } from "../../model/linked-tasks";
import {
  appendProjectTasks, MIN_SESSION_COUNT, newTaskNote, sessionBaseTitle, taskFilename, TASK_CREATE_COPY,
  type CreatedNote, type CreateTaskRequest,
} from "../../model/task-create";
import { confirmSessionOnDisk, inspectReferences, partialSessionCreation, verifyReceipt } from "./session-receipt";
import { TASK_EDIT_COPY, TaskEditError } from "../../model/task-edit";
import { resolveProjectInbox } from "../resolve-project-folder";
import { verifyTaskNote } from "../task-note-id";
import { chooseSessionFilename, isSessionFilenameOccupied } from "./session-filename";
import { createTaskReferenceMatcher } from "./task-reference";
import { removeSessionScratch, writeSessionNote } from "./write-session-note";

const { invalidSessionCount, occupiedPath, projectMissing, retryChanged } = TASK_CREATE_COPY;
const { conflict, duplicateTask } = TASK_EDIT_COPY;

async function verifySession(vault: Vault, { path, id }: CreatedNote) {
  const verified = await verifyTaskNote(vault, path, id, retryChanged);
  if (!verified.properties?.isRecurring) throw new TaskEditError(retryChanged);
  return verified;
}

async function verifySessionFiles(vault: Vault, projectFolder: string, notes: readonly CreatedNote[]) {
  const assertions = [];
  for (const note of notes) {
    const { path } = note;
    const { assertUnchanged } = await verifySession(vault, note);
    if (await isSessionFilenameOccupied(vault, projectFolder, filenameAt(path), path)) throw new TaskEditError(occupiedPath);
    assertions.push(assertUnchanged);
  }
  return assertions;
}

export async function createTaskSessions(app: App, snapshot: TasksSnapshot, request: CreateTaskRequest, count: number) {
  if (!Number.isSafeInteger(count) || count < MIN_SESSION_COUNT || request.afterTask)
    throw new TaskEditError(invalidSessionCount);
  const { vault } = app;
  const { sourcePath, sourceMarkdown } = snapshot;
  const { title, projectPath, pending } = request;
  const label = sessionBaseTitle(title);
  taskFilename(label);
  const parent = vaultParentPath(projectPath);
  if (!parent) throw new TaskEditError(projectMissing);
  const { inboxPath, project, source, assertCurrent } = resolveProjectInbox(app, snapshot, projectPath);
  const previous = pending && verifyReceipt(pending, projectPath, inboxPath, label, count);
  const notes = previous?.notes.slice() ?? [];
  const confirmedLinkedPaths = new Set(previous?.linkedPaths);

  const assertSource = async () => {
    if (await vault.read(source) !== sourceMarkdown) throw new TaskEditError(conflict);
    assertCurrent();
  };
  const reservedFilenames = new Set(notes.map(({ path }) => filenameAt(path)));
  try {
    const assertPreviousFiles = await verifySessionFiles(vault, parent, notes);
    for (const { id } of notes) await removeSessionScratch(vault, id);
    await assertSource();
    assertPreviousFiles.forEach((assertUnchanged) => assertUnchanged());
    const { linkedPaths, isConflicting } = inspectReferences(app, sourcePath, projectPath, label, sourceMarkdown, notes);
    if (isConflicting) throw new TaskEditError(duplicateTask);
    if ([...confirmedLinkedPaths].some((path) => !linkedPaths.has(path)))
      throw new TaskEditError(retryChanged);
    linkedPaths.forEach((path) => confirmedLinkedPaths.add(path));
    if (linkedPaths.size === count) return notes[0].path;
    appendProjectTasks(sourceMarkdown, project.line, []);

    while (notes.length < count) {
      const filename = await chooseSessionFilename(vault, parent, label, { reservedFilenames });
      const path = `${inboxPath}${VAULT_PATH_SEPARATOR}${filename}`;
      reservedFilenames.add(filename);
      const matches = createTaskReferenceMatcher(app, sourcePath, path, noteName(path));
      if (snapshot.groups.some(({ tasks }) => tasks.some(matches))) continue;
      const { id, markdown } = newTaskNote(true);
      const note = { path, id };
      try {
        await writeSessionNote(vault, note, markdown, async () => {
          const isOccupied = await isSessionFilenameOccupied(vault, parent, filename);
          await assertSource();
          if (isOccupied || vault.getAbstractFileByPath(path)) throw new TaskEditError(occupiedPath);
        });
      } catch (error) {
        if (await confirmSessionOnDisk(vault, note)) notes.push(note);
        throw error;
      }
      notes.push(note);
      await verifySession(vault, note);
    }

    const assertFiles = await verifySessionFiles(vault, parent, notes);
    const missing = notes.filter(({ path }) => !linkedPaths.has(path));
    const next = appendProjectTasks(sourceMarkdown, project.line, missing.map(({ path }) => path));
    const saved = await vault.process(source, (current) => {
      assertCurrent();
      assertFiles.forEach((assertUnchanged) => assertUnchanged());
      if (current === next) return current;
      if (current !== sourceMarkdown) throw new TaskEditError(conflict);
      return next;
    });
    if (saved !== next) throw new TaskEditError(conflict);
    notes.forEach(({ path }) => confirmedLinkedPaths.add(path));
    const verified = await Promise.all(notes.map((note) => verifySession(vault, note)));
    const current = await vault.read(source);
    assertCurrent();
    verified.forEach(({ assertUnchanged }) => assertUnchanged());
    if (current !== next) throw new TaskEditError(conflict);
    return notes[0].path;
  } catch (error) {
    const batch = { title: label, projectPath, count, notes };
    throw await partialSessionCreation(app, source, assertCurrent, batch, confirmedLinkedPaths, error);
  }
}
