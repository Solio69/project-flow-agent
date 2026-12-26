import { createCurrentTasksFixture } from "./current-tasks.mjs";
import { countLabels, transferTaskCases } from "./current-tasks-markdown.mjs";
import { createTaskCase, transferTaskCase } from "./scaffold-data.mjs";
import { recurringCreation } from "./task-creation-sessions.mjs";

const { markdown } = transferTaskCases[1];
const { title, request, projectPath, sessionPath, inbox, work, link, row } = recurringCreation;
const renamed = "Сессия встреч";
const foreign = "Чужая заметка";
const taskRow = /^-\s+\[ \]\s+\[\[Мастерская\/project inbox\/Черновик[^\r\n]*/mu;
const other = (number) => sessionPath(transferTaskCase.inboxPath, number);
const otherWork = (number) => sessionPath("Блог/work", number);
const noteId = (number) => `tsk_session_${number}`;
const body = (number) => `---\nid: ${noteId(number)}\nrecurring: true\n---\n\nСодержание ${number}\n`;
const activeRow = (number) => row(inbox(number));
const source = (numbers) => markdown.replace(taskRow, numbers.map(activeRow).join("\r\n"));

export const sessionCountChanges = {
  project: "Мастерская",
  initial: countLabels.two,
  steps: [
    { number: 1, isCompleted: true, expected: countLabels.one },
    { number: 2, isCompleted: true, expected: countLabels.none },
    { number: 1, isCompleted: false, expected: countLabels.one },
  ],
};

export const sessionActions = {
  copiedName: `${createTaskCase.title} (1) — session_`,
  copiedPath: createTaskCase.notePath,
  archivedElsewhere: "Блог/archive/completed/Сессия откликов (1) — session_.md",
  extendedElsewhere: "Блог/archive/completed/Сессия откликов (1) — session_1.md",
  longName: "👩‍💻".repeat(22),
  unicodeArchive: /^Мастерская\/archive\/completed\/(?:👩‍💻)+ \(1\) — session_\.md$/u,
  windowsBase: `D:/${"Я".repeat(113)}`,
  obsoleteName: `${title} (1) — session_ — session_`,
  externalArchive: "Мастерская/archive/completed/Внешнее имя (3) — session_.md",
  externalActive: "Мастерская/project inbox/Внешнее имя (3).md",
  pastedName: `${title} (1) (2).md`,
  pastedArchive: `${title} (3) — 42abcde11.md`,
  staleSuffixPath: "Мастерская/project inbox/Сессия откликов (1) — session_.md",
  display: (number, name = title) => `${name} (${number})`,
  archive: (number, name = title) => `Мастерская/archive/completed/${name} (${number}) — session_.md`,
  marker: (number) => `<!-- pfa-task-id: ${noteId(number)} -->`,
  collision: "Мастерская/archive/completed/Сессия откликов (1) — session_1.md",
  oldAlias: "Прежняя подпись",
  title, renamed, inbox, work, other, otherWork, body, foreign, link, projectPath, noteId,
  otherProject: transferTaskCase.projectPath,
  request,
  period: { start: "2026-12-01", end: "2026-12-10" },
  single: { title, projectPath, sessionCount: 1 },
  copyTitle: createTaskCase.title,
};

export async function openSessionList(t, numbers = [1, 2]) {
  const fixture = await createCurrentTasksFixture();
  const { controls, mounts, ribbonClick, leaves } = fixture;
  controls.markdown = source(numbers);
  await ribbonClick();
  const { vault } = fixture.activeLeaf.app;
  for (const number of numbers) await vault.create(inbox(number), body(number));
  await fixture.emitModify();
  t.after(async () => { for (const leaf of leaves) await leaf.view.onClose(); });
  const props = () => mounts.at(-1).element.props;
  const rows = () => props().state.document.groups.flatMap(({ tasks }) => tasks);
  const task = (number) => rows().find(({ id }) => id === noteId(number));
  const rename = (number) => props().onRenameTask({
    task: task(number), title: renamed, sourceMarkdown: controls.markdown,
  });
  const transfer = (number) => props().onTransferTask({ task: task(number), projectPath: transferTaskCase.projectPath });
  return { fixture, controls, vault, props, task, rows, rename, transfer };
}
