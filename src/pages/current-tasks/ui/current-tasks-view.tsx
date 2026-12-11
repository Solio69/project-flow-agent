import { ItemView, Notice, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import { createRoot, type Root } from "react-dom/client";
import { isFiniteNumber, isRecord } from "../../../shared/lib";
import { noteName } from "../../../shared/lib/note-path";
import { CurrentTasks } from "./CurrentTasks";
import { collectTaskPanels, type ViewPreferences } from "../model/view-preferences";
import { ERROR_COPY, RESTORING_STATISTICS_SCREEN, STATISTICS_SCREEN } from "./current-tasks-view.constants";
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
import { HISTORY_COPY, type MoveToHistory } from "../model/task-history";
import { DISBAND_TODAY_COPY, type DisbandToday, type MoveTask } from "../model/task-move";
import { NOTE_PATH_COPY, type CopyTaskPath } from "../model/task-note-path";
import { PERIOD_WRITE_COPY, type ChangePeriod, type PeriodChangeResult } from "../model/task-period";
import { RenameTaskSourceChanged, TASK_RENAME_COPY, type RenameTask, type RenameTaskResult } from "../model/task-rename";
import { PartialTaskTransfer, TASK_TRANSFER_COPY, type TransferTask, type TransferTaskResult } from "../model/task-transfer";
import type { ReorderTask } from "../model/task-reorder";
import { isKindReady, type CurrentTasksState } from "../model/view-state";
import { CURRENT_TASKS_STATE } from "../model/view-state.constants";

const { loading, error: errorState, ready } = CURRENT_TASKS_STATE;
const {
  sourceMissing, sourceUnreadable, noteOpenFailed, readLog, openLog, periodLog, copyPathLog, duplicateLog,
  completionLog, completionFailed, moveLog, moveFailed, reorderLog, reorderFailed, createLog, renameLog, transferLog, archiveLog,
  statisticsNavigationFailed, statisticsNavigationLog, disbandLog,
} = ERROR_COPY;
const { failed: createFailed, busy } = TASK_CREATE_COPY;
const { failed: renameFailed } = TASK_RENAME_COPY;
const { failed: transferFailed } = TASK_TRANSFER_COPY;
const { failed: archiveFailed } = TASK_ARCHIVE_COPY;
const { failed: periodFailed, staleDraft } = PERIOD_WRITE_COPY;
const { success: copiedPath, failed: copyPathFailed } = NOTE_PATH_COPY;
const { success: duplicated, failed: duplicateFailed } = DUPLICATE_TASK_COPY;
const { success: disbanded, failed: disbandFailed } = DISBAND_TODAY_COPY;

type TaskEditHandlers = {
  onChangePeriod?: ChangePeriod;
  onSetCompleted?: SetCompleted;
  onMoveTask?: MoveTask;
  onDisbandToday?: DisbandToday;
  onReorderTask?: ReorderTask;
  onCreateTask?: CreateTask;
  onRenameTask?: RenameTask;
  onTransferTask?: TransferTask;
  onArchiveTask?: ArchiveTask;
  onMoveToHistory?: MoveToHistory;
  onDuplicateTask?: DuplicateTask;
};

export class CurrentTasksView extends ItemView {
  navigation = true;

  private root?: Root;
  private state: CurrentTasksState = { kind: loading };
  private screen?: typeof STATISTICS_SCREEN | typeof RESTORING_STATISTICS_SCREEN;
  private statisticsListEntry?: { scrollTop?: number };
  private stopWatching?: () => void;
  private relatedPaths = new Set<string>();
  private readingPaths?: ReadonlySet<string>;
  private missingHistoryTargets = new Set<string>();
  private readingHistoryTargets?: ReadonlySet<string>;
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

  private get isStatisticsOpen(): boolean {
    return this.screen === STATISTICS_SCREEN;
  }

  override getState(): Record<string, unknown> {
    return this.isStatisticsOpen ? { screen: STATISTICS_SCREEN } : {};
  }

  override async setState(state: unknown, result: ViewStateResult): Promise<void> {
    await super.setState(state, result);
    const wasStatisticsOpen = this.isStatisticsOpen;
    const isStatisticsRequested = isRecord(state) && state.screen === STATISTICS_SCREEN;
    const statisticsScreen = this.statisticsListEntry ? STATISTICS_SCREEN : RESTORING_STATISTICS_SCREEN;
    this.screen = isStatisticsRequested ? statisticsScreen : undefined;
    const { isStatisticsOpen } = this;
    if (isStatisticsOpen === wasStatisticsOpen) return;

    if (isStatisticsOpen) {
      this.statisticsListEntry = { scrollTop: this.contentEl.scrollTop };
      result.history = true;
    }
    this.render();
  }

  override getEphemeralState(): Record<string, unknown> {
    const state = super.getEphemeralState();
    const { isStatisticsOpen, statisticsListEntry } = this;
    return isStatisticsOpen && statisticsListEntry ? { ...state, statisticsListEntry } : state;
  }

  override setEphemeralState(state: unknown): void {
    super.setEphemeralState(state);
    if (this.screen !== RESTORING_STATISTICS_SCREEN || !isRecord(state)) return;

    const { statisticsListEntry } = state;
    if (!isRecord(statisticsListEntry)) return;
    const { scrollTop } = statisticsListEntry;
    this.statisticsListEntry = { scrollTop: isFiniteNumber(scrollTop) ? scrollTop : undefined };
    this.screen = STATISTICS_SCREEN;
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
        return Boolean(name && (this.missingHistoryTargets.has(name) || this.readingHistoryTargets?.has(name)));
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
    this.missingHistoryTargets.clear();
    this.readingHistoryTargets = undefined;
    this.root?.unmount();
    this.root = undefined;
  }

  private async refresh(): Promise<void> {
    const revision = ++this.revision;
    const readingPaths = new Set<string>();
    const readingHistoryTargets = new Set<string>();
    this.readingPaths = readingPaths;
    this.readingHistoryTargets = readingHistoryTargets;
    let state: CurrentTasksState;
    try {
      const document = await readCurrentTasks(this.app, (path) => { readingPaths.add(path); }, {
        onMissingHistoryLink: (link) => {
          const name = noteName(link)?.toLowerCase();
          if (name) readingHistoryTargets.add(name);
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
    this.missingHistoryTargets = readingHistoryTargets;
    this.readingHistoryTargets = undefined;
    if (isKindReady(state)) {
      const { groups } = state.document;
      void this.preferences.migrateCollapsedProjects(groups);
    }
    this.render(state);
  }

  private render(state = this.state): void {
    this.state = state;
    const onOpenStatistics = async () => {
      this.statisticsListEntry ??= { scrollTop: this.contentEl.scrollTop };
      try {
        await this.leaf.setViewState({ type: CURRENT_TASKS_VIEW, state: { screen: STATISTICS_SCREEN } });
      } catch (error) {
        console.error(statisticsNavigationLog, error);
        new Notice(statisticsNavigationFailed);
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
        isStatisticsOpen={this.isStatisticsOpen}
        statisticsReturnScroll={this.statisticsListEntry?.scrollTop}
        onOpenStatistics={onOpenStatistics}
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
        const result = await this.withTaskEdit<RenameTaskResult>(state, async () => {
          try {
            const taskPath = await renameCurrentTask(this.app, document, request);
            return { ok: true, taskPath };
          } catch (error) {
            if (error instanceof RenameTaskSourceChanged)
              return { ok: false, message: error.message, latestSourceMarkdown: error.sourceMarkdown };
            if (error instanceof TaskEditError) return { ok: false, message: error.message };
            console.error(renameLog, error);
            return { ok: false, message: renameFailed };
          }
        });
        return result ?? { ok: false, message: busy };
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
