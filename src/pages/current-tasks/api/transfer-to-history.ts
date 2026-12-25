import type { App, TFile } from "obsidian";
import { resolveLink } from "../../../shared/api/obsidian";
import { EMPTY_STRING } from "../../../shared/lib";
import { noteName, VAULT_PATH_SEPARATOR, vaultParentPath } from "../../../shared/lib/note-path";
import type { LinkedTask, TasksSnapshot } from "../model/linked-tasks";
import { archiveListRow, PROJECT_ARCHIVE, TASK_ARCHIVE_COPY } from "../model/task-archive";
import { isEditableList, rewriteTaskLink, TASK_EDIT_COPY, TaskEditError, type TaskRow } from "../model/task-edit";
import { isTodayGroup } from "../model/task-group";
import { parseCurrentTasks } from "../model/parse-current-tasks";
import {
  addHistoryRowId, appendHistoryTask, HISTORY_COPY, parseHistoryDocument, parseTaskHistory, prepareHistoryRowDate, prepareHistoryTask,
  updateHistoryTargets, type HistoryFailure, type HistoryRow, type HistorySelection,
} from "../model/task-history";
import { appendHistoryJournal, historyJournals, matchesHistoryJournal, removeHistoryJournal, type HistoryJournal } from "../model/task-history/journal";
import { prepareHistoryRowRestore } from "../model/task-history/restore-current-row";
import { removeCurrentTaskProjection } from "../model/task-history/remove-current-projection";
import { describeTaskProjects } from "../model/task-projects";
import { projectFolder } from "../model/project-folder";
import { readCurrentTasks } from "./read-current-tasks";
import { createHistoryFileIndex, type HistoryFileIndex } from "./history-file-index";
import {
  createHistoryReferenceIndex, historyRecordFor, type HistoryAddition, type HistoryReferenceIndex,
} from "./history-reference-index";
import { METADATA_CHANGED, VAULT_EVENTS } from "./constants";
import { resolveHistoryFile, taskHistoryPath } from "./read-task-history";
import { resolveProjectFolder } from "./resolve-project-folder";
import { assertCurrentSource, requireSource } from "./source-note";
import { moveTaskFileAndUpdateList } from "./task-file-move";
import { taskFilePathIn } from "./active-task-path";
import { isLinkToTaskPath, taskLinkName } from "./task-file-move-links";
import {
  completedTaskIdAt, completedTaskPath, completionSourceName, ensureCompletedFolder, hasCompletionIdInPath, isCompletedTaskPath,
  isReusableCompletedPath, matchesCompletedTaskId,
} from "./completed-folder";
import { historyTaskId } from "./history-task-identity";
import { readHistoryTransferState } from "./history-mutation-guard";
import { HISTORY_TRANSFER_STATUS } from "../model/task-history/constants";
import { historyTransferProof, isSameHistoryTransfer, type HistoryTransferProof } from "../model/task-history/transfer-status";

const {
  ambiguousDate, failed, historyChanged, invalidReference, missingOwner, missingTask, transferLog,
} = HISTORY_COPY;
const { conflict, duplicateTask } = TASK_EDIT_COPY;
const { archiveMissing } = TASK_ARCHIVE_COPY;
const RECOVERY_ATTEMPTS = 2;

function isSelected(task: LinkedTask, { line, id, notePath }: HistorySelection) {
  if (id) return task.id === id;
  return notePath ? task.notePath === notePath : task.line === line;
}

function selectTask(snapshot: TasksSnapshot, selection: HistorySelection) {
  const [task, duplicate] = snapshot.groups.flatMap(({ tasks }) => tasks).filter((row) => isSelected(row, selection));
  if (duplicate) throw new TaskEditError(duplicateTask);
  if (!task?.completed || !task.link || !task.notePath || !selection.notePath ||
      projectFolder(selection.notePath, snapshot.sourcePath) !== projectFolder(task.notePath, snapshot.sourcePath))
    throw new TaskEditError(missingTask);
  return { ...task, link: task.link, notePath: task.notePath };
}

