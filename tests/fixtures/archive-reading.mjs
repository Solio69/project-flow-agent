import { historyTransferCase, reusedArchiveCase } from "./task-history.mjs";
import { sessionActions } from "./session-actions.mjs";
import { renameTaskCase } from "./scaffold-data.mjs";

const { body, path, id, earlierId, row, earlierHistory, bothHistories } = reusedArchiveCase;
const { after } = historyTransferCase;
const earlierBody = body.replace(id, earlierId);
const noIdText = "Прежняя заметка без свойств";
const { earlierLegacyHistory, earlierDay, day } = reusedArchiveCase;
const { longName, windowsBase, title } = sessionActions;
const duplicateLegacy = `${earlierLegacyHistory}- [x] Первая редакция [[${path}|Прежняя подпись]]\n`;

export const archiveReading = {
  earlierBody,
  period: { start: earlierDay, end: day },
  oneCompleted: /1 из 1 задач выполнено/u,
  windowsBase,
  activeWithoutNumber: `Мастерская/project inbox/${title}.md`,
  literalTitle: "Заметка — Obsidian",
  literalArchive: "Мастерская/archive/completed/Заметка — Obsidian.md",
  legacyPlain: { taskNotePath: path, taskMarkdown: body, markdown: `${after}- [x] [[${path}]]\n`, historyMarkdown: earlierHistory },
  longArchive: /^Мастерская\/archive\/completed\/(?:👩‍💻)+\.md$/u,
  longActivePath: renameTaskCase.oldPath.replace(renameTaskCase.oldTitle, longName),
  legacyPair: { taskNotePath: path, taskMarkdown: noIdText, markdown: after, historyMarkdown: duplicateLegacy },
  previous: { taskNotePath: path, taskMarkdown: earlierBody, markdown: after, historyMarkdown: earlierHistory },
  current: { taskNotePath: path, taskMarkdown: body, markdown: `${after}${row}`, historyMarkdown: earlierHistory },
  transferred: { taskNotePath: path, taskMarkdown: body, markdown: after, historyMarkdown: bothHistories },
  legacy: { taskNotePath: path, taskMarkdown: noIdText, markdown: after, historyMarkdown: reusedArchiveCase.earlierLegacyHistory },
};
