import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { FOCUS_WITHOUT_SCROLL, OMIT_FROM_TAB_ORDER } from "../../../../shared/lib/dom";
import { CreateTaskDialog, type CreateTaskProject, type RequestCreateTask, type RequestDuplicateTask } from "../dialogs/CreateTaskDialog";
import { TasksList } from "../TasksList";
import { TaskStatistics } from "../TaskStatistics";
import { TaskHistory, type HistoryPosition, type OpenHistoryNote } from "../TaskHistory";
import { BackToTop } from "../BackToTop";
import { NoteLink, type OpenNote } from "../NoteLink";
import { RenameTaskDialog, type RenameSelection, type RequestRenameTask } from "../dialogs/RenameTaskDialog";
import { TaskArchiveDialog, type RequestArchiveTask } from "../dialogs/TaskArchiveDialog";
import { DisbandTodayDialog } from "../dialogs/DisbandTodayDialog";
import { TaskTransferDialog, type RequestTransferTask } from "../dialogs/TaskTransferDialog";
import type { ViewPreferences } from "../../model/view-preferences";
import type { ArchiveReceipt, ArchiveSelection, ArchiveTask } from "../../model/task-archive";
import { TaskHistoryDialog } from "../dialogs/TaskHistoryDialog";
import type { CleanCompleted, HistorySelection, MoveToHistory, RequestTaskHistory } from "../../model/task-history";
import type { SetCompleted } from "../../model/task-completion";
import type { CreateTask } from "../../model/task-create";
import { isDuplicateTitleTaken, type DuplicateSelection, type DuplicateTask } from "../../model/task-duplicate";
import type { CopyTaskPath } from "../../model/task-note-path";
import { canRestoreTaskFocus, focusTaskControl, focusTaskElement } from "../task-focus";
import { PANEL_TITLE_SELECTOR, TASK_MENU_TRIGGER_SELECTOR, TASK_PANEL_SELECTOR, TASK_ROW_PATH_SELECTOR } from "../task-focus.constants";
import type { ReorderTask } from "../../model/task-reorder";
import type { ReorderProject } from "../../model/project-reorder";
import type { DisbandToday, MoveTask } from "../../model/task-move";
import type { ChangePeriod } from "../../model/task-period";
import { editableTaskTitle, type RenameTask } from "../../model/task-rename";
import type { TransferReceipt, TransferSelection, TransferTask } from "../../model/task-transfer";
import { isKindReady, taskReadStatus, type CurrentTasksState } from "../../model/view-state";
import type { TaskPeriod } from "../../model/types";
import { HISTORY_SCREEN, STATISTICS_SCREEN, type Subpage } from "../current-tasks-view.constants";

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
  onOpenNote, onOpenSource, onSetCompleted, onMoveTask, onReorderTask, onReorderProject, onCreateTask, onRenameTask, onTransferTask, onArchiveTask,
  onCopyTaskPath, onDuplicateTask, onDisbandToday, onMoveToHistory, onCleanCompleted, isStatisticsOpen, statisticsReturnScroll, onOpenStatistics,
  isHistoryOpen, historyReturnScroll, historyPeriod, historyPosition, onOpenHistory, onBackFromHistory, onChangeHistoryPeriod, onOpenHistoryNote,
}: {
  title: string;
  state: CurrentTasksState;
  preferences: ViewPreferences;
  scrollContainer: HTMLElement;
  isStatisticsOpen: boolean;
  statisticsReturnScroll?: number;
  onOpenStatistics: () => void;
  isHistoryOpen: boolean;
  historyReturnScroll?: number;
  historyPeriod?: TaskPeriod;
  historyPosition?: HistoryPosition;
  onOpenHistory: () => void;
  onBackFromHistory: () => void;
  onChangeHistoryPeriod: ChangePeriod;
  onOpenHistoryNote: OpenHistoryNote;
  onOpenNote: OpenNote;
  onOpenSource: () => Promise<void>;
  onChangePeriod?: ChangePeriod;
  onSetCompleted?: SetCompleted;
  onMoveTask?: MoveTask;
  onReorderTask?: ReorderTask;
  onReorderProject?: ReorderProject;
  onCreateTask?: CreateTask;
  onRenameTask?: RenameTask;
  onTransferTask?: TransferTask;
  onArchiveTask?: ArchiveTask;
  onCopyTaskPath?: CopyTaskPath;
  onDuplicateTask?: DuplicateTask;
  onDisbandToday?: DisbandToday;
  onMoveToHistory?: MoveToHistory;
  onCleanCompleted?: CleanCompleted;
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
  const previousSubpage = useRef<Subpage>(undefined);
  const statisticsButton = useRef<HTMLButtonElement>(null);
  const statisticsHeading = useRef<HTMLHeadingElement>(null);
  const statisticsId = useId();
  const historyButton = useRef<HTMLButtonElement>(null);
  const historyId = useId();
  const transferFocus = useRef<TaskActionFocus | null>(null);
  const screen = useRef<HTMLElement>(null);
  const pageHeading = useRef<HTMLHeadingElement>(null);
  const panels = useRef<HTMLDivElement>(null);
  const isReady = isKindReady(state);
  const taskDocument = isReady ? state.document : undefined;
  const { sourcePath, period } = taskDocument ?? {};
  const sourceNote = { title, link: sourcePath, notePath: sourcePath };
  const isListHidden = isHistoryOpen || isStatisticsOpen;
  const hiddenListScrollTop = isHistoryOpen ? historyReturnScroll : isStatisticsOpen ? statisticsReturnScroll : undefined;

  useLayoutEffect(() => {
    const selected = historySelection?.task;
    if (!isReady || !selected || selected.isHistoryTransferPending) return;
    const { id, notePath, title } = selected;
    const isPending = state.document.groups.some(({ tasks }) => tasks.some((task) =>
      task.isHistoryTransferPending && task.id === id && task.notePath === notePath && task.title === title));
    if (isPending) setHistorySelection({ task: { ...selected, isHistoryTransferPending: true } });
  }, [historySelection, isReady, state]);

  useLayoutEffect(() => {
    const previous = previousSubpage.current;
    previousSubpage.current = isHistoryOpen ? HISTORY_SCREEN : isStatisticsOpen ? STATISTICS_SCREEN : undefined;
    if (isStatisticsOpen) {
      scrollContainer.scrollTop = SCROLL_TOP;
      focusTaskElement(statisticsHeading.current, FOCUS_WITHOUT_SCROLL);
    } else if (!isHistoryOpen && previous) {
      const scrollTop = previous === HISTORY_SCREEN ? historyReturnScroll : statisticsReturnScroll;
      const trigger = previous === HISTORY_SCREEN ? historyButton.current : statisticsButton.current;
      if (scrollTop !== undefined) scrollContainer.scrollTop = scrollTop;
      if (!focusTaskControl(trigger, FOCUS_WITHOUT_SCROLL))
        focusTaskElement(pageHeading.current, FOCUS_WITHOUT_SCROLL);
    }
  }, [isHistoryOpen, isStatisticsOpen, scrollContainer, statisticsReturnScroll, historyReturnScroll]);
  const requestCreateTask: RequestCreateTask | undefined = onCreateTask
    ? (project, control) => {
      createFocus.current = { control };
      setCreateProject(project);
    }
    : undefined;
  const requestRenameTask: RequestRenameTask | undefined = isReady && onRenameTask
    ? (selection, control) => {
      taskActionFocus.current = getTaskActionFocus(control);
      const { document: { sourceMarkdown } } = state;
      setRenameSelection({ ...selection, sourceMarkdown });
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
    const inputTitle = (title: string) => editableTaskTitle(task, title);
    const isTitleTaken = (title: string) => isReady && [title, inputTitle(title)]
      .some((value) => isDuplicateTitleTaken(state.document.groups, path, value));

    function handleDuplicateClose(taskPath?: string) {
      setDuplicateFocus({ ...focus, taskPath });
      setDuplicateSelection(undefined);
    }

    return (
      <CreateTaskDialog
        project={project}
        createTask={createCopy}
        duplicate={{ initialTitle: task.title, isTitleTaken, inputTitle }}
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
          onReorderProject={onReorderProject}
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
          onOpenHistory={onOpenHistory}
          historyId={historyId}
          historyButton={historyButton}
        />
      );
    }

    const { role, message } = taskReadStatus(state);
    return <p className="pfa-view-message" role={role}>{message}</p>;
  }

  return (
    <section className="pfa-current-tasks" ref={screen}>
      <div hidden={isListHidden}>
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
          isListVisible={isReady && !isListHidden}
          hiddenListScrollTop={hiddenListScrollTop}
        />
      </div>
      <div id={historyId} hidden={!isHistoryOpen}>
        {isHistoryOpen && <TaskHistory
          state={state}
          period={historyPeriod}
          position={historyPosition}
          scrollContainer={scrollContainer}
          onChangePeriod={onChangeHistoryPeriod}
          onOpenNote={onOpenHistoryNote}
          onBack={onBackFromHistory}
          onCleanCompleted={onCleanCompleted}
        />}
      </div>
      <div id={statisticsId} hidden={!isStatisticsOpen}>
        {isStatisticsOpen && (
          <TaskStatistics
            document={taskDocument}
            headingRef={statisticsHeading}
          />
        )}
      </div>
      {createProject && (
        <CreateTaskDialog
          project={createProject}
          period={period}
          createTask={onCreateTask}
          onClose={closeCreateDialog}
        />
      )}
      {renderDuplicateDialog()}
      {renameSelection && (
        <RenameTaskDialog
          selection={renameSelection}
          period={period}
          renameTask={onRenameTask}
          onClose={() => setRenameSelection(undefined)}
        />
      )}
      {transferSelection && (
        <TaskTransferDialog selection={transferSelection} transferTask={onTransferTask} onClose={closeTransferDialog} />
      )}
      {archiveSelection && (
        <TaskArchiveDialog selection={archiveSelection} archiveTask={onArchiveTask} onClose={closeArchiveDialog} />
      )}
      {historySelection && (
        <TaskHistoryDialog task={historySelection.task} onConfirm={onMoveToHistory} onClose={() => setHistorySelection(undefined)} />
      )}
      {isDisbandDialogOpen && (
        <DisbandTodayDialog disbandToday={onDisbandToday} onClose={() => setIsDisbandDialogOpen(false)} />
      )}
    </section>
  );
}