function canRestoreJournalLinks(app: App, path: string, markdown: string, file: TFile, id: string | undefined, journal: HistoryJournal) {
  if (matchesHistoryJournal(file, id, journal)) return true;
  if (id !== undefined || journal.id !== undefined || file.path !== journal.to) throw new TaskEditError(historyChanged);

  const previousLinks = new Set(journal.links);
  const references = parseTaskHistory(markdown).flatMap(({ reference }) => reference ? [reference] : []);
  const isDirectLinkConfirmed = references.some(({ link }) => isLinkToTaskPath(link, file.path) && resolveHistoryFile(app, path, link) === file);
  const hasStaleLinks = references.some(({ raw, link }) => previousLinks.has(raw) && resolveHistoryFile(app, path, link) !== file);
  if (!isDirectLinkConfirmed || hasStaleLinks) throw new TaskEditError(HISTORY_COPY.confirmLegacyLink(journal.from, journal.to));
  return false;
}

async function recoverHistorySelection(app: App, index: HistoryFileIndex, snapshot: TasksSnapshot, selection: HistorySelection) {
  const { groups, sourcePath } = snapshot;
  const { id, notePath } = selection;
  if (id || !notePath || groups.some(({ tasks }) => tasks.some((task) => task.notePath === notePath))) return selection;
  const history = app.vault.getFileByPath(taskHistoryPath(sourcePath));
  if (!history) return selection;
  const markdown = await app.vault.read(history);
  const [entry, ambiguous] = historyJournals(markdown).filter(({ journal }) => journal.from === notePath);
  if (!entry || ambiguous || entry.journal.id !== id) return selection;
  const { journal } = entry;
  const file = app.vault.getFileByPath(journal.to);
  if (!file) return selection;
  canRestoreJournalLinks(app, history.path, markdown, file, (await index.read(file))?.id, journal);
  return { ...selection, notePath: file.path, id: journal.id };
}

async function ensureHistory({ vault }: App, path: string, initialMarkdown: string) {
  const existing = vault.getFileByPath(path);
  if (existing) return existing;
  try {
    return await vault.create(path, initialMarkdown);
  } catch (error) {
    const created = vault.getFileByPath(path);
    if (created) return created;
    throw error;
  }
}

function isJournalDestination(journal: HistoryJournal, path: string, id?: string) {
  if (journal.to !== path) return false;
  return !isReusableCompletedPath(path) || journal.id === undefined || journal.id === id;
}

async function savePreviousLinks(app: App, references: HistoryReferenceIndex, path: string, file: TFile, taskPath: string, id?: string) {
  const { vault } = app;
  const history = vault.getFileByPath(path);
  if (!history) return;
  const previous = await vault.read(history);
  const [pending, ambiguous] = historyJournals(previous).filter(({ journal }) => isJournalDestination(journal, taskPath, id));
  if (ambiguous || (pending && (pending.journal.from !== file.path || pending.journal.id !== id)))
    throw new TaskEditError(historyChanged);
  if (pending && matchesHistoryJournal(file, id, pending.journal)) return;
  if (!pending && !references.forMarkdown(history, previous).linked.has(file)) return;
  const isIdRequiredForJournal = isReusableCompletedPath(taskPath);
  const links = parseTaskHistory(previous).flatMap((row) => {
    const { reference } = row;
    const recordedId = historyTaskId(row);
    const isEligible = recordedId === id || (recordedId === undefined && !isIdRequiredForJournal);
    return isEligible && reference && resolveHistoryFile(app, path, reference.link) === file ? [reference.raw] : [];
  });
  if (!links.length) {
    if (pending) throw new TaskEditError(historyChanged);
    return;
  }
  if (pending && (pending.journal.ctime !== file.stat.ctime ||
      [...pending.journal.links].sort().join("\n") !== [...links].sort().join("\n"))) throw new TaskEditError(historyChanged);
  const { path: from, stat: { ctime, mtime, size } } = file;
  const base = pending ? removeHistoryJournal(previous, pending.journal) : previous;
  const next = appendHistoryJournal(base, { from, to: taskPath, id, links, ctime, mtime, size });
  if (!historyJournals(next).some(({ journal }) => journal.to === taskPath && matchesHistoryJournal(file, id, journal)))
    throw new TaskEditError(historyChanged);
  const written = await vault.process(history, (current) => {
    if (current !== previous || vault.getFileByPath(path) !== history || file.path !== from)
      throw new TaskEditError(historyChanged);
    return next;
  });
  if (written !== next || await vault.read(history) !== next) throw new TaskEditError(historyChanged);
}

