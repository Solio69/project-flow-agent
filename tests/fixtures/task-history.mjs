import { archiveTaskCase, completionArchiveCase, renameTaskCase, taskFileMove } from "./scaffold-data.mjs";

export const historyFile = "История задач.md";
export const projectPath = "Мастерская/Мастерская.md";
const projectTitle = "Мастерская";
const dated = "2026-11-29";
const completed = { title: "Одинаково", completed: true, completedAt: dated, id: "tsk_example", notePath: archiveTaskCase.taskPath, line: 3 };
const active = { title: "Активная", completed: false, line: 4 };
const project = { kind: "project", title: projectTitle, notePath: projectPath, line: 2 };
const textGroup = { kind: "project", title: "Старый проект", line: 1, tasks: [
  { title: completed.title, completed: true, line: 1 },
] };
export const historyStatisticsCase = {
  current: [{ ...project, tasks: [active, completed] }],
  after: [{ ...project, tasks: [active] }],
  historical: [
    { ...project, tasks: [
      { ...completed, notePath: renameTaskCase.oldPath, line: 2 },
      { ...completed, id: undefined, notePath: renameTaskCase.oldPath, line: 3 },
      { ...completed, id: "tsk_other", notePath: "Мастерская/archive/Другая.md", line: 5 },
    ] },
    textGroup,
  ],
  period: { start: "2026-11-29", end: "2026-11-29" },
  ranged: [3, 2, 2],
  all: [4, 3, 2],
};

const properties = "---\nperiod_start: 2026-12-01\nperiod_end: 2026-12-03\n---";
const rangedProperties = `---\nperiod_start: ${dated}\nperiod_end: ${dated}\n---`;
const noPeriodProperties = "---\nperiod_start:\nperiod_end:\n---";
const otherTitle = "Старая текстовая задача";
const archiveLink = `[Черновик](<${archiveTaskCase.taskPath}>)`;
const legacyPeriod = "## Период 12.10-18.10.2026";
const legacy = `# История задач\n\n${legacyPeriod}\r\n\r\n### Старая редакция\n- [x] ${otherTitle}\n`;
const hiddenLink = `- [x] ${archiveLink}\n`;
const codeFence = "```";
const backtick = "`";
const recordedHeadings = (date) => `## ${date.slice(0, 7)}\n\n### ${date}\n\n#### [[${projectPath}]]\n`;
const recordedSection = recordedHeadings(dated);
const markedId = "tsk_abcdefgh_full";
const foreignMarkedId = "tsk_abcdefgh_foreign";
const markedTitle = "Сессия (1) — abcdefgh";
const markedPath = `Мастерская/archive/completed/${markedTitle}.md`;
const marker = `<!-- pfa-task-id: ${markedId} -->`;
const markedLink = `- [x] [[${markedPath}]]`;
const markedRow = `${markedLink} ${marker}\n`;
const markedHistory = `${recordedSection}${markedRow}`;
const foreignMarkedHistory = markedHistory.replace(markedId, foreignMarkedId);
const staleCurrentPath = "Мастерская/archive/completed/Прежний адрес — abcdefgh.md";
const staleCurrentRow = markedRow.replace(markedPath, staleCurrentPath);
export const markedHistoryCase = {
  id: markedId,
  title: markedTitle,
  path: markedPath,
  day: dated,
  history: markedHistory,
  foreignHistory: foreignMarkedHistory,
  conflictingHistory: `${markedHistory}${markedRow.replace(markedId, foreignMarkedId)}`,
  duplicateIdHistory: `${markedHistory}${markedRow.replace("Сессия (1)", "Прежняя сессия")}`,
  foreignId: foreignMarkedId,
  unmarkedHistory: `${recordedSection}${markedLink}\n`,
  row: markedRow,
  staleCurrentRows: [staleCurrentRow, `  ${staleCurrentRow}`],
  unrelatedCurrentRow: staleCurrentRow.replace(markedId, foreignMarkedId),
  invalidHistories: [
    `${recordedSection}${markedLink} \`${marker}\`\n`,
    `${recordedSection}${markedLink} ${marker} ${marker}\n`,
    `${recordedSection}${markedLink} <!-- pfa-task-id: invalid -->\n`,
  ],
  body: `---\nid: ${markedId}\ncompleted_at: ${dated}\n---\n\nТекст сессии\n`,
  foreignBody: `---\nid: ${foreignMarkedId}\ncompleted_at: ${dated}\n---\n`,
};
export const historyActiveFilenameCase = {
  original: renameTaskCase.oldPath,
  archived: completionArchiveCase.completedPath,
  staleNames: ["Прежнее имя.md", "Старая папка/Чужое имя.md"],
  withStaleName: (body, name) => body.replace(`completed_at: ${dated}`, `completed_at: ${dated}\ncompletion_name: ${name}`),
};
export const historyTaskLine = (path, id) => `- [x] ${completionArchiveCase.completedLink(path, id)}\n`;
export const recordedTask = ({ completedAt, notePath, id }) =>
  `${recordedHeadings(completedAt)}${historyTaskLine(notePath, id)}`;
