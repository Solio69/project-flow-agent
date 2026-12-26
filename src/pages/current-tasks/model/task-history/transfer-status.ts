import { EMPTY_STRING } from "../../../../shared/lib";
import { LINK_FRAGMENT_PREFIX, MARKDOWN_EXTENSION_PATTERN, noteName, VAULT_PATH_SEPARATOR, vaultParentPath } from "../../../../shared/lib/note-path";
import type { LinkedHistoryGroup, LinkedTask, LinkedTaskGroup } from "../linked-tasks";
import { PROJECT_ARCHIVE } from "../task-archive";
import { isTodayGroup } from "../task-group";
import { describeTaskProjects, type TaskProject } from "../task-projects";
import { HISTORY_TRANSFER_STATUS } from "./constants";

const { pending, conflict } = HISTORY_TRANSFER_STATUS;

function duplicateTaskIds(groups: LinkedTaskGroup[]) {
  const currentIds = new Set<string>();
  const duplicateIds = new Set<string>();
  for (const { tasks } of groups) {
    for (const { id } of tasks) {
      if (!id) continue;
      if (currentIds.has(id)) duplicateIds.add(id);
      currentIds.add(id);
    }
  }
  return duplicateIds;
}

function isHistoryProject(record: LinkedHistoryGroup, { path, title }: TaskProject) {
  const { notePath, historyProject, historyProjectPath } = record;
  if (notePath !== path) return false;
  if (historyProjectPath !== undefined) return historyProjectPath === path;
  return !historyProject || historyProject === title || historyProject === noteName(path);
}

export function historyTransferStatus(groups: LinkedTaskGroup[], history: LinkedHistoryGroup[]) {
  const recordsById = new Map<string, LinkedHistoryGroup[]>();
  const recordsByPath = new Map<string, LinkedHistoryGroup[]>();
  const duplicateIds = duplicateTaskIds(groups);
  for (const group of history) {
    for (const { id, notePath } of group.tasks) {
      if (id) indexRecord(recordsById, id, group);
      if (group.isReusedHistoryPath) continue;
      const claimedPath = notePath ?? group.historyReferenceLink;
      if (claimedPath) indexRecord(recordsByPath, historyPathKey(claimedPath), group);
    }
  }
  return (task: LinkedTask, group?: LinkedTaskGroup) => {
    const { id, notePath, completed: isCompleted } = task;
    if (!isCompleted || !notePath) return;
    const byId = id && recordsById.get(id);
    const byPath = recordsByPath.get(historyPathKey(notePath));
    const matches = new Set([...(byId || []), ...(byPath ?? [])]);
    const [record, duplicate] = matches;
    if (!record) return;
    const isDuplicateId = id && duplicateIds.has(id);
    if (duplicate || isDuplicateId || !group) return conflict;
    const [entry] = record.tasks;
    if (entry?.notePath !== notePath || entry.id !== id) return conflict;
    const owner = describeTaskProjects(groups, notePath)?.owner;
    if (!owner || !isHistoryProject(record, owner)) return conflict;
    const folder = vaultParentPath(owner.path);
    const isArchived = folder && notePath.startsWith(`${folder}${VAULT_PATH_SEPARATOR}${PROJECT_ARCHIVE}${VAULT_PATH_SEPARATOR}`);
    const isMatchingGroup = isTodayGroup(group) || group.notePath === owner.path;
    return isArchived && isMatchingGroup ? pending : conflict;
  };
}

function historyPathKey(link: string) {
  const [path] = link.split(LINK_FRAGMENT_PREFIX, 1);
  return path.replace(MARKDOWN_EXTENSION_PATTERN, EMPTY_STRING);
}

function indexRecord(index: Map<string, LinkedHistoryGroup[]>, key: string, group: LinkedHistoryGroup) {
  const records = index.get(key) ?? [];
  records.push(group);
  index.set(key, records);
}

export function historyTransferProof(history: LinkedHistoryGroup[] | undefined, { id, notePath }: Pick<LinkedTask, "id" | "notePath">) {
  if (!notePath) return;
  const matches = history?.flatMap((group) => group.tasks
    .filter((task) => task.notePath === notePath && task.id === id).map((task) => ({ group, task })));
  const [match, duplicate] = matches ?? [];
  if (!match || duplicate) return;
  const { group, task } = match;
  return {
    title: task.title, recordedDay: task.isCompletionRecorded ? task.completedAt : undefined,
    projectPath: group.notePath, projectReference: group.historyProjectPath,
    taskReference: group.historyReferenceLink,
  };
}

export type HistoryTransferProof = ReturnType<typeof historyTransferProof>;

export function isSameHistoryTransfer(expected: HistoryTransferProof, current: HistoryTransferProof) {
  if (!expected || !current) return false;
  const { title, recordedDay, projectPath, projectReference, taskReference } = expected;
  const isDayPreserved = !recordedDay || current.recordedDay === recordedDay;
  return isDayPreserved && current.title === title && current.projectPath === projectPath &&
    current.projectReference === projectReference && current.taskReference === taskReference;
}
