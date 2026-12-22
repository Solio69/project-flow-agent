import { FileSystemAdapter, Platform, type Vault } from "obsidian";
import { EMPTY_STRING } from "../../../shared/lib";
import { MARKDOWN_EXTENSION, MARKDOWN_EXTENSION_PATTERN, VAULT_PATH_SEPARATOR } from "../../../shared/lib/note-path";
import { MARKDOWN_BOM } from "../model/parse-current-tasks.constants";
import { TASK_ARCHIVE_COPY } from "../model/task-archive";
import { TASK_EDIT_COPY, TaskEditError } from "../model/task-edit";
import { TRASH_STAGING_NAME_LIMIT, TRASH_STAGING_PREFIX, WINDOWS_TRASH_PATH_LIMIT } from "./constants";

const { trashUnavailable, trashRestoreFailed, trashStateUnknown } = TASK_ARCHIVE_COPY;
const { taskChanged } = TASK_EDIT_COPY;

function stagingPath(adapter: FileSystemAdapter, original: string) {
  const name = original.slice(original.lastIndexOf(VAULT_PATH_SEPARATOR) + VAULT_PATH_SEPARATOR.length);
  const extension = name.match(MARKDOWN_EXTENSION_PATTERN)?.[0] ?? MARKDOWN_EXTENSION;
  const stem = name.replace(MARKDOWN_EXTENSION_PATTERN, EMPTY_STRING);
  const prefix = `${TRASH_STAGING_PREFIX}${globalThis.crypto.randomUUID()}-`;
  const encoder = new TextEncoder();
  const isWindows = Platform.isWin;
  const lengthOf = (value: string) => isWindows ? value.length : encoder.encode(value).byteLength;
  const limit = isWindows
    ? Math.min(TRASH_STAGING_NAME_LIMIT, WINDOWS_TRASH_PATH_LIMIT - adapter.getBasePath().length - VAULT_PATH_SEPARATOR.length)
    : TRASH_STAGING_NAME_LIMIT;
  let remaining = limit - lengthOf(prefix) - lengthOf(extension);
  if (remaining < 0) throw new TaskEditError(trashUnavailable);

  let readable = EMPTY_STRING;
  for (const { segment } of new Intl.Segmenter().segment(stem)) {
    const length = lengthOf(segment);
    if (length > remaining) break;
    readable = `${readable}${segment}`;
    remaining -= length;
  }
  return `${prefix}${readable}${extension}`;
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
