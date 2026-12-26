import { createCurrentTasksFixture } from "./current-tasks.mjs";
import { transferTaskCases } from "./current-tasks-markdown.mjs";
import { renameTaskCase } from "./scaffold-data.mjs";

const originalId = "tsk_example";
const title = "Практика редактирования";
const inbox = "Мастерская/project inbox";
const work = "Мастерская/work";
const numberedPath = (folder, number) => `${folder}/${title} (${number}).md`;
const body = `\n\nТекст ${originalId}\n[[Связанная заметка]]\n`;
const originalMarkdown = `---\nid: ${originalId}\ncustom: сохраняем\n---${body}`;
const original = renameTaskCase.oldPath;
const foreignMarkdown = "Чужая задача\n";

export const editSessions = {
  originalId, title, original, originalMarkdown, body, foreignMarkdown,
  initial: transferTaskCases[1].markdown,
  initialToday: transferTaskCases[0].markdown,
  first: numberedPath(inbox, 1),
  second: numberedPath(inbox, 2),
  third: numberedPath(inbox, 3),
  firstToday: numberedPath(work, 1),
  occupiedWork: numberedPath(work, 2),
  occupiedOrdinaryInWork: `${work}/${title}.md`,
  ordinary: `${inbox}/${title}.md`,
  alternativeTitle: "Отдельная задача",
  externalModes: [
    originalMarkdown.replace("custom:", "recurring: true\ncustom:"),
    originalMarkdown.replace("custom:", "recurring: false\ncustom:"),
  ],
  occupiedMessage: /введите другое название/iu,
  nameWithYear: "Итоги (2026)",
  pathWithYear: `${inbox}/Итоги (2026).md`,
  sourceFailure: "Синтетический отказ записи списка",
  externallyAddedText: "\nВнешнее дополнение.\n",
  recurringProperty: /^recurring: true$/mu,
  customProperty: /^custom: сохраняем$/mu,
  idProperty: /^id: (tsk_[^\s]+)$/mu,
  removeFirstRow: (markdown) => markdown.split(/(?<=\n)/u).filter((line) => !line.includes(numberedPath(inbox, 1))).join(""),
};

export async function openEditSessions(t, markdown = editSessions.initial) {
  const fixture = await createCurrentTasksFixture();
  const { controls, mounts, ribbonClick, leaves } = fixture;
  controls.markdown = markdown;
  controls.taskMarkdown = originalMarkdown;
  controls.updateLinksAfterRename = false;
  await ribbonClick();
  t.after(async () => { for (const leaf of leaves) await leaf.view.onClose(); });
  const props = () => mounts.at(-1).element.props;
  const groups = () => props().state.document.groups;
  const selected = () => groups().flatMap(({ tasks }) => tasks).find(({ id }) => id === originalId);
  const request = (fields) => ({ task: selected(), title, sourceMarkdown: controls.markdown, ...fields });
  return { ...fixture, vault: fixture.activeLeaf.app.vault, props, groups, selected, request };
}
