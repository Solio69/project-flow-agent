import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { ALERT_ROLE, FOCUS_WITHOUT_SCROLL, OMIT_FROM_TAB_ORDER } from "../../../../shared/lib/dom";
import { CreateTaskDialog, type CreateTaskProject, type RequestCreateTask, type RequestDuplicateTask } from "../dialogs/CreateTaskDialog";
import { TasksList } from "../TasksList";
import { TaskStatistics } from "../TaskStatistics";
import { BackToTop } from "../BackToTop";
import { NoteLink, type OpenNote } from "../NoteLink";
import { RenameTaskDialog, type RenameSelection, type RequestRenameTask } from "../dialogs/RenameTaskDialog";
import { TaskArchiveDialog, type RequestArchiveTask } from "../dialogs/TaskArchiveDialog";
import { DisbandTodayDialog } from "../dialogs/DisbandTodayDialog";
import { TaskTransferDialog, type RequestTransferTask } from "../dialogs/TaskTransferDialog";
import type { ViewPreferences } from "../../model/view-preferences";
import type { ArchiveReceipt, ArchiveSelection, ArchiveTask } from "../../model/task-archive";
import { TaskHistoryDialog } from "../dialogs/TaskHistoryDialog";
import type { HistorySelection, MoveToHistory, RequestTaskHistory } from "../../model/task-history";
import type { SetCompleted } from "../../model/task-completion";
import type { CreateTask } from "../../model/task-create";
import { isDuplicateTitleTaken, type DuplicateSelection, type DuplicateTask } from "../../model/task-duplicate";
import type { CopyTaskPath } from "../../model/task-note-path";
import { canRestoreTaskFocus, focusTaskControl, focusTaskElement } from "../task-focus";
import { PANEL_TITLE_SELECTOR, TASK_MENU_TRIGGER_SELECTOR, TASK_PANEL_SELECTOR, TASK_ROW_PATH_SELECTOR } from "../task-focus.constants";
import type { ReorderTask } from "../../model/task-reorder";
import type { DisbandToday, MoveTask } from "../../model/task-move";
import type { ChangePeriod } from "../../model/task-period";
import type { RenameTask } from "../../model/task-rename";
import type { TransferReceipt, TransferSelection, TransferTask } from "../../model/task-transfer";
import { LOADING_STATUS } from "../../model/view-state.constants";
import { isKindLoading, isKindReady, type CurrentTasksState } from "../../model/view-state";

type CreateFocus = { control: HTMLButtonElement; taskPath?: string };
type TaskControlFocus = { control: HTMLButtonElement; panel: Element | null };
type DuplicateDialogState = DuplicateSelection & TaskControlFocus;
type TaskActionFocus = TaskControlFocus & { isArchived?: boolean };
const SCROLL_TOP = 0;

function getTaskActionFocus(control: HTMLButtonElement): TaskControlFocus {
  return { control, panel: control.closest(TASK_PANEL_SELECTOR) };
}

function focusPanelTitle(panel: Element | null) {
  return focusTaskElement(panel?.querySelector<HTMLHeadingElement>(PANEL_TITLE_SELECTOR));
}

function focusCreatedTask(control: HTMLButtonElement, path: string, selector?: string): boolean {
  const panel = control.closest(TASK_PANEL_SELECTOR);
  const rows = panel?.querySelectorAll<HTMLLIElement>(TASK_ROW_PATH_SELECTOR);
  const row = Array.from(rows ?? []).find(({ dataset: { taskPath } }) => taskPath === path);
  if (selector && focusTaskControl(row?.querySelector<HTMLButtonElement>(selector))) return true;
  if (focusTaskElement(row)) return true;

  return focusPanelTitle(panel);
}

