import type { App } from "obsidian";
import type { LinkedTask, TasksSnapshot } from "../model/linked-tasks";
import { TASK_EDIT_COPY, TaskEditError } from "../model/task-edit";
import { HISTORY_COPY } from "../model/task-history";
import { HISTORY_TRANSFER_STATUS } from "../model/task-history/constants";
import { historyTransferProof, historyTransferStatus } from "../model/task-history/transfer-status";
import { readHistoryGroups, taskHistoryPath } from "./read-task-history";
import { isLinkToTaskPath } from "./task-file-move-links";

const { historyChanged, transferPending, transferConflict } = HISTORY_COPY;
const { conflict } = TASK_EDIT_COPY;

export async function readHistoryTransferState(app: App, { sourcePath, groups }: TasksSnapshot, task: LinkedTask) {
  const { vault } = app;
  const path = taskHistoryPath(sourcePath);
  const history = vault.getFileByPath(path);
  const version = history && { ...history.stat };
  const markdown = history ? await vault.read(history) : undefined;
  const historyGroups = markdown === undefined ? []
    : await readHistoryGroups(app, sourcePath, groups, () => {}, undefined, undefined, markdown);
  const { line, link, id, notePath } = task;
  const isSelected = (row: LinkedTask) =>
    row.line === line && row.link === link && row.id === id && row.notePath === notePath;
  const group = groups.find(({ tasks }) => tasks.some(isSelected));
  const status = historyTransferStatus(groups, historyGroups)(task, group);
  const isPathReused = historyGroups.some(({ isReusedHistoryPath, historyReferenceLink }) =>
    isReusedHistoryPath && historyReferenceLink && notePath && isLinkToTaskPath(historyReferenceLink, notePath));
  const assertCurrent = () => {
    const isReplaced = vault.getFileByPath(path) !== history;
    const isModified = history?.stat.mtime !== version?.mtime || history?.stat.size !== version?.size;
    if (isReplaced || isModified) throw new TaskEditError(historyChanged);
  };
  const verifyCurrent = async () => {
    const latest = history ? await vault.read(history) : undefined;
    if (latest !== markdown) throw new TaskEditError(historyChanged);
    assertCurrent();
  };
  await verifyCurrent();
  return { status, proof: historyTransferProof(historyGroups, task), history, markdown, assertCurrent, verifyCurrent, isPathReused };
}

export async function protectTaskHistory(app: App, snapshot: TasksSnapshot, task: LinkedTask) {
  if (!task.completed) return;
  const source = app.vault.getFileByPath(snapshot.sourcePath);
  if (!source || await app.vault.read(source) !== snapshot.sourceMarkdown) throw new TaskEditError(conflict);
  const history = await readHistoryTransferState(app, snapshot, task);
  if (history.status === HISTORY_TRANSFER_STATUS.pending) throw new TaskEditError(transferPending);
  if (history.status) throw new TaskEditError(transferConflict);
  return history;
}