function restorePreviousLinks(app: App, path: string, previous: string, file: TFile, journal: HistoryJournal) {
  const remaining = new Map<string, number>();
  for (const raw of journal.links) remaining.set(raw, (remaining.get(raw) ?? 0) + 1);
  const lines = new Set<number>();
  for (const row of parseTaskHistory(previous)) {
    const { reference, line } = row;
    if (!reference || !remaining.has(reference.raw)) continue;
    const recordedId = historyTaskId(row);
    if (recordedId === null) throw new TaskEditError(historyChanged);
    if (recordedId !== undefined && recordedId !== journal.id) continue;
    const count = remaining.get(reference.raw) ?? 0;
    const current = resolveHistoryFile(app, path, reference.link);
    if (count < 1 || (current && current !== file)) throw new TaskEditError(historyChanged);
    remaining.set(reference.raw, count - 1);
    if (!current) lines.add(line);
  }
  const normalized = lines.size ? updateHistoryTargets(previous, lines, file.path) : previous;
  return removeHistoryJournal(normalized, journal);
}

function hasConflictingDates(dates?: ReadonlySet<string>) {
  return (dates?.size ?? 0) > 1;
}

function hasConflictingCanonicalId(id: string, count: number | undefined, ids?: ReadonlySet<string>) {
  const expected = ids?.has(id) ? 1 : 0;
  return (count ?? 0) > expected;
}