export function CurrentTasks({
  title, state, preferences: { get, subscribe, setCompletedVisible, setProjectsCollapsed }, scrollContainer, onChangePeriod,
  onOpenNote, onOpenSource, onSetCompleted, onMoveTask, onReorderTask, onCreateTask, onRenameTask, onTransferTask, onArchiveTask,
  onCopyTaskPath, onDuplicateTask, onDisbandToday, onMoveToHistory, isStatisticsOpen, statisticsReturnScroll, onOpenStatistics,
}: {
  title: string;
  state: CurrentTasksState;
  preferences: ViewPreferences;
  scrollContainer: HTMLElement;
  isStatisticsOpen: boolean;
  statisticsReturnScroll?: number;
  onOpenStatistics: () => void;
  onOpenNote: OpenNote;
  onOpenSource: () => Promise<void>;
  onChangePeriod?: ChangePeriod;
  onSetCompleted?: SetCompleted;
  onMoveTask?: MoveTask;
  onReorderTask?: ReorderTask;
  onCreateTask?: CreateTask;
  onRenameTask?: RenameTask;
  onTransferTask?: TransferTask;
  onArchiveTask?: ArchiveTask;
  onCopyTaskPath?: CopyTaskPath;
  onDuplicateTask?: DuplicateTask;
  onDisbandToday?: DisbandToday;
  onMoveToHistory?: MoveToHistory;
}) {
  const { showCompleted: isCompletedVisible, collapsedProjects } = useSyncExternalStore(subscribe, get, get);
  const [createProject, setCreateProject] = useState<CreateTaskProject>();
  const [duplicateSelection, setDuplicateSelection] = useState<DuplicateDialogState>();
  const createFocus = useRef<CreateFocus | null>(null);
  const [duplicateFocus, setDuplicateFocus] = useState<CreateFocus & TaskControlFocus>();
  const [renameSelection, setRenameSelection] = useState<RenameSelection>();
  const [archiveSelection, setArchiveSelection] = useState<ArchiveSelection>();
  const [historySelection, setHistorySelection] = useState<{ task?: HistorySelection }>();
  const [isDisbandDialogOpen, setIsDisbandDialogOpen] = useState(false);
  const disbandFocus = useRef<TaskControlFocus | null>(null);
  const taskActionFocus = useRef<TaskActionFocus | null>(null);
  const [transferSelection, setTransferSelection] = useState<TransferSelection>();
  const [lastTransfer, setLastTransfer] = useState<TransferReceipt>();
  const wasStatisticsOpen = useRef(false);
  const statisticsButton = useRef<HTMLButtonElement>(null);
  const statisticsHeading = useRef<HTMLHeadingElement>(null);
  const statisticsId = useId();
  const transferFocus = useRef<TaskActionFocus | null>(null);
  const screen = useRef<HTMLElement>(null);
  const pageHeading = useRef<HTMLHeadingElement>(null);
  const panels = useRef<HTMLDivElement>(null);
  const isReady = isKindReady(state);
  const sourcePath = isReady ? state.document.sourcePath : undefined;
  const sourceNote = { title, link: sourcePath, notePath: sourcePath };
  const hiddenListScrollTop = isStatisticsOpen ? statisticsReturnScroll : undefined;
  useLayoutEffect(() => {
    const isReturningToList = wasStatisticsOpen.current && !isStatisticsOpen;
    wasStatisticsOpen.current = isStatisticsOpen;
    if (isStatisticsOpen) {
      scrollContainer.scrollTop = SCROLL_TOP;
      focusTaskElement(statisticsHeading.current, FOCUS_WITHOUT_SCROLL);
    } else if (isReturningToList) {
      if (statisticsReturnScroll !== undefined) scrollContainer.scrollTop = statisticsReturnScroll;
      if (!focusTaskControl(statisticsButton.current, FOCUS_WITHOUT_SCROLL))
        focusTaskElement(pageHeading.current, FOCUS_WITHOUT_SCROLL);
    }
  }, [isStatisticsOpen, scrollContainer, statisticsReturnScroll]);
  const requestCreateTask: RequestCreateTask | undefined = onCreateTask
    ? (project, control) => {
      createFocus.current = { control };
      setCreateProject(project);
    }
    : undefined;
  const requestRenameTask: RequestRenameTask | undefined = isReady && onRenameTask
    ? (task, project, control) => {
      taskActionFocus.current = getTaskActionFocus(control);
      const { document: { sourceMarkdown } } = state;
      setRenameSelection({ task, project, sourceMarkdown });
    }
    : undefined;
  const requestTransferTask: RequestTransferTask | undefined = onTransferTask
    ? (selection, control) => {
      transferFocus.current = getTaskActionFocus(control);
      setLastTransfer(undefined);
      setTransferSelection(selection);
    }
    : undefined;
  const requestArchiveTask: RequestArchiveTask | undefined = onArchiveTask
    ? (selection, control) => {
      taskActionFocus.current = getTaskActionFocus(control);
      setArchiveSelection(selection);
    }
    : undefined;
  const requestDuplicateTask: RequestDuplicateTask | undefined = onDuplicateTask
    ? (selection, control) => setDuplicateSelection({ ...selection, ...getTaskActionFocus(control) })
    : undefined;
  const requestHistory: RequestTaskHistory | undefined = onMoveToHistory
    ? (control, task) => {
      taskActionFocus.current = getTaskActionFocus(control);
      setHistorySelection({ task });
    }
    : undefined;
  const requestDisbandToday = onDisbandToday
    ? (control: HTMLButtonElement) => {
      disbandFocus.current = getTaskActionFocus(control);
      setIsDisbandDialogOpen(true);
    }
    : undefined;

  useLayoutEffect(() => {
    const { current: pending } = disbandFocus;
    if (isDisbandDialogOpen || !pending) return;
    disbandFocus.current = null;
    const { control, panel } = pending;
    if (!canRestoreTaskFocus(control) || focusTaskControl(control, FOCUS_WITHOUT_SCROLL)) return;
    if (!focusTaskElement(panel?.querySelector<HTMLHeadingElement>(PANEL_TITLE_SELECTOR), FOCUS_WITHOUT_SCROLL))
      focusTaskElement(pageHeading.current, FOCUS_WITHOUT_SCROLL);
  }, [isDisbandDialogOpen]);

  useLayoutEffect(() => {
    if (duplicateSelection || !duplicateFocus) return;
    const { control, panel, taskPath } = duplicateFocus;
    setDuplicateFocus(undefined);
    if (!canRestoreTaskFocus(control)) return;
    if (taskPath && focusCreatedTask(control, taskPath, TASK_MENU_TRIGGER_SELECTOR)) return;
    if (focusTaskControl(control)) return;
    if (!focusPanelTitle(panel)) focusTaskElement(pageHeading.current);
  }, [duplicateSelection, duplicateFocus]);

  useLayoutEffect(() => {
    const { current: pending } = createFocus;
    if (createProject || !pending) return;

    const { control, taskPath } = pending;
    const { disabled: isDisabled, isConnected } = control;
    if (!onCreateTask && isConnected && isDisabled) return;
    createFocus.current = null;
    if (!canRestoreTaskFocus(control)) return;
    if (taskPath && focusCreatedTask(control, taskPath)) return;
    focusTaskControl(control);
  }, [createProject, onCreateTask]);

  useLayoutEffect(() => {
    const { current: pending } = taskActionFocus;
    if (renameSelection || archiveSelection || historySelection || !pending) return;

    const { control, panel, isArchived } = pending;
    taskActionFocus.current = null;
    if (!canRestoreTaskFocus(control)) return;
    const isTriggerFocused = !isArchived && focusTaskControl(control);
    if (isTriggerFocused) return;
    if (!focusPanelTitle(panel)) focusTaskElement(pageHeading.current);
  }, [archiveSelection, historySelection, renameSelection]);

  useLayoutEffect(() => {
    const { current: pending } = transferFocus;
    if (transferSelection || !pending) return;

    const { control, panel } = pending;
    transferFocus.current = null;
    if (!canRestoreTaskFocus(control) || focusTaskControl(control)) return;

    const panels = screen.current?.querySelectorAll<HTMLElement>(TASK_PANEL_SELECTOR);
    const destination = lastTransfer && Array.from(panels ?? []).find(({ dataset: { projectPath } }) =>
      projectPath === lastTransfer.projectPath);
    if (!focusPanelTitle(destination ?? panel)) focusTaskElement(pageHeading.current);
  }, [lastTransfer, transferSelection]);

  function closeCreateDialog(taskPath?: string) {
    const { current: pending } = createFocus;
    if (pending) pending.taskPath = taskPath;
    setCreateProject(undefined);
  }

  function renderDuplicateDialog() {
    if (!duplicateSelection) return;
    const { task, project, ...focus } = duplicateSelection;
    const { path } = project;
    const createCopy: CreateTask | undefined = onDuplicateTask
      ? ({ title }) => onDuplicateTask({ task, title })
      : undefined;
    const isTitleTaken = (title: string) => isReady && isDuplicateTitleTaken(state.document.groups, path, title);

    function handleDuplicateClose(taskPath?: string) {
      setDuplicateFocus({ ...focus, taskPath });
      setDuplicateSelection(undefined);
    }

    return (
      <CreateTaskDialog
        project={project}
        createTask={createCopy}
        duplicate={{ initialTitle: task.title, isTitleTaken }}
        onClose={handleDuplicateClose}
      />
    );
  }

  function closeTransferDialog(result?: TransferReceipt) {
    setLastTransfer(result);
    setTransferSelection(undefined);
  }

  function closeArchiveDialog(result?: ArchiveReceipt) {
    const { current: pending } = taskActionFocus;
    if (pending) pending.isArchived = Boolean(result);
    setArchiveSelection(undefined);
  }

  function renderContent() {
    if (isReady) {
      const { document } = state;
      return (
        <TasksList
          document={document}
          panelsRef={panels}
          onChangePeriod={onChangePeriod}
          showCompleted={isCompletedVisible}
          onShowCompletedChange={setCompletedVisible}
          collapsedProjects={collapsedProjects}
          onProjectsCollapsed={setProjectsCollapsed}
          onOpenNote={onOpenNote}
          onSetCompleted={onSetCompleted}
          onMoveTask={onMoveTask}
          onReorderTask={onReorderTask}
          onRequestCreateTask={requestCreateTask}
          onRequestRenameTask={requestRenameTask}
          onRequestTransferTask={requestTransferTask}
          onRequestArchiveTask={requestArchiveTask}
          onRequestHistory={requestHistory}
          onRequestDuplicateTask={requestDuplicateTask}
          onCopyTaskPath={onCopyTaskPath}
          onRequestDisbandToday={requestDisbandToday}
          lastTransfer={lastTransfer}
          onOpenStatistics={onOpenStatistics}
          statisticsId={statisticsId}
          statisticsButton={statisticsButton}
        />
      );
    }

    const { role, message } = isKindLoading(state)
      ? LOADING_STATUS
      : { role: ALERT_ROLE, message: state.message };
    return <p className="pfa-view-message" role={role}>{message}</p>;
  }

  return (
    <section className="pfa-current-tasks" ref={screen}>
      <div hidden={isStatisticsOpen}>
        <header className="pfa-page-heading">
          <h2 ref={pageHeading} tabIndex={OMIT_FROM_TAB_ORDER}>
            <NoteLink note={sourceNote} onOpenNote={onOpenSource} />
          </h2>
        </header>
        {renderContent()}
        <BackToTop
          container={scrollContainer}
          heading={pageHeading}
          page={screen}
          panels={panels}
          isListVisible={isReady && !isStatisticsOpen}
          hiddenListScrollTop={hiddenListScrollTop}
        />
      </div>
      <div id={statisticsId} hidden={!isStatisticsOpen}>
        {isStatisticsOpen && (
          <TaskStatistics
            document={isReady ? state.document : undefined}
            headingRef={statisticsHeading}
          />
        )}
      </div>
      {createProject && (
        <CreateTaskDialog project={createProject} createTask={onCreateTask} onClose={closeCreateDialog} />
      )}
      {renderDuplicateDialog()}
      {renameSelection && (
        <RenameTaskDialog selection={renameSelection} renameTask={onRenameTask} onClose={() => setRenameSelection(undefined)} />
      )}
      {transferSelection && (
        <TaskTransferDialog selection={transferSelection} transferTask={onTransferTask} onClose={closeTransferDialog} />
      )}
      {archiveSelection && (
        <TaskArchiveDialog selection={archiveSelection} archiveTask={onArchiveTask} onClose={closeArchiveDialog} />
      )}
      {historySelection && (
        <TaskHistoryDialog task={historySelection.task} moveToHistory={onMoveToHistory} onClose={() => setHistorySelection(undefined)} />
      )}
      {isDisbandDialogOpen && (
        <DisbandTodayDialog disbandToday={onDisbandToday} onClose={() => setIsDisbandDialogOpen(false)} />
      )}
    </section>
  );
}
