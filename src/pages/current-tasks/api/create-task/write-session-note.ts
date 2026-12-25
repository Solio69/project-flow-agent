import { FileSystemAdapter, type Vault } from "obsidian";
import { MARKDOWN_EXTENSION } from "../../../../shared/lib/note-path";
import { taskNoteMarkdown, TASK_CREATE_COPY, type CreatedNote } from "../../model/task-create";
import { SESSION_SCRATCH_PREFIX } from "../../model/task-create/constants";
import { TaskEditError } from "../../model/task-edit";

const { failed, occupiedPath, sessionScratchFailed } = TASK_CREATE_COPY;

function sessionScratchPath(id: string) {
  return `${SESSION_SCRATCH_PREFIX}${id}${MARKDOWN_EXTENSION}`;
}

export async function removeSessionScratch({ adapter }: Vault, id: string) {
  const scratch = sessionScratchPath(id);
  if (!await adapter.exists(scratch, false)) return;
  if (await adapter.read(scratch) !== taskNoteMarkdown(id, true)) throw new TaskEditError(sessionScratchFailed(scratch));
  try {
    await adapter.remove(scratch);
  } catch {
    if (await adapter.exists(scratch, false)) throw new TaskEditError(sessionScratchFailed(scratch));
  }
}

export async function writeSessionNote(
  vault: Vault, { id, path }: CreatedNote, markdown: string, verifyTarget: () => Promise<void>,
) {
  const { adapter } = vault;
  if (!(adapter instanceof FileSystemAdapter)) throw new TaskEditError(failed);
  const scratch = sessionScratchPath(id);
  if (await adapter.exists(scratch, false)) throw new TaskEditError(occupiedPath);
  try {
    await adapter.write(scratch, markdown);
    await verifyTarget();
    if (await adapter.read(scratch) !== markdown) throw new TaskEditError(sessionScratchFailed(scratch));
    //TODO: FileSystemAdapter.copy создаёт назначение с COPYFILE_EXCL.
    await adapter.copy(scratch, path);
  } finally {
    await removeSessionScratch(vault, id);
  }
}
