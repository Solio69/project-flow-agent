import type { App, TFile } from "obsidian";
import { resolveLink } from "../../../../shared/api/obsidian";
import { filenameAt, noteName, VAULT_PATH_SEPARATOR, vaultParentPath } from "../../../../shared/lib/note-path";
import type { LinkedTaskGroup, TasksSnapshot } from "../../model/linked-tasks";
import { MIN_SESSION_COUNT, newTaskNote, PROJECT_INBOX, sessionBaseTitle, taskFilename, TASK_CREATE_COPY, type CreatedNote } from "../../model/task-create";
import { GENERATED_SESSION_ID } from "../../model/task-create/constants";
import { TASK_EDIT_COPY, TaskEditError, type EditableTask } from "../../model/task-edit";
import { isTodayGroup } from "../../model/task-group";
import { PROJECT_WORK } from "../../model/task-move";
import { describeTaskProjects } from "../../model/task-projects";
import { assertRenameCasing, toggleSessionTitle, type EditTaskSessionsReceipt, type RenameTaskRequest } from "../../model/task-rename";
import { EDIT_SESSIONS_COPY } from "../../model/task-rename/edit-sessions.constants";
import { chooseSessionFilename, isSessionFilename } from "../create-task/session-filename";
import { createTaskReferenceMatcher } from "../create-task/task-reference";
import { assertCurrentSource, requireSource } from "../source-note";

const { invalidSessionCount, occupiedPath, projectMissing, inboxMissing } = TASK_CREATE_COPY;
const { taskChanged } = TASK_EDIT_COPY;
const { changed } = EDIT_SESSIONS_COPY;

export type EditSelection = { row: EditableTask; group: LinkedTaskGroup; file: TFile };

function resolveEditContext(app: App, snapshot: TasksSnapshot, notePath: string, isToday: boolean, isInboxRequired: boolean) {
  const { groups, sourcePath } = snapshot;
  const { vault } = app;
  const owner = describeTaskProjects(groups, notePath)?.owner;
  const projectPath = owner?.path;
  const projectFolder = projectPath && vaultParentPath(projectPath);
  if (!projectPath || !projectFolder) throw new TaskEditError(projectMissing);
  const project = groups.find((group) => group.notePath === projectPath);
  const projectFile = vault.getFileByPath(projectPath);
  if (!project?.link || !projectFile) throw new TaskEditError(projectMissing);
  const source = requireSource(app, sourcePath);
  const folderPath = isToday ? `${projectFolder}${VAULT_PATH_SEPARATOR}${PROJECT_WORK}` : vaultParentPath(notePath);
  const folder = folderPath && vault.getFolderByPath(folderPath);
  if (!folderPath || !folder) throw new TaskEditError(taskChanged);
  const inboxPath = `${projectFolder}${VAULT_PATH_SEPARATOR}${PROJECT_INBOX}`;
  const inbox = isInboxRequired ? vault.getFolderByPath(inboxPath) : undefined;
  if (isInboxRequired && !inbox) throw new TaskEditError(inboxMissing);
  const { link } = project;
  const assertCurrent = () => {
    assertCurrentSource(app, source, sourcePath);
    const isProjectCurrent = projectFile.path === projectPath && resolveLink(app, sourcePath, link).file === projectFile;
    const isFolderCurrent = vault.getFolderByPath(folderPath) === folder;
    const isInboxCurrent = !inbox || vault.getFolderByPath(inboxPath) === inbox;
    if (!isProjectCurrent || !isFolderCurrent || !isInboxCurrent) throw new TaskEditError(projectMissing);
  };
  return { source, project, projectPath, projectFolder, folderPath, inboxPath, assertCurrent };
}

function editedTitle({ task, title, isRecurring }: RenameTaskRequest) {
  return isRecurring ? sessionBaseTitle(title) : toggleSessionTitle(task, title, false);
}

function numberOfSessions({ isRecurring, sessionCount }: RenameTaskRequest) {
  if (!isRecurring) {
    if (sessionCount !== undefined) throw new TaskEditError(invalidSessionCount);
    return MIN_SESSION_COUNT;
  }
  if (sessionCount === undefined || !Number.isSafeInteger(sessionCount) || sessionCount < MIN_SESSION_COUNT)
    throw new TaskEditError(invalidSessionCount);
  return sessionCount;
}

