import { ItemView, Notice, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import { createRoot, type Root } from "react-dom/client";
import { isFiniteNumber, isRecord } from "../../../shared/lib";
import { noteName } from "../../../shared/lib/note-path";
import { CurrentTasks } from "./CurrentTasks";
import { captureHistoryPosition, readHistoryPosition, type HistoryPosition, type OpenHistoryNote } from "./TaskHistory";
import { collectTaskPanels, type ViewPreferences } from "../model/view-preferences";
import { ERROR_COPY, HISTORY_SCREEN, PREVIOUS_HISTORY_ENTRY, STATISTICS_SCREEN, type Subpage } from "./current-tasks-view.constants";
import { CURRENT_TASKS_TITLE, CURRENT_TASKS_VIEW, LIST_KEY_SEPARATOR } from "../model/current-tasks.constants";
import {
  archiveCurrentTask,
  changeTaskPeriod,
  copyTaskPath,
  createCurrentTask,
  disbandToday,
  duplicateCurrentTask,
  moveCurrentTask,
  openCurrentTasksSource,
  openLinkedNote,
  readCurrentTasks,
  renameCurrentTask,
  reorderCurrentTask,
  setTaskCompletion,
  transferCurrentTask,
  transferCompletedToHistory,
  watchCurrentTasks,
} from "../api";
import { PartialTaskArchive, TASK_ARCHIVE_COPY, type ArchiveTask, type ArchiveTaskResult } from "../model/task-archive";
import type { SetCompleted } from "../model/task-completion";
import { PartialTaskCreation, TASK_CREATE_COPY, type CreateTask, type CreatedTaskReceipt, type CreateTaskResult } from "../model/task-create";
import { DUPLICATE_TASK_COPY, type DuplicateTask } from "../model/task-duplicate";
import { isEditableList, TaskEditError } from "../model/task-edit";
import { HISTORY_COPY, type CleanCompleted, type MoveToHistory } from "../model/task-history";
import { cleanCompleted } from "../api/clean-completed";
import { DISBAND_TODAY_COPY, type DisbandToday, type MoveTask } from "../model/task-move";
import { NOTE_PATH_COPY, type CopyTaskPath } from "../model/task-note-path";
import { PERIOD_WRITE_COPY, type ChangePeriod, type PeriodChangeResult } from "../model/task-period";
import { PartialTaskSessionEdit, RenameTaskSourceChanged, TASK_RENAME_COPY, type RenameTask, type RenameTaskResult } from "../model/task-rename";
import { PartialTaskTransfer, TASK_TRANSFER_COPY, type TransferTask, type TransferTaskResult } from "../model/task-transfer";
import type { ReorderTask } from "../model/task-reorder";
import { PROJECT_REORDER_COPY, type ReorderProject } from "../model/project-reorder";
import { reorderProjects } from "../api/reorder-projects";
import { isKindReady, type CurrentTasksState } from "../model/view-state";
import { CURRENT_TASKS_STATE } from "../model/view-state.constants";
import { periodDateSchema } from "../model/period-properties";
import type { TaskPeriod } from "../model/types";
import { taskHistoryPath } from "../api/read-task-history";

const { loading, error: errorState, ready } = CURRENT_TASKS_STATE;
const {
  sourceMissing, sourceUnreadable, noteOpenFailed, readLog, openLog, periodLog, copyPathLog, duplicateLog,
  completionLog, completionFailed, moveLog, moveFailed, reorderLog, reorderFailed, createLog, renameLog, transferLog, archiveLog,
  statisticsNavigationFailed, statisticsNavigationLog, historyNavigationFailed, historyNavigationLog, disbandLog,
} = ERROR_COPY;
const { failed: createFailed, busy, occupiedPath } = TASK_CREATE_COPY;
const { failed: renameFailed, occupied } = TASK_RENAME_COPY;
const { failed: transferFailed } = TASK_TRANSFER_COPY;
const { failed: archiveFailed } = TASK_ARCHIVE_COPY;
const { failed: periodFailed, staleDraft } = PERIOD_WRITE_COPY;
const { success: copiedPath, failed: copyPathFailed } = NOTE_PATH_COPY;
const { success: duplicated, failed: duplicateFailed } = DUPLICATE_TASK_COPY;
const { success: disbanded, failed: disbandFailed } = DISBAND_TODAY_COPY;
const { log: projectReorderLog, failed: projectReorderFailed } = PROJECT_REORDER_COPY;

type TaskEditHandlers = {
  onChangePeriod?: ChangePeriod;
  onSetCompleted?: SetCompleted;
  onMoveTask?: MoveTask;
  onDisbandToday?: DisbandToday;
  onReorderTask?: ReorderTask;
  onReorderProject?: ReorderProject;
  onCreateTask?: CreateTask;
  onRenameTask?: RenameTask;
  onTransferTask?: TransferTask;
  onArchiveTask?: ArchiveTask;
  onMoveToHistory?: MoveToHistory;
  onCleanCompleted?: CleanCompleted;
  onDuplicateTask?: DuplicateTask;
};

type ListEntry = { scrollTop?: number };

function readSubpage(state: unknown): Subpage | undefined {
  if (!isRecord(state)) return;
  const { screen } = state;
  if (screen === STATISTICS_SCREEN || screen === HISTORY_SCREEN) return screen;
}

function isHistoryPeriod(value: unknown): value is TaskPeriod {
  if (!isRecord(value)) return false;
  const { start, end } = value;
  return typeof start === "string" && typeof end === "string" && start <= end &&
    periodDateSchema.safeParse(start).success && periodDateSchema.safeParse(end).success;
}

async function backToTaskList(leaf: WorkspaceLeaf) {
  if (!("history" in leaf)) return false;
  const { history } = leaf;
  if (!history || typeof history !== "object" || !("backHistory" in history) || !("go" in history)) return false;
  const { backHistory, go } = history;
  if (!Array.isArray(backHistory) || typeof go !== "function") return false;
  const previous: unknown = backHistory[backHistory.length - 1];
  if (!isRecord(previous) || !isRecord(previous.state)) return false;
  const { type, state } = previous.state;
  if (type !== CURRENT_TASKS_VIEW || readSubpage(state)) return false;
  await go.call(history, PREVIOUS_HISTORY_ENTRY);
  return true;
}

export class CurrentTasksView extends ItemView {
  navigation = true;

  private root?: Root;
  private state: CurrentTasksState = { kind: loading };
  private screen?: Subpage;
  private isListState = false;
  private restoreScreen?: { page: Subpage; isFromList: boolean };
  private readonly listEntries: Partial<Record<Subpage, ListEntry>> = {};
  private historyPeriod?: TaskPeriod;
  private historyNoteExit?: HistoryPosition;
  private historyPosition?: HistoryPosition;
  private stopWatching?: () => void;
  private relatedPaths = new Set<string>();
  private readingPaths?: ReadonlySet<string>;
  private missingTargets = new Set<string>();
  private readingTargets?: ReadonlySet<string>;
  private revision = 0;
  private isEditInFlight = false;
  private readonly pendingDuplicates = new Map<string, CreatedTaskReceipt>();

  constructor(leaf: WorkspaceLeaf, private readonly preferences: ViewPreferences) {
    super(leaf);
  }

  getViewType(): string {
    return CURRENT_TASKS_VIEW;
  }

  getDisplayText(): string {
    return CURRENT_TASKS_TITLE;
  }

  override getState(): Record<string, unknown> {
    return this.screen ? { screen: this.screen } : {};
  }

  override async setState(state: unknown, result: ViewStateResult): Promise<void> {
    await super.setState(state, result);
    const previous = this.screen;
    const requested = readSubpage(state);
    const isFromList = this.isListState;
    this.isListState = requested === undefined;
    this.screen = requested && this.listEntries[requested] ? requested : undefined;
    this.restoreScreen = !this.screen && requested ? { page: requested, isFromList } : undefined;
    if (this.screen !== HISTORY_SCREEN) this.historyPosition = undefined;
    if (this.screen === previous) return;

    if (this.screen) {
      this.listEntries[this.screen] = { scrollTop: this.contentEl.scrollTop };
      result.history = true;
    }
    this.render();
  }

  override getEphemeralState(): Record<string, unknown> {
    const state = super.getEphemeralState();
    if (this.screen === STATISTICS_SCREEN) return { ...state, statisticsListEntry: this.listEntries[STATISTICS_SCREEN] };
    if (this.screen === HISTORY_SCREEN) {
      const { historyNoteExit, historyPosition } = this;
      const previous = historyNoteExit ?? historyPosition;
      return {
        ...state, historyListEntry: this.listEntries[HISTORY_SCREEN], historyPeriod: this.historyPeriod,
        historyNotePosition: previous && captureHistoryPosition(this.contentEl, previous, historyNoteExit !== undefined),
      };
    }
    return state;
  }

  override setEphemeralState(state: unknown): void {
    super.setEphemeralState(state);
    const { restoreScreen } = this;
    if (!restoreScreen || !isRecord(state)) return;
    const { page, isFromList } = restoreScreen;
    const entry = page === STATISTICS_SCREEN ? state.statisticsListEntry : state.historyListEntry;
    if (!isRecord(entry)) return;
    const { scrollTop } = entry;
    this.listEntries[page] = { scrollTop: isFiniteNumber(scrollTop) ? scrollTop : undefined };
    if (page === HISTORY_SCREEN) {
      if (isHistoryPeriod(state.historyPeriod)) this.historyPeriod = state.historyPeriod;
      this.historyPosition = isFromList ? undefined : readHistoryPosition(state.historyNotePosition);
    }
    this.screen = page;
    this.restoreScreen = undefined;
    this.render();
  }

  async onOpen(): Promise<void> {
    this.root ??= createRoot(this.contentEl);
    this.render({ kind: loading });
    this.stopWatching ??= watchCurrentTasks(
      this.app,
      (path) => this.relatedPaths.has(path) || this.readingPaths?.has(path) === true,
      () => { if (!this.isEditInFlight) void this.refresh(); },
      (path) => {
        const name = noteName(path)?.toLowerCase();
        return Boolean(name && (this.missingTargets.has(name) || this.readingTargets?.has(name)));
      },
    );
    await this.refresh();
  }

  async onClose(): Promise<void> {
    this.revision++;
    this.stopWatching?.();
    this.stopWatching = undefined;
    this.relatedPaths.clear();
    this.readingPaths = undefined;
    this.missingTargets.clear();
    this.readingTargets = undefined;
    this.root?.unmount();
    this.root = undefined;
  }

  private async refresh(): Promise<void> {
    const revision = ++this.revision;
    const readingPaths = new Set<string>();
    const readingTargets = new Set<string>();
    this.readingPaths = readingPaths;
    this.readingTargets = readingTargets;
    let state: CurrentTasksState;
    try {
      const document = await readCurrentTasks(this.app, (path) => { readingPaths.add(path); }, {
        onMissingLink: (link) => {
          const name = noteName(link)?.toLowerCase();
          if (name) readingTargets.add(name);
        },
      });
      state = document ? { kind: ready, document } : { kind: errorState, message: sourceMissing };
    } catch (error) {
      console.error(readLog, error);
      state = { kind: errorState, message: sourceUnreadable };
    }

    if (revision !== this.revision || !this.root) return;
    this.relatedPaths = readingPaths;
    this.readingPaths = undefined;
    this.missingTargets = readingTargets;
    this.readingTargets = undefined;
    if (isKindReady(state)) {
      const { groups } = state.document;
      void this.preferences.migrateCollapsedProjects(groups);
    }
    this.render(state);
  }

  private render(state = this.state): void {
    this.state = state;
    const openSubpage = async (screen: Subpage) => {
      this.listEntries[screen] ??= { scrollTop: this.contentEl.scrollTop };
      try {
        await this.leaf.setViewState({ type: CURRENT_TASKS_VIEW, state: { screen } });
      } catch (error) {
        const isHistory = screen === HISTORY_SCREEN;
        console.error(isHistory ? historyNavigationLog : statisticsNavigationLog, error);
        new Notice(isHistory ? historyNavigationFailed : statisticsNavigationFailed);
      }
    };
    const onBackFromHistory = async () => {
      if (this.screen !== HISTORY_SCREEN) return;
      try {
        if (!await backToTaskList(this.leaf)) await this.leaf.setViewState({ type: CURRENT_TASKS_VIEW, state: {} });
      } catch (error) {
        console.error(historyNavigationLog, error);
        new Notice(historyNavigationFailed);
      }
    };
    const onChangeHistoryPeriod: ChangePeriod = async (period) => {
      if (period && !isHistoryPeriod(period)) return { ok: false, message: PERIOD_WRITE_COPY.invalid };
      this.historyPeriod = period;
      this.render();
      return { ok: true };
    };
    const onOpenHistoryNote: OpenHistoryNote = async (link, forceNewTab = false, origin) => {
      if (!isKindReady(state)) return;
      const { sourcePath } = state.document;
      const opensInSameTab = !forceNewTab && !this.leaf.getViewState().pinned;
      const position = opensInSameTab ? {
        scrollTop: this.contentEl.scrollTop,
        focus: { link, line: origin?.line, title: origin?.title },
        openMonths: origin?.openMonths,
      } : undefined;
      if (position) this.historyNoteExit = position;
      try {
        const entry = state.document.historyGroups?.flatMap(({ tasks }) => tasks)
          .find((task) => task.link === link && (origin ? task.line === origin.line : task.notePath));
        await this.openNote(() => openLinkedNote(this.app, this.leaf, taskHistoryPath(sourcePath), link, forceNewTab, entry));
      } finally {
        if (this.historyNoteExit === position) this.historyNoteExit = undefined;
      }
    };
    const onOpenNote = async (link: string, forceNewTab = false) => {
      if (!isKindReady(state)) return;
      const { sourcePath } = state.document;
      await this.openNote(() => openLinkedNote(this.app, this.leaf, sourcePath, link, forceNewTab));
    };
    const onOpenSource = async () => {
      if (!isKindReady(state)) return;
      const { sourcePath } = state.document;
      await this.openNote(() => openCurrentTasksSource(this.app, sourcePath));
    };
    const onCopyTaskPath: CopyTaskPath = async (task, clipboard) => {
      if (!isKindReady(state)) return;
      const { document: { sourcePath } } = state;
      try {
        await copyTaskPath(this.app, sourcePath, task, clipboard);
        new Notice(copiedPath);
      } catch (error) {
        if (error instanceof TaskEditError) {
          new Notice(error.message);
        } else {
          console.error(copyPathLog, error);
          new Notice(copyPathFailed);
        }
      }
    };

    this.root?.render(
      <CurrentTasks
        title={CURRENT_TASKS_TITLE}
        state={state}
        preferences={this.preferences}
        scrollContainer={this.contentEl}
        isStatisticsOpen={this.screen === STATISTICS_SCREEN}
        statisticsReturnScroll={this.listEntries[STATISTICS_SCREEN]?.scrollTop}
        onOpenStatistics={() => openSubpage(STATISTICS_SCREEN)}
        isHistoryOpen={this.screen === HISTORY_SCREEN}
        historyReturnScroll={this.listEntries[HISTORY_SCREEN]?.scrollTop}
        historyPeriod={this.historyPeriod}
        historyPosition={this.historyPosition}
        onOpenHistory={() => openSubpage(HISTORY_SCREEN)}
        onBackFromHistory={onBackFromHistory}
        onChangeHistoryPeriod={onChangeHistoryPeriod}
        onOpenHistoryNote={onOpenHistoryNote}
        onOpenNote={onOpenNote}
        onOpenSource={onOpenSource}
        onCopyTaskPath={onCopyTaskPath}
        {...this.taskEditHandlers(state)}
      />,
    );
  }

  private async openNote(open: () => Promise<void>) {
    try {
      await open();
    } catch (error) {
      console.error(openLog, error);
      new Notice(noteOpenFailed);
    }
  }

  private taskEditHandlers(state: CurrentTasksState): TaskEditHandlers {
    if (this.isEditInFlight || !isKindReady(state)) return {};
    const { document } = state;
    const { isPeriodEditable, sourcePath, sourceMarkdown } = document;
    const onChangePeriod: ChangePeriod | undefined = isPeriodEditable ? async (period, expectedSource) => {
      if (expectedSource) {
        const { sourcePath: expectedPath, sourceMarkdown: expectedMarkdown } = expectedSource;
        if (expectedPath !== sourcePath || expectedMarkdown !== sourceMarkdown)
          return { ok: false, message: staleDraft };
      }
      const result = await this.withTaskEdit<PeriodChangeResult>(state, async () => {
        try {
          await changeTaskPeriod(this.app, document, period);
          return { ok: true };
        } catch (error) {
          if (error instanceof TaskEditError) return { ok: false, message: error.message };
          console.error(periodLog, error);
          return { ok: false, message: periodFailed };
        }
      });
      return result ?? { ok: false, message: busy };
    } : undefined;
    if (!isEditableList(document)) return { onChangePeriod };

    return {
      onChangePeriod,
      onMoveToHistory: async (selection) => {
        const result = await this.withTaskEdit(state, () => transferCompletedToHistory(this.app, document, selection));
        if (result?.moved && !result.failures.length) new Notice(HISTORY_COPY.success(result.moved));
        return result ?? { moved: 0, failures: [{ title: selection?.title ?? HISTORY_COPY.bulkAction, message: busy }] };
      },
      onCleanCompleted: async () => {
        const result = await this.withTaskEdit(state, async () => {
          try {
            const cleanup = await cleanCompleted(this.app);
            if (!cleanup.failures.length) new Notice(HISTORY_COPY.cleanSuccess(cleanup.moved));
            return cleanup;
          } catch (error) {
            return { moved: 0, failures: [{ title: HISTORY_COPY.clean, message: error instanceof TaskEditError ? error.message : HISTORY_COPY.cleanFailed }] };
          }
        });
        return result ?? { moved: 0, failures: [{ title: HISTORY_COPY.clean, message: busy }] };
      },
      onSetCompleted: (task, completed) => this.runTaskEdit(
        state, () => setTaskCompletion(this.app, document, task, completed), completionLog, completionFailed,
      ),
      onMoveTask: (task) => this.runTaskEdit(
        state, () => moveCurrentTask(this.app, document, task), moveLog, moveFailed,
      ),
      onDisbandToday: async () => {
        const result = await this.withTaskEdit<Awaited<ReturnType<DisbandToday>>>(state, async () => {
          try {
            await disbandToday(this.app, document);
            return { ok: true };
          } catch (error) {
            if (error instanceof TaskEditError) return { ok: false, message: error.message };
            console.error(disbandLog, error);
            return { ok: false, message: disbandFailed };
          }
        });
        if (result?.ok) {
          const { todayPanels, projectPanels } = collectTaskPanels(document.groups);
          const paths = new Set(todayPanels.flatMap(({ group }) => group.tasks.map(({ projectPath }) => projectPath)));
          const keys = projectPanels.filter(({ group }) => paths.has(group.notePath)).map(({ key }) => key);
          void this.preferences.setProjectsCollapsed(keys, false);
          new Notice(disbanded);
        }
        return result ?? { ok: false, message: busy };
      },
      onReorderTask: (task, destinationLine) => this.runTaskEdit(
        state, () => reorderCurrentTask(this.app, document, task, destinationLine), reorderLog, reorderFailed,
      ),
      onReorderProject: (sourceLine, destinationLine) => this.runTaskEdit(
        state, () => reorderProjects(this.app, document, sourceLine, destinationLine), projectReorderLog, projectReorderFailed,
      ),
      onDuplicateTask: async (request) => {
        const { task: { id }, title } = request;
        const key = `${id}${LIST_KEY_SEPARATOR}${title.trim()}`;
        const pending = this.pendingDuplicates.get(key);
        const result = await this.withTaskEdit<CreateTaskResult>(state, async () => {
          try {
            const taskPath = await duplicateCurrentTask(this.app, document, request, pending);
            this.pendingDuplicates.delete(key);
            new Notice(duplicated);
            return { ok: true, taskPath };
          } catch (error) {
            if (error instanceof PartialTaskCreation) {
              this.pendingDuplicates.set(key, error.receipt);
              return { ok: false, message: error.message, pending: error.receipt };
            }
            if (error instanceof TaskEditError) return { ok: false, message: error.message, pending };
            console.error(duplicateLog, error);
            return { ok: false, message: duplicateFailed, pending };
          }
        });
        return result ?? { ok: false, message: busy, pending };
      },
      onCreateTask: async (request) => {
        const result = await this.withTaskEdit<CreateTaskResult>(state, async () => {
          try {
            const taskPath = await createCurrentTask(this.app, document, request);
            return { ok: true, taskPath };
          } catch (error) {
            if (error instanceof PartialTaskCreation)
              return { ok: false, message: error.message, pending: error.receipt };
            if (error instanceof TaskEditError)
              return { ok: false, message: error.message, pending: request.pending };
            console.error(createLog, error);
            return { ok: false, message: createFailed, pending: request.pending };
          }
        });
        return result ?? { ok: false, message: busy, pending: request.pending };
      },
      onRenameTask: async (request) => {
        const { pending } = request;
        const result = await this.withTaskEdit<RenameTaskResult>(state, async () => {
          try {
            const taskPath = await renameCurrentTask(this.app, document, request);
            return { ok: true, taskPath };
          } catch (error) {
            if (error instanceof PartialTaskSessionEdit)
              return { ok: false, message: error.message, pending: error.receipt, latestSourceMarkdown: error.sourceMarkdown };
            if (error instanceof RenameTaskSourceChanged)
              return { ok: false, message: error.message, latestSourceMarkdown: error.sourceMarkdown, pending };
            if (error instanceof TaskEditError) {
              const isNameTaken = !pending && error.message === occupiedPath;
              return { ok: false, message: isNameTaken ? occupied : error.message, pending };
            }
            console.error(renameLog, error);
            return { ok: false, message: renameFailed, pending };
          }
        });
        return result ?? { ok: false, message: busy, pending };
      },
      onTransferTask: async (request) => {
        const result = await this.withTaskEdit<TransferTaskResult>(state, async () => {
          try {
            const taskPath = await transferCurrentTask(this.app, document, request);
            return { ok: true, taskPath };
          } catch (error) {
            if (error instanceof PartialTaskTransfer)
              return { ok: false, message: error.message, pending: error.receipt };
            if (error instanceof TaskEditError)
              return { ok: false, message: error.message, pending: request.pending };
            console.error(transferLog, error);
            return { ok: false, message: transferFailed, pending: request.pending };
          }
        });
        return result ?? { ok: false, message: busy, pending: request.pending };
      },
      onArchiveTask: async (request) => {
        const result = await this.withTaskEdit<ArchiveTaskResult>(state, async () => {
          try {
            const taskPath = await archiveCurrentTask(this.app, document, request);
            return { ok: true, taskPath };
          } catch (error) {
            if (error instanceof PartialTaskArchive)
              return { ok: false, message: error.message, pending: error.receipt };
            if (error instanceof TaskEditError)
              return { ok: false, message: error.message, pending: request.pending };
            console.error(archiveLog, error);
            return { ok: false, message: archiveFailed, pending: request.pending };
          }
        });
        return result ?? { ok: false, message: busy, pending: request.pending };
      },
    };
  }

  private async runTaskEdit(state: CurrentTasksState, edit: () => Promise<void>, log: string, message: string) {
    await this.withTaskEdit(state, async () => {
      try {
        await edit();
      } catch (error) {
        if (error instanceof TaskEditError) {
          new Notice(error.message);
        } else {
          console.error(log, error);
          new Notice(message);
        }
      }
    });
  }

  private async withTaskEdit<T>(state: CurrentTasksState, edit: () => Promise<T>) {
    if (this.isEditInFlight || !this.root) return;
    this.isEditInFlight = true;
    this.revision++;
    this.render(state);
    try {
      return await edit();
    } finally {
      this.isEditInFlight = false;
      if (this.root) await this.refresh();
    }
  }
}