async function recordInHistory(
  app: App, index: HistoryFileIndex, references: HistoryReferenceIndex,
  path: string, file: TFile, projectPath: string, id?: string,
  pendingTransfer?: Awaited<ReturnType<typeof readHistoryTransferState>>,
) {
  const { vault } = app;
  const taskPath = file.path;
  const properties = await index.read(file);
  if (properties?.id !== id) throw new TaskEditError(missingTask);
  const { completedAt } = properties ?? {};
  const isCompletedArchive = isCompletedTaskPath(taskPath);
  const requiresMarker = isCompletedArchive && Boolean(id) && completedTaskIdAt(taskPath) === undefined;
  const canAdoptMarker = requiresMarker && hasCompletionIdInPath(taskPath);
  const isReusablePath = isReusableCompletedPath(taskPath);
  if (!matchesCompletedTaskId(taskPath, id)) throw new TaskEditError(invalidReference);
  const existingHistory = vault.getFileByPath(path);
  if (pendingTransfer && (!existingHistory || pendingTransfer.history !== existingHistory)) throw new TaskEditError(historyChanged);
  const history = existingHistory ?? await ensureHistory(
    app, path, appendHistoryTask(EMPTY_STRING, projectPath, taskPath, completedAt, id),
  );
  const previous = await vault.read(history);
  if (pendingTransfer && pendingTransfer.markdown !== previous) throw new TaskEditError(historyChanged);
  const [pending, duplicate] = historyJournals(previous).filter(({ journal }) => isJournalDestination(journal, taskPath, id));
  if (duplicate) throw new TaskEditError(historyChanged);
  let normalized = previous;
  if (pending) {
    const isJournalCurrent = canRestoreJournalLinks(app, path, previous, file, id, pending.journal);
    normalized = isJournalCurrent
      ? restorePreviousLinks(app, path, previous, file, pending.journal)
      : removeHistoryJournal(previous, pending.journal);
  }
  const revision = references.getRevision();
  const existing = references.forMarkdown(history, normalized);
  const record = historyRecordFor(existing, file, id);
  const { links, dates, ids } = record ?? {};
  const [recordedDate] = dates ?? [];
  let taskLinks = links;
  let isMarkerRequired = requiresMarker || Boolean(id && !isCompletedArchive && ids?.has(id));
  if ((pending || pendingTransfer) && !taskLinks) throw new TaskEditError(historyChanged);
  if (id && (hasConflictingCanonicalId(id, existing.canonicalIds.get(id), ids) ||
      await index.hasDuplicateId(existing.linked.keys(), file, id))) throw new TaskEditError(duplicateTask);
  if (hasConflictingDates(dates)) throw new TaskEditError(ambiguousDate);
  let next = normalized;
  const expectedDate = recordedDate ?? completedAt;
  function matchesRecord(row: HistoryRow, links: readonly string[]) {
    const { reference } = row;
    if (!reference || !links.includes(reference.link)) return false;
    return !isReusablePath || historyTaskId(row) === id;
  }

  function isProjectReference(link?: string) {
    return Boolean(link && (isLinkToTaskPath(link, projectPath) || resolveHistoryFile(app, path, link)?.path === projectPath));
  }
  function confirmsRecord(markdown: string, links: readonly string[], document?: ReturnType<typeof parseHistoryDocument>) {
    if (!id) return true;
    const { rows } = document ?? parseHistoryDocument(markdown);
    const matches = rows.filter((row) => matchesRecord(row, links));
    const [row, duplicate] = matches;
    if (!isCompletedArchive && !isMarkerRequired)
      return matches.every(({ taskId }) => taskId === undefined || taskId === id);
    if (!row || duplicate) return false;
    const isExactTask = Boolean(row.reference && isLinkToTaskPath(row.reference.link, taskPath));
    const isExpectedId = isMarkerRequired ? row.taskId === id : historyTaskId(row) === id;
    return isExactTask && isExpectedId && isProjectReference(row.projectReference?.link) &&
      row.recordedCompletionDate === expectedDate;
  }
  let addition: HistoryAddition | undefined;
  let repaired: ReturnType<typeof prepareHistoryRowDate>;
  if (!taskLinks) {
    const insertion = prepareHistoryTask(previous, projectPath, taskPath, completedAt, existing, id);
    taskLinks = [taskPath];
    if (!insertion || !references.confirms(taskLinks, file)) throw new TaskEditError(invalidReference);
    next = insertion.markdown;
    addition = { target: file, links: taskLinks, recordedDate: completedAt, id, insertion };
    isMarkerRequired = Boolean(id);
  } else if ((completedAt && !recordedDate) || (canAdoptMarker && id && !ids?.has(id))) {
    let document = existing.document ?? parseHistoryDocument(normalized);
    const { rows } = document;
    const candidateLinks = taskLinks;
    let row = candidateLinks.length === 1 ? rows.find((entry) => matchesRecord(entry, candidateLinks)) : undefined;
    if (canAdoptMarker && id && !ids?.has(id)) {
      const ownerLink = row?.projectReference?.link;
      const canAdopt = isProjectReference(ownerLink) || (pending && !ownerLink && !recordedDate);
      const marked = row && canAdopt && addHistoryRowId(normalized, row, taskPath, id, document);
      if (!marked) throw new TaskEditError(HISTORY_COPY.unconfirmedTaskId);
      ({ markdown: next, document, row } = marked);
      repaired = marked;
      taskLinks = [taskPath];
    }
    if (completedAt && !recordedDate) {
      repaired = row && prepareHistoryRowDate(next, projectPath, completedAt, row, document);
      if (!repaired) throw new TaskEditError(ambiguousDate);
      next = repaired.markdown;
    }
  }
  if (!addition && !confirmsRecord(next, taskLinks, repaired?.document ?? existing.document))
    throw new TaskEditError(invalidReference);
  const verifiedLinks = taskLinks;
  if (next !== previous) {
    const written = await vault.process(history, (current) => {
      if (current !== previous || vault.getFileByPath(path) !== history || file.path !== taskPath)
        throw new TaskEditError(historyChanged);
      if (references.getRevision() !== revision || index.discardChanged()) throw new TaskEditError(historyChanged);
      if (!references.confirms(verifiedLinks, file)) throw new TaskEditError(invalidReference);
      return next;
    });
    if (written !== next) throw new TaskEditError(historyChanged);
  }
  const { stat: { mtime, size } } = history;
  const contents = await vault.read(history);
  const assertHistory = () => {
    if (vault.getFileByPath(path) !== history || history.stat.mtime !== mtime || history.stat.size !== size)
      throw new TaskEditError(historyChanged);
    if (references.getRevision() !== revision || index.discardChanged()) throw new TaskEditError(historyChanged);
    if (!references.confirms(verifiedLinks, file)) throw new TaskEditError(invalidReference);
  };
  const verifyAfterWrite = async () => {
    const latest = vault.getFileByPath(path);
    if (!latest) return false;
    const { mtime: latestMtime, size: latestSize } = latest.stat;
    const markdown = await vault.read(latest);
    if (vault.getFileByPath(path) !== latest || latest.stat.mtime !== latestMtime || latest.stat.size !== latestSize) return false;
    const replacement = references.forMarkdown(latest, markdown);
    const updated = historyRecordFor(replacement, file, id);
    if (!updated) return false;
    const { links, dates, ids } = updated;
    if (hasConflictingDates(dates)) return false;
    if (id && markdown !== next && (hasConflictingCanonicalId(id, replacement.canonicalIds.get(id), ids) ||
        await index.hasDuplicateId(replacement.linked.keys(), file, id))) return false;
    const isConfirmed = (!expectedDate || dates.has(expectedDate)) && references.confirms(links, file);
    return isConfirmed && (markdown === next || confirmsRecord(markdown, links, replacement.document));
  };
  if (contents !== next) throw new TaskEditError(historyChanged);
  assertHistory();
  if (repaired) references.forMarkdown(history, contents, repaired.document);
  else references.save(history, contents, existing, addition);
  return { assertHistory, verifyAfterWrite };
}

