import type { TFile, Vault } from "obsidian";
import { filenameAt } from "../../../../shared/lib/note-path";
import { taskNoteMarkdown, TASK_CREATE_COPY, type CreatedNote } from "../../model/task-create";
import { TaskEditError } from "../../model/task-edit";
import type { EditTaskSessionsReceipt } from "../../model/task-rename";
import { EDIT_SESSIONS_COPY } from "../../model/task-rename/edit-sessions.constants";
import { isSessionFilenameOccupied } from "../create-task/session-filename";
import { confirmSessionOnDisk } from "../create-task/session-receipt";
import { removeSessionScratch, writeSessionNote } from "../create-task/write-session-note";
import { verifyTaskNote } from "../task-note-id";

const { occupiedPath } = TASK_CREATE_COPY;
const { changed } = EDIT_SESSIONS_COPY;

async function assertTaskDestination(vault: Vault, projectFolder: string, path: string, excludePath?: string) {
  if (await isSessionFilenameOccupied(vault, projectFolder, filenameAt(path), excludePath))
    throw new TaskEditError(occupiedPath);
}

export async function prepareSessionFiles(
  vault: Vault, projectFolder: string, plan: EditTaskSessionsReceipt, original: TFile,
  createdPaths: Set<string>, verifySource: () => Promise<void>,
) {
  const { notes, taskPath } = plan;
  const verifyTarget = (path: string, excludePath?: string) =>
    assertTaskDestination(vault, projectFolder, path, excludePath);

  await verifyTarget(taskPath, original.path);
  for (const note of notes) {
    const { id, path } = note;
    if (createdPaths.has(path)) {
      if (!await confirmSessionOnDisk(vault, note)) throw new TaskEditError(changed);
      await removeSessionScratch(vault, id);
    } else await verifyTarget(path);
  }

  for (const note of notes) {
    const { id, path } = note;
    if (createdPaths.has(path)) continue;
    await writeSessionNote(vault, note, taskNoteMarkdown(id, true), async () => {
      await verifyTarget(path);
      await verifySource();
    });
    createdPaths.add(path);
  }

  async function verifyAdditional({ path, id }: CreatedNote) {
    const result = await verifyTaskNote(vault, path, id, changed);
    if (!result.properties?.isRecurring) throw new TaskEditError(changed);
    await verifyTarget(path, path);
    return result.assertUnchanged;
  }

  const checks = await Promise.all(notes.map(verifyAdditional));
  await verifySource();
  return {
    assertFiles: () => checks.forEach((verify) => verify()),
    async verifyDestinations() {
      await verifyTarget(taskPath, original.path);
      for (const { path } of notes) await verifyTarget(path, path);
    },
  };
}
