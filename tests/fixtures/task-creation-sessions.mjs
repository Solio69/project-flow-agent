import { createTaskCase, taskFileMove } from "./scaffold-data.mjs";

const title = "Сессия откликов";
const { projectPath, inboxPath } = createTaskCase;
const { workFolder } = taskFileMove;
const sessionPath = (folder, number, name = title) => `${folder}/${name} (${number}).md`;
const inbox = (number, name) => sessionPath(inboxPath, number, name);
const work = (number, name) => sessionPath(workFolder, number, name);
const link = (path) => `[[${path}]]`;

export const recurringCreation = {
  title, projectPath, inbox, work, sessionPath, link,
  titleOf: (path) => path.split("/").at(-1).slice(0, -3),
  request: { title, projectPath, sessionCount: 3 },
  row: (path) => `- [ ] ${link(path)}`,
  occupiedFile: "---\nid: tsk_existing_session\nrecurring: true\n---\nТекст существующей задачи.\n",
  replacement: "---\nid: tsk_foreign_session\nrecurring: true\n---\nЧужая заметка.\n",
  quotedMarker: '---\nid: tsk_quoted_marker\nrecurring: "true"\n---\n',
  failure: "Синтетический отказ создания или обновления списка",
  wrongCounts: [0, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1],
};