type RefreshTasks = () => Promise<TasksSnapshot | undefined>;
type ArchiveMove = { file: TFile; from: string; to: string };
type TrackArchiveMove = (move: ArchiveMove, perform: () => Promise<string>) => Promise<string>;

async function transferOne(
  app: App, index: HistoryFileIndex, references: HistoryReferenceIndex, refresh: RefreshTasks,
  trackArchiveMove: TrackArchiveMove, requiresRefresh: () => boolean,
  snapshot: TasksSnapshot, selection: HistorySelection, expectedFile?: TFile | null, expectedProof?: HistoryTransferProof,
) {
  const { sourcePath, groups, sourceMarkdown } = snapshot;
  const effectiveSelection = await recoverHistorySelection(app, index, snapshot, selection);
  const task = selectTask(snapshot, effectiveSelection);
  const { notePath, id } = task;
  if (expectedFile !== undefined && (!expectedFile || app.vault.getFileByPath(notePath) !== expectedFile))
    throw new TaskEditError(missingTask);
  const owner = describeTaskProjects(groups, notePath)?.owner;
  const group = groups.find(({ tasks }) => tasks.some(({ line }) => line === task.line));
  if (!owner || !group || (!isTodayGroup(group) && group.notePath !== owner.path)) throw new TaskEditError(missingOwner);
  const project = resolveProjectFolder(app, snapshot, owner.path, PROJECT_ARCHIVE, archiveMissing);
  const { source, folderPath, assertCurrent } = project;
  const alreadyArchived = notePath.startsWith(`${folderPath}${VAULT_PATH_SEPARATOR}`);
  let pendingTransfer: Awaited<ReturnType<typeof readHistoryTransferState>> | undefined;
  if (selection.isHistoryTransferPending) {
    if (!alreadyArchived || selection.notePath !== notePath || selection.title !== task.title)
      throw new TaskEditError(historyChanged);
    pendingTransfer = await readHistoryTransferState(app, snapshot, task);
    const { status, proof } = pendingTransfer;
    if (status !== HISTORY_TRANSFER_STATUS.pending || !isSameHistoryTransfer(expectedProof, proof))
      throw new TaskEditError(historyChanged);
  }
  let taskPath = notePath;
  const historyPath = taskHistoryPath(sourcePath);
  let current = snapshot;
  if (!alreadyArchived) {
    archiveListRow(sourceMarkdown, task);
    const { file, assertUnchanged } = await index.verify(notePath, id);
    const { isRecurring } = await index.read(file) ?? {};
    const completedFolder = id ? await ensureCompletedFolder(app.vault, folderPath) : undefined;
    if (completedFolder && id) {
      const projectPath = vaultParentPath(folderPath);
      const activeName = await completionSourceName(app.vault, projectPath, notePath, id, isRecurring);
      taskPath = await completedTaskPath(app.vault, completedFolder.path, activeName, id, { isRecurring });
    } else taskPath = taskFilePathIn(folderPath, notePath);
    const name = taskLinkName(notePath);
    const isPreviousLinkCandidate = (link: string) => link === task.link || taskLinkName(link) === name;
    const hasOtherCandidateLinks = groups.some(({ link, tasks }) =>
      (link !== undefined && isPreviousLinkCandidate(link)) || tasks.some(({ line, link }) =>
        line !== task.line && link !== undefined && isPreviousLinkCandidate(link)));
    let updated: { markdown: string; row: TaskRow } | undefined;
    await trackArchiveMove({ file, from: notePath, to: taskPath }, () => moveTaskFileAndUpdateList(app, snapshot, task, {
      taskPath, source, isListUpdateOnly: false, restoreOnFailure: true,
      completionId: id,
      assertCurrent: () => {
        assertCurrent();
        if (completedFolder && app.vault.getFolderByPath(completedFolder.path) !== completedFolder)
          throw new TaskEditError(historyChanged);
      },
      failedMessage: failed, isPreviousLinkCandidate,
      editList: (markdown, row) => {
        updated = { markdown, row };
        return markdown;
      },
      prepareFile: async () => {
        await savePreviousLinks(app, references, historyPath, file, taskPath, id);
        return assertUnchanged;
      },
      partialError: (path) => new TaskEditError(HISTORY_COPY.archiveSaved(path, conflict)),
    }));
    if (updated && !hasOtherCandidateLinks && await app.vault.read(source) === updated.markdown && !requiresRefresh()) {
      const { markdown, row } = updated;
      current = {
        ...snapshot, sourceMarkdown: markdown,
        groups: groups.map((candidate) => candidate === group
          ? { ...candidate, tasks: candidate.tasks.map((entry) =>
            entry.line === row.line ? { ...entry, ...row, title: noteName(taskPath), notePath: taskPath } : entry) }
          : candidate),
      };
    } else {
      const refreshed = await refresh();
      if (!refreshed || refreshed.sourcePath !== sourcePath) throw new TaskEditError(conflict);
      current = refreshed;
    }
  }
  const selected = selectTask(current, { ...effectiveSelection, id, notePath: taskPath });
  if (selected.notePath !== taskPath) throw new TaskEditError(missingTask);
  const { file, assertUnchanged } = await index.verify(taskPath, id);
  const matchesFile = (link: string) => {
    const { file: linked } = resolveLink(app, sourcePath, link);
    return linked ? linked === file : isLinkToTaskPath(link, taskPath);
  };
  const { sourceMarkdown: currentMarkdown } = current;
  const next = archiveListRow(currentMarkdown, selected);
  if (await app.vault.read(source) !== currentMarkdown) throw new TaskEditError(conflict);
  assertCurrent();
  assertUnchanged();
  if (!matchesFile(selected.link)) throw new TaskEditError(missingTask);

  let recorded: Awaited<ReturnType<typeof recordInHistory>>;
  try {
    recorded = await recordInHistory(app, index, references, historyPath, file, owner.path, id, pendingTransfer);
  } catch (error) {
    if (alreadyArchived) throw error;
    const reason = error instanceof TaskEditError ? error.message : failed;
    throw new TaskEditError(HISTORY_COPY.archiveSaved(file.path, reason));
  }
  const { assertHistory, verifyAfterWrite } = recorded;
  let isRemovalRequested = false;
  let writeError: unknown;
  try {
    const saved = await app.vault.process(source, (markdown) => {
      assertCurrentSource(app, source, sourcePath);
      assertCurrent();
      assertUnchanged();
      assertHistory();
      if (!matchesFile(selected.link)) throw new TaskEditError(missingTask);
      if (markdown !== currentMarkdown) throw new TaskEditError(conflict);
      isRemovalRequested = true;
      return next;
    });
    if (saved !== next) throw new TaskEditError(conflict);
  } catch (error) {
    writeError = error;
  }
  if (isRemovalRequested && !await verifyAfterWrite().catch(() => false)) {
    const currentGroup = current.groups.find(({ tasks }) => tasks.some(({ line }) => line === selected.line));
    if (!currentGroup) throw new TaskEditError(HISTORY_COPY.restoreFailed(taskPath));
    const restoreRow = prepareHistoryRowRestore(currentMarkdown, currentGroup, selected);
    const canonical = rewriteTaskLink(currentMarkdown, selected, taskPath);
    const restoreCanonicalRow = prepareHistoryRowRestore(canonical.markdown, currentGroup, canonical.task);
    const hasRecoveredRow = (markdown: string) =>
      parseCurrentTasks(markdown).groups.some(({ tasks }) => tasks.some(({ link }) => link && matchesFile(link)));
    let restored = false;
    for (let attempt = 0; attempt < RECOVERY_ATTEMPTS && !restored; attempt++) {
      try {
        assertCurrentSource(app, source, sourcePath);
        const recovery = await index.verify(taskPath, id);
        if (recovery.file !== file) throw new TaskEditError(missingTask);
        await app.vault.process(source, (markdown) => {
          assertCurrentSource(app, source, sourcePath);
          recovery.assertUnchanged();
          const restore = matchesFile(selected.link) ? restoreRow : restoreCanonicalRow;
          const next = restore(markdown, matchesFile);
          if (!hasRecoveredRow(next)) throw new TaskEditError(conflict);
          return next;
        });
        const markdown = await app.vault.read(source);
        assertCurrentSource(app, source, sourcePath);
        restored = hasRecoveredRow(markdown);
      } catch {
        //TODO: Повтор перечитывает текущий Markdown и проверяет, не вернулась ли строка при первой попытке.
      }
    }
    if (!restored) throw new TaskEditError(HISTORY_COPY.restoreFailed(taskPath));
    throw new TaskEditError(HISTORY_COPY.rowRestored);
  }
  if (writeError && (!isRemovalRequested || await app.vault.read(source) !== next)) {
    const reason = writeError instanceof TaskEditError ? writeError.message : failed;
    throw new TaskEditError(HISTORY_COPY.historySaved(reason));
  }
  return removeCurrentTaskProjection(current, selected.line, next);
}

