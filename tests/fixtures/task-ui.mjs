import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { renameWithAlias } from "./current-tasks-markdown.mjs";
import { archiveTaskCase, completionArchiveCase, currentTasksExpected, projectLinkCase, renameTaskCase } from "./scaffold-data.mjs";

const require = createRequire(import.meta.url);
const project = fileURLToPath(new URL("../../", import.meta.url));
const obsidianModule = "obsidian";
const requireComponent = (name) => name === obsidianModule ? {} : require(name);
export const taskComponents = {
  rename: "dialogs/RenameTaskDialog",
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
export const renameDialogCases = [
  renameCase(completedPath, true, title),
  renameCase(oldPath, false, oldTitle),
  renameCase(archiveTaskCase.taskPath, true, oldTitle),
];

export const historyDialogCases = [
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