async function planEdit(
  app: App, snapshot: TasksSnapshot, request: RenameTaskRequest, { group, row, file }: EditSelection,
  context: ReturnType<typeof resolveEditContext>, title: string, sessionCount: number,
): Promise<EditTaskSessionsReceipt> {
  const { id, notePath, link: originalLink } = row;
  const { groups, sourcePath } = snapshot;
  const { vault } = app;
  const { folderPath, inboxPath, projectFolder, projectPath } = context;
  const isRecurring = request.isRecurring === true;
  const reservedFilenames = new Set<string>();
  const notes: CreatedNote[] = [];
  function isOccupiedInList(path: string) {
    const matches = createTaskReferenceMatcher(app, sourcePath, path, noteName(path));
    return groups.some(({ tasks }) => tasks.some((task) => task.id !== id && matches(task)));
  }
  async function nextPath(folder: string, excludePath?: string) {
    while (true) {
      const filename = await chooseSessionFilename(vault, projectFolder, title, { reservedFilenames, excludePath });
      reservedFilenames.add(filename);
      const path = `${folder}${VAULT_PATH_SEPARATOR}${filename}`;
      if (!isOccupiedInList(path)) return path;
    }
  }
  const taskPath = isRecurring ? await nextPath(folderPath, notePath) : `${folderPath}${VAULT_PATH_SEPARATOR}${taskFilename(title)}`;
  assertRenameCasing(notePath, taskPath);
  if (!isRecurring && isOccupiedInList(taskPath)) throw new TaskEditError(occupiedPath);
  while (notes.length < sessionCount - MIN_SESSION_COUNT) {
    const path = await nextPath(inboxPath);
    const { id: sessionId } = newTaskNote(true);
    notes.push({ path, id: sessionId });
  }
  return {
    task: { id, notePath }, sourcePath, projectPath, groupLink: group.link, originalLink, originalCreatedAt: file.stat.ctime,
    isToday: isTodayGroup(group),
    title, isRecurring, sessionCount, taskPath, notes, createdPaths: [], linkedPaths: [], isOriginalEdited: false,
  };
}

function validatePlan(
  plan: EditTaskSessionsReceipt, request: RenameTaskRequest, context: ReturnType<typeof resolveEditContext>,
  sourcePath: string, title: string, sessionCount: number,
) {
  const { task, isRecurring, notes, taskPath, createdPaths, linkedPaths } = plan;
  const isSameTask = task.id === request.task.id && task.notePath === request.task.notePath;
  const isSameDraft = plan.title === title && plan.sessionCount === sessionCount && isRecurring === request.isRecurring;
  const isSameSource = plan.sourcePath === sourcePath && plan.projectPath === context.projectPath;
  const filename = filenameAt(taskPath);
  const isDestinationValid = vaultParentPath(taskPath) === context.folderPath &&
    (isRecurring ? isSessionFilename(title, filename) : filename === taskFilename(title));
  if (!isSameTask || !isSameDraft || !isSameSource || !isDestinationValid || notes.length !== sessionCount - MIN_SESSION_COUNT)
    throw new TaskEditError(changed);
  const ids = new Set([task.id]);
  const paths = new Set([taskPath]);
  for (const { id, path } of notes) {
    const isInInbox = vaultParentPath(path) === context.inboxPath && isSessionFilename(title, filenameAt(path));
    if (!isInInbox || !GENERATED_SESSION_ID.test(id) || ids.has(id) || paths.has(path)) throw new TaskEditError(changed);
    ids.add(id);
    paths.add(path);
  }
  paths.delete(taskPath);
  if ([...createdPaths, ...linkedPaths].some((path) => !paths.has(path))) throw new TaskEditError(changed);
}

export async function prepareSessionEdit(
  app: App, snapshot: TasksSnapshot, request: RenameTaskRequest, selection?: EditSelection,
) {
  const { pending, task } = request;
  const isToday = pending?.isToday ?? Boolean(selection && isTodayGroup(selection.group));
  const title = editedTitle(request);
  taskFilename(title);
  const sessionCount = numberOfSessions(request);
  const isInboxRequired = sessionCount > MIN_SESSION_COUNT;
  const context = resolveEditContext(app, snapshot, task.notePath, isToday, isInboxRequired);
  const plan = pending ?? (selection && await planEdit(app, snapshot, request, selection, context, title, sessionCount));
  if (!plan) throw new TaskEditError(changed);
  validatePlan(plan, request, context, snapshot.sourcePath, title, sessionCount);
  return { plan, context };
}