export async function transferCompletedToHistory(app: App, snapshot: TasksSnapshot, selection?: HistorySelection) {
  const selected = selection ? [selection] : snapshot.groups.flatMap(({ tasks }) => tasks.filter(({ completed }) => completed));
  const failures: HistoryFailure[] = [];
  let moved = 0;
  const { vault, metadataCache } = app;
  const boundTasks = selected.map((task) => {
    const file = task.notePath && vault.getFileByPath(task.notePath);
    const expectedProof = task.isHistoryTransferPending
      ? historyTransferProof(snapshot.historyGroups, task) : undefined;
    return { task, expectedFile: file || (selection ? undefined : null), expectedProof };
  });
  const { sourcePath } = snapshot;
  const source = requireSource(app, sourcePath);
  const historyPath = taskHistoryPath(sourcePath);
  const fileIndex = createHistoryFileIndex(vault);
  const references = createHistoryReferenceIndex(app, historyPath);
  let needsRefresh = true;
  let activeMove: ArchiveMove | undefined;
  const trackArchiveMove: TrackArchiveMove = async (move, perform) => {
    activeMove = move;
    try {
      return await perform();
    } finally {
      activeMove = undefined;
    }
  };
  const refresh = () => {
    needsRefresh = false;
    return readCurrentTasks(app, () => {}, {
      includesHistory: false, readProperties: (_vault, file) => fileIndex.read(file).catch(() => undefined),
    });
  };
  const invalidate = ({ path }: { path: string }) => {
    if (path === sourcePath || path === historyPath) return;
    needsRefresh = true;
    references.invalidate();
  };
  const { create, remove, rename } = VAULT_EVENTS;
  const changes = [vault.on(create, invalidate), vault.on(remove, invalidate), vault.on(rename, (file, oldPath) => {
    if (activeMove?.file === file && activeMove.from === oldPath && activeMove.to === file.path) {
      references.invalidateForMove(oldPath, file.path);
      return;
    }
    invalidate(file);
  })];
  const indexed = metadataCache.on(METADATA_CHANGED, invalidate);
  try {
    let latest: TasksSnapshot | undefined;
    for (const [index, { task, expectedFile, expectedProof }] of boundTasks.entries()) {
      try {
        assertCurrentSource(app, source, sourcePath);
        const hasChangedFiles = fileIndex.discardChanged();
        if (hasChangedFiles) references.invalidate();
        if (needsRefresh || hasChangedFiles || latest?.sourceMarkdown !== await vault.read(source)) latest = await refresh();
        if (!latest || latest.sourcePath !== sourcePath || !isEditableList(latest)) throw new TaskEditError(conflict);
        if (index === 0 && latest.sourceMarkdown !== snapshot.sourceMarkdown) throw new TaskEditError(conflict);
        latest = await transferOne(app, fileIndex, references, refresh, trackArchiveMove, () => needsRefresh, latest, task, expectedFile, expectedProof);
        moved++;
      } catch (error) {
        needsRefresh = true;
        if (!(error instanceof TaskEditError)) console.error(transferLog, error);
        failures.push({ title: task.title, message: error instanceof TaskEditError ? error.message : failed });
      }
    }
  } finally {
    changes.forEach((ref) => vault.offref(ref));
    metadataCache.offref(indexed);
  }
  return { moved, failures };
}
