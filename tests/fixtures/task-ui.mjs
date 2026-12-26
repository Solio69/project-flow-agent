import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { renameWithAlias } from "./current-tasks-markdown.mjs";
import { recurringCreation } from "./task-creation-sessions.mjs";
import { archiveTaskCase, completionArchiveCase, currentTasksExpected, projectLinkCase, renameTaskCase } from "./scaffold-data.mjs";

const require = createRequire(import.meta.url);
const project = fileURLToPath(new URL("../../", import.meta.url));
const obsidianModule = "obsidian";
const requireComponent = (name) => name === obsidianModule ? {} : require(name);
export const taskComponents = {
  task: "Task",
  create: "dialogs/CreateTaskDialog",
  rename: "dialogs/RenameTaskDialog",
  transfer: "dialogs/TaskTransferDialog",
  history: "dialogs/TaskHistoryDialog",
  toolbar: "TasksToolbar",
  noteLink: "NoteLink",
};

export async function loadTaskComponent(component) {
  const { outputFiles: [bundle] } = await build({
    absWorkingDir: project,
    entryPoints: [`src/pages/current-tasks/ui/${component}/index.ts`],
    bundle: true,
    format: "cjs",
    external: [obsidianModule, "react"],
    write: false,
  });
  const module = { exports: {} };
  runInNewContext(bundle.text, { module, exports: module.exports, require: requireComponent });
  return module.exports;
}

const { completedPath } = completionArchiveCase;
const { taskId } = currentTasksExpected;
const { oldPath, oldTitle } = renameTaskCase;
const { title } = renameWithAlias;
const { note } = projectLinkCase;

function renameCase(notePath, isCompleted, expectedTitle) {
  const task = { id: taskId, title, notePath, link: notePath, completed: isCompleted, line: 6 };
  const mark = isCompleted ? "x" : " ";
  const sourceMarkdown = `---\nperiod_start:\nperiod_end:\n---\n## [[${note.title}]]\n- [${mark}] [[${notePath}|${title}]]`;
  return { selection: { task, project: note, sourceMarkdown }, expectedTitle };
}

export const taskNameField = /<input\b[^>]*\bvalue="([^"]*)"/u;
const recurringPath = recurringCreation.inbox(7);
const recurringTitle = recurringCreation.titleOf(recurringPath);
const recurringTask = { ...renameCase(recurringPath, false, recurringTitle).selection.task, title: recurringTitle, isRecurring: true };
export const sessionDialog = {
  project: { title: note.title, path: recurringCreation.projectPath },
  task: recurringTask,
  duplicate: { initialTitle: recurringTitle, isTitleTaken: () => false },
  label: "Повторяющаяся задача",
  switchOff: /<input(?=[^>]*role="switch")(?![^>]*checked)[^>]*>/u,
  marker: /<span(?=[^>]*role="img")(?=[^>]*aria-label="Повторяющаяся задача")[^>]*>/u,
  save: ">Сохранить</button>",
};
const archivedRename = renameCase(completedPath, true, completionArchiveCase.completedTitle);
const activeRename = renameCase(oldPath, false, oldTitle);
const sessionRename = { selection: { task: recurringTask, project: note }, expectedTitle: recurringTitle };
export const renameDialogCases = [
  archivedRename,
  sessionRename,
  activeRename,
  renameCase(archiveTaskCase.taskPath, true, oldTitle),
];

export const editDialog = {
  heading: "Редактировать задачу",
  active: activeRename.selection,
  existing: sessionRename.selection,
  completed: archivedRename.selection,
  completedSession: { ...sessionRename.selection, task: { ...recurringTask, completed: true } },
  switchOn: /<input(?=[^>]*role="switch")(?=[^>]*checked)[^>]*>/u,
  sessionOnly: "Изменения коснутся только этой сессии.",
  count: "Количество сессий",
};

export const transferDialog = {
  selection: {
    task: recurringTask,
    owner: sessionDialog.project,
    destinations: [{ title: "Блог", path: "Блог/Блог.md" }, { title: "Книги", path: "Книги/Книги.md" }],
  },
  radioWithMark: /<input[^>]*type="radio"[^>]*name="([^"]+)"[^>]*\/?><span class="pfa-icon" aria-hidden="true"><\/span><\/label>/gu,
};

export const pendingTransfer = {
  task: { ...archivedRename.selection.task, isHistoryTransferPending: true },
  action: "Завершить перенос",
  lockedCheckbox: /<input\b(?=[^>]*type="checkbox")(?=[^>]*disabled)[^>]*>/u,
  noteLink: /<a href=/u,
};

export const historyDialogCases = [
  {
    props: { task: pendingTransfer.task },
    heading: "Завершить перенос?",
    detail: `«${title}» уже в истории.`,
    submit: pendingTransfer.action,
  },
  {
    props: { task: { title, line: 6 } },
    heading: "Перенести задачу в историю?",
    detail: `«${title}» будет перенесена в историю.`,
    submit: "Перенести",
  },
  {
    props: {},
    heading: "Перенести выполненные в историю?",
    detail: "Выполненные задачи из обоих списков будут перенесены в историю.",
    submit: "Перенести",
  },
  {
    props: { isCleaning: true },
    heading: "Очистить файлы выполненных задач?",
    detail: "за все периоды, даже если выбран диапазон дат",
    submit: "В корзину",
  },
];