export const legacyRecordedTask = (completedAt, link, title) =>
  `${recordedHeadings(completedAt)}- [x] [[${link}|${title}]]\n`;
const reusedArchivePath = "Мастерская/archive/completed/Повторное имя.md";
const reusedActivePath = "Мастерская/project inbox/Повторное имя.md";
const anotherReusablePath = "Мастерская/archive/completed/Другая заметка с тем же ID.md";
const earlierArchiveId = "tsk_reused_earlier";
const currentArchiveId = "tsk_reused_current";
const earlierArchiveDay = "2026-11-27";
const earlierArchiveHistory = recordedTask({ completedAt: earlierArchiveDay, notePath: reusedArchivePath, id: earlierArchiveId });
const currentArchiveHistory = recordedTask({ completedAt: dated, notePath: reusedArchivePath, id: currentArchiveId });
const legacyArchiveHistory = legacyRecordedTask(earlierArchiveDay, reusedArchivePath, "Прежняя задача без ID");
const currentArchiveSection = currentArchiveHistory.split("\n").slice(2).join("\n");
const legacyActiveHistory = legacyArchiveHistory.replace(reusedArchivePath, reusedActivePath);
export const reusedArchiveCase = {
  path: reusedArchivePath,
  activePath: reusedActivePath,
  anotherReusablePath,
  earlierHistory: earlierArchiveHistory,
  earlierLegacyHistory: legacyArchiveHistory,
  earlierId: earlierArchiveId,
  earlierDay: earlierArchiveDay,
  id: currentArchiveId,
  day: dated,
  activeRow: historyTaskLine(reusedActivePath, currentArchiveId),
  row: historyTaskLine(reusedArchivePath, currentArchiveId),
  bothHistories: `${earlierArchiveHistory}\n${currentArchiveSection}`,
  missingSecondDay: `${earlierArchiveHistory}\n### [[${projectPath}]]\n${historyTaskLine(reusedArchivePath, currentArchiveId)}`,
  bothHistoriesBeforeArchive: `${earlierArchiveHistory}\n${currentArchiveSection.replace(reusedArchivePath, reusedActivePath)}`,
  withLegacyHistory: `${legacyArchiveHistory}\n${currentArchiveSection}`,
  legacyActiveHistory,
  withLegacyActiveHistory: `${legacyActiveHistory}\n${currentArchiveSection}`,
  withLegacyDuplicate: `${legacyArchiveHistory.replace(reusedArchivePath, anotherReusablePath)}\n${currentArchiveSection}`,
  body: `---\nid: ${currentArchiveId}\ncompleted_at: ${dated}\n---\n\nНовая задача\n`,
};
export const historyScreen = (markup) => markup.split('class="pfa-task-history"')[1];
export const historyCleanupCase = {
  charts: (markup) => markup.split('class="pfa-stats-charts"')[1]?.split("</section></div>")[0],
  fullBar: 'class="pfa-stats-fill" style="width:100%"',
  unrelatedPath: "Мастерская/archive/completed/Документ.md",
  taskRows: /class="pfa-history-task"/gu,
  draftLink: /<a [^>]+>Черновик<\/a>/u,
  twoCompleted: /2 из 2 задач выполнено/u,
};
const formattedAlias = `[[${archiveTaskCase.taskPath}|_Черновик_]]`;
const priorSuffixArchivePath = "Мастерская/archive/completed/Черновик — example.md";
export const historyDateConflictCase = {
  original: `${recordedSection}- [x] ${archiveLink}\n`,
  inserted: `${recordedSection.replace(dated, "2026-11-27")}- [x] [[${archiveTaskCase.taskPath}|Другая дата]]\n\n`,
};
export const historyTransferCase = {
  before: `${properties}\n## В работе\n- [x] [[${archiveTaskCase.taskPath}|Черновик]]\n## [[Мастерская]]\n`,
  working: `${properties}\n## В работе\n- [x] [[${renameTaskCase.oldPath}|Черновик]]\n## [[Мастерская]]\n`,
  after: `${properties}\n## В работе\n## [[Мастерская]]\n`,
  history: legacy,
  historyWithMarkdown: `${legacy}- [x] ${archiveLink}\n`,
  historyWithFormattedAlias: `${legacy}- [x] ${formattedAlias}\n`,
  historyWithRecordedMarkdown: `${legacy}\n${recordedSection}- [x] ${archiveLink}\n`,
  historyWithRecordedId: `${legacy}\n${recordedSection}${historyTaskLine(completionArchiveCase.completedPath, "tsk_example")}`,
  priorSuffixArchivePath,
  historyWithRecordedSuffixId: `${legacy}\n${recordedSection}${historyTaskLine(priorSuffixArchivePath, "tsk_example")}`,
  historyWithRecordedAlias: `${legacy}\n${recordedSection}- [x] ${formattedAlias}\n`,
  visibleCommonMarkHistories: [
    { name: "вложенная задача", markdown: `${legacy}- Задачи проекта:\n    - [x] ${archiveLink}\n` },
    { name: "вложенная задача после продолжения текста", markdown: `${legacy}- Задачи\nпроекта:\n    - [x] [[${archiveTaskCase.taskPath}]]\n` },
    { name: "задача после незакрытого блока внутри другого пункта", markdown: `${legacy}- Пример:\n  ${codeFence}\n  код\n\n- [x] [[${archiveTaskCase.taskPath}]]\n` },
  ],
  concealedCommonMarkHistories: [
    { name: "fenced code в пункте списка", markdown: `${legacy}- ${codeFence}md\n  - [x] [[${archiveTaskCase.taskPath}]]\n  ${codeFence}\n`, visible: 1 },
    { name: "inline-код с продолжением на 2.", markdown: `${legacy}- [x] Справка про ${backtick}[[${archiveTaskCase.taskPath}]]\n  2. вариант${backtick}\n`, visible: 2 },
    { name: "многострочный пример с одиночным дефисом", markdown: `${legacy}- [x] Справка про ${backtick}[[${archiveTaskCase.taskPath}]]\n  -\n  продолжение${backtick}\n`, visible: 2 },
  ],
  historyWithOldMarkdown: `${legacy}- [x] ${archiveLink.replace(archiveTaskCase.taskPath, renameTaskCase.oldPath)}\n`,
  secondRow: `- [x] [[${taskFileMove.inboxPath}]]\n`,
  secondShortRow: "- [x] [[Вторая задача]]\n",
  secondShortName: "Вторая задача",
  replacementArchivePath: "Мастерская/archive/Чужая задача.md",
  legacyCompletionTitle: otherTitle,
  legacyProjectTitle: "Старая редакция",
  markdownLink: archiveLink,
  missingMove: /aria-label="Вернуть в список проекта: Черновик"/u,
  day: dated,
  month: "## 2026-11",
  noDate: "## Без даты выполнения",
  taskBody: `---\nid: tsk_example\ncompleted_at: ${dated}\n---\n\nТекст задачи\n`,
  beforeFailure: "Сбой сохранения текущих задач",
  hiddenHistories: [
    `---\nпример: |\n  ${hiddenLink}---\n${legacy}`,
    `${legacy}<!--\n${hiddenLink}-->\n`,
    `${legacy}%%\n${hiddenLink}%%\n`,
    `${legacy}%% скрыто 🧪\n${codeFence}md\n${hiddenLink}%%\n`,
  ],
  concealedReferences: [
    { markdown: `---\nпример: |\n  ---\n  ${hiddenLink}---\n${legacy}`, visible: 1 },
    { markdown: `${legacy}- [x] Пример \`${archiveLink}\`\n`, visible: 2 },
    { markdown: `${legacy}- [x] Пример \\[[${archiveTaskCase.taskPath}]]\n`, visible: 2 },
    { markdown: `${legacy}- [x] Пример \\[[${archiveTaskCase.taskPath}|_Черновик_]]\n`, visible: 2 },
    { markdown: `${legacy}- [x] Пример [[${archiveTaskCase.taskPath}|_Черновик ${backtick}код${backtick}_]]\n`, visible: 2 },
    { markdown: `${legacy}- [x] Пример [[${archiveTaskCase.taskPath}|_Черновик <!-- скрыто -->_]]\n`, visible: 2 },
    { markdown: `${legacy}- [x] Пример [[${archiveTaskCase.taskPath}|_Черновик %% скрыто %%_]]\n`, visible: 2 },
    { markdown: `${legacy}- [x] Справка про \`[[${archiveTaskCase.taskPath}]]\n  продолжение\`\n`, visible: 2 },
    { markdown: `${legacy}- [x] Справка про \`[[${archiveTaskCase.taskPath}]]\n      продолжение\`\n`, visible: 2 },
    { markdown: `${legacy}- Пункт списка:\n\n      ${hiddenLink}`, visible: 1 },
    { markdown: `${legacy}-     [x] ${archiveLink}\n`, visible: 1 },
    { markdown: `${legacy}\nОтступный пример кода:\n\n    ${hiddenLink}`, visible: 1 },
  ],
  concurrentTaskBody: "Параллельная правка тела задачи\n",
  replacementId: "tsk_changed_during_history_batch",
  concurrentEdit: "\n<!-- Параллельная заметка пользователя -->\n",
  pendingPath: "Мастерская/archive/Новая архивная заметка.md",
  pendingShortName: "Новая архивная заметка",
  noIdBody: `---\ncompleted_at: ${dated}\n---\n\nТекст задачи без ID\n`,
  confirm: /aria-label="Перенести выполненные в историю"(?:(?!disabled)[^>])*?>/u,
  statistics: {
    rangedProperties, noPeriodProperties,
    ranged: /<strong>1 из 1 задач выполнено<\/strong>/u,
    all: /<strong>2 из 2 задач выполнено<\/strong>/u,
    projectBar: /class="pfa-stats-fill" style="width:100%"/gu,
  },
  withPeriod: (markdown, period) => markdown.replace(properties, period),
};
