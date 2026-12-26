import { FileSystemAdapter, type Vault } from "obsidian";
import { EMPTY_STRING } from "../../../shared/lib";
import { filenameAt, MARKDOWN_EXTENSION, MARKDOWN_EXTENSION_PATTERN } from "../../../shared/lib/note-path";
import { MARKDOWN_BOM } from "../model/parse-current-tasks.constants";
import { TASK_ARCHIVE_COPY } from "../model/task-archive";
import { TASK_EDIT_COPY, TaskEditError } from "../model/task-edit";
import { fitFilename } from "./fit-filename";
import { TRASH_STAGING_PREFIX } from "./constants";

const { trashUnavailable, trashRestoreFailed, trashStateUnknown } = TASK_ARCHIVE_COPY;
const { taskChanged } = TASK_EDIT_COPY;

function stagingPath(adapter: FileSystemAdapter, original: string) {
  const name = filenameAt(original);
  const extension = name.match(MARKDOWN_EXTENSION_PATTERN)?.[0] ?? MARKDOWN_EXTENSION;
  const stem = name.replace(MARKDOWN_EXTENSION_PATTERN, EMPTY_STRING);
  const prefix = `${TRASH_STAGING_PREFIX}${globalThis.crypto.randomUUID()}-`;
  const path = fitFilename(adapter, EMPTY_STRING, stem, extension, prefix);
  if (!path) throw new TaskEditError(trashUnavailable);
  return path;
}

export async function trashSystem(
  { adapter }: Vault, path: string, markdown: string,
  assertUnchanged: () => void, verifyRecords: () => Promise<() => void>,
) {
  if (!(adapter instanceof FileSystemAdapter)) throw new TaskEditError(trashUnavailable);
  const staged = stagingPath(adapter, path);
  const stagedExists = () => adapter.exists(staged, false);

  if (await stagedExists()) throw new TaskEditError(taskChanged);
  const rawMarkdown = await adapter.read(path);
  if (rawMarkdown.replace(MARKDOWN_BOM, EMPTY_STRING) !== markdown) throw new TaskEditError(taskChanged);
  try {
    assertUnchanged();
    await adapter.rename(path, staged);
    if (await adapter.read(staged) !== rawMarkdown) throw new TaskEditError(taskChanged);
    const assertRecords = await verifyRecords();
    assertRecords();
    let isTrashed: boolean;
    try {
      isTrashed = await adapter.trashSystem(staged);
    } catch {
      //TODO: Адаптер может завершить перенос в корзину до ошибки обновления индекса.
      const isStillStaged = await stagedExists().catch(() => undefined);
      if (isStillStaged === undefined) throw new TaskEditError(trashStateUnknown(staged));
      isTrashed = !isStillStaged;
    }
    if (!isTrashed) {
      if (!await stagedExists().catch(() => undefined)) throw new TaskEditError(trashStateUnknown(staged));
      throw new TaskEditError(trashUnavailable);
    }
  } catch (error) {
    const isStillStaged = await stagedExists().catch(() => undefined);
    if (isStillStaged === undefined) throw new TaskEditError(trashStateUnknown(staged));
    if (isStillStaged) {
      let isRestored = false;
      try {
        const saved = await adapter.read(staged);
        //TODO: FileSystemAdapter.copy открывает назначение с COPYFILE_EXCL.
        await adapter.copy(staged, path);
        const [restored, temporary] = await Promise.all([adapter.read(path), adapter.read(staged)]);
        if (restored !== saved || temporary !== saved) throw new TaskEditError(taskChanged);
        isRestored = true;
        await adapter.remove(staged);
      } catch {
        const remaining = await stagedExists().catch(() => undefined);
        if (remaining) throw new TaskEditError(trashRestoreFailed(staged));
        if (!isRestored || remaining === undefined) throw new TaskEditError(trashStateUnknown(staged));
      }
    }
    throw error;
  }
}
