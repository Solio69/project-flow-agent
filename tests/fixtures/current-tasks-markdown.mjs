import { archiveTaskCase, completionArchiveCase, createTaskCase, moveFeedback, renameTaskCase, taskFileMove } from "./scaffold-data.mjs";

export const legacyPeriodHeading = "**Период планирования**: 23.11.2026 - 29.11.2026";

export const legacyTasks = [
  legacyPeriodHeading,
  "## [[Мастерская]]",
  "- [ ] Проверить [[Черновик]]",
].join("\n");

export const propertyTasks = [
  "---",
  "period_start: 2026-11-23",
  "period_end: 2026-11-29",
  "---",
  "## В работе",
  "- [x] [[Мастерская/project inbox/Черновик]]",
  "- [ ] [[Пропавшая заметка]]",
  "## [[Мастерская/Мастерская|Творчество]]",
  "## [[Пропавший проект]]",
].join("\n");

export const obsoleteTasks = [legacyPeriodHeading, "## [[Старое чтение]]"].join("\n");

const completionHeader = "\uFEFF---\r\nperiod_start: 2026-11-23\r\nperiod_end: 2026-11-29\r\nnote: 'Текст [ ]'\r\n---\r\n";
const projectHeading = "## [[Мастерская]]";
const todayHeading = "## В работе";
const legacyTodayHeading = "## Сегодня";
const { oldLink, oldTitle, newLink } = renameTaskCase;
const draftWikiLink = `[[${oldLink}|${oldTitle}]]`;
const { completedLink, completedPath, secondCompletedPath } = completionArchiveCase;
const archivedDraftLink = completedLink(completedPath);
const restoredDraftLink = `[[${renameTaskCase.oldPath}]]`;
const shortDraftRow = `- [ ] [[${oldTitle}]]`;
const ambiguousTaskRow = "- [ ] Ссылка [[A]] и [[B]]";
const completionRow = (mark) => `-\t[${mark}]  ${draftWikiLink}  `;
const afterCompletion = "\n\n# Другая часть\n- [ ] Другая запись\n";

export const completionCases = [
  { unchecked: `${completionHeader}${todayHeading}\r\n${completionRow(" ")}\r\n${projectHeading}${afterCompletion}`,
    checked: `${completionHeader}${todayHeading}\r\n${completionRow("x")}\r\n${projectHeading}${afterCompletion}` },
  { unchecked: `${completionHeader}${projectHeading}\r\n${completionRow(" ")}${afterCompletion}`,
    checked: `${completionHeader}${projectHeading}\r\n${completionRow("x")}${afterCompletion}` },
];

const returnedTodayMarkdown = (mark) => `${completionHeader}${todayHeading}\r\n${projectHeading}\n${completionRow(mark)}${afterCompletion}`;
export const legacyArchivedToday = completionCases[0].checked.replace(oldLink, archiveTaskCase.taskPath);

export const standardCompletionArchive = completionCases.map(({ unchecked, checked }, index) => ({
  unchecked,
  checked: (index === 0 ? returnedTodayMarkdown("x") : checked).replace(draftWikiLink, archivedDraftLink),
  restored: (index === 0 ? returnedTodayMarkdown(" ") : unchecked).replace(draftWikiLink, restoredDraftLink),
}));

export const completionArchiveRoundTrip = standardCompletionArchive.map(({ unchecked, checked, restored }, index) => {
  const originalPath = index === 0 ? completionArchiveCase.nestedPath : renameTaskCase.oldPath;
  return {
    originalPath,
    originalFolder: originalPath.slice(0, originalPath.lastIndexOf("/")).split("/").slice(1).join("/"),
    unchecked: unchecked.replace(oldLink, originalPath),
    checked,
    restored: restored.replace(renameTaskCase.oldPath, originalPath),
  };
});

export const lateCompletionDateUpdate = {
  empty: `${completionHeader}${todayHeading}\r\n${projectHeading}${afterCompletion}`,
  withTask: legacyArchivedToday,
  first: `---\nid: tsk_example\ncompleted_at: 2026-11-22\n---\n`,
  second: `---\nid: tsk_example\ncompleted_at: 2026-11-24\n---\n`,
  expected: "2026-11-24",
};

const displayedCompletionDate = "2026-11-29";
export const completionDateDisplay = {
  archivedActive: legacyArchivedToday.replace("[x]", "[ ]"),
  noteWithDate: `---\nid: tsk_example\ncompleted_at: ${displayedCompletionDate}\n---\n`,
  noteWithZeroYear: "---\nid: tsk_example\ncompleted_at: 0000-01-01\n---\n",
  noteWithInvalidDate: "---\nid: tsk_example\ncompleted_at: 2026-11-31\n---\n",
  expectedDate: displayedCompletionDate,
  dateElement: /<time\b/u,
  caption: /<span[^>]*>Выполнено <\/span><time(?=[^>]*datetime="2026-11-29")(?![^>]*aria-label)[^>]*>29 ноября<\/time>/iu,
};

const [{ checked, unchecked }] = completionCases;
export const legacyRootCompletion = {
  before: checked.replace(oldLink, completionArchiveCase.rootPath),
  after: unchecked.replace(oldLink, completionArchiveCase.rootPath),
};
export const completionOriginUpdate = {
  original: "---\nid: tsk_example\ncompleted_at: 2026-11-28\ncompletion_origin: project inbox\n---\n",
  updated: "---\nid: tsk_example\ncompleted_at: 2026-11-28\ncompletion_origin: work\n---\n",
};

const periodBody = completionCases[0].unchecked.slice(completionHeader.length);
const periodHeader = (start, end) =>
  `\uFEFF---\r\nperiod_start: ${start}# начало\r\nperiod_end:${end}\r\nnote: 'Текст [ ]'\r\n---\r\n`;

export const periodChange = {
  initial: `${periodHeader("'2026-11-23' ", " 2026-11-29")}${periodBody}`,
  next: { start: "2026-11-30", end: "2026-12-01" },
  saved: `${periodHeader("'2026-11-30' ", " 2026-12-01")}${periodBody}`,
  crossYear: { start: "2026-11-01", end: "2027-01-31" },
  crossYearSaved: `${periodHeader("'2026-11-01' ", " 2027-01-31")}${periodBody}`,
  crossYearLabel: /01\.11\.2026 — 31\.01\.2027/,
  empty: `${periodHeader("", "")}${periodBody}`,
  checked: `${periodHeader("", "")}${standardCompletionArchive[0].checked.slice(completionHeader.length)}`,
  invalid: { start: "2026-02-29", end: "2026-03-01" },
  reversed: { start: "2026-12-01", end: "2026-11-30" },
};

export const readOnlyPeriodCases = [
  legacyTasks,
  periodChange.initial.replace("period_end: 2026-11-29", "period_end:\r\n  day: 29"),
  periodChange.initial.replace("period_end: 2026-11-29", "period_end:\r\n- 2026-11-29"),
  periodChange.initial.replace("period_end: 2026-11-29", "period_end: 2026-11-29\r\n'period_end': 2026-11-28"),
];

const periodNoteProperty = "note: 'Текст [ ]'";
const periodNoteBlock = "note: |\r\n  ---\r\n  Продолжение свойства";
const periodEndProperty = "\r\nperiod_end:";
const beforePeriodEnd = (markdown) => markdown
  .replace(periodEndProperty, `\r\n${periodNoteBlock}${periodEndProperty}`)
  .replace(`\r\n${periodNoteProperty}`, "");
const periodWithTrailingBlock = periodChange.initial.replace(periodNoteProperty, periodNoteBlock);
const periodClosingLine = "\r\n---\r\n";

export const periodWithYamlBlock = {
  initial: beforePeriodEnd(periodChange.initial),
  saved: beforePeriodEnd(periodChange.saved),
  duplicate: periodWithTrailingBlock.replace(periodClosingLine, `\r\nperiod_end: 2026-11-28${periodClosingLine}`),
  unclosed: periodWithTrailingBlock.replace(periodClosingLine, "\r\n"),
};

export const renameWithoutAliasCases = completionCases.map(({ checked }) => {
  const before = checked.replace(draftWikiLink, `[[${oldLink}]]`);
  return { before, after: before.replace(oldLink, newLink) };
});

const draftAlias = "Черновик для редактора";
const draftPrefix = "Доработать";
const aliasedDraftWikiLink = `[[${oldLink}|${draftAlias}]]`;
const aliasedDraftMarkdown = completionCases[0].unchecked.replace(draftWikiLink, aliasedDraftWikiLink);
export const renameWithAlias = {
  before: aliasedDraftMarkdown,
  after: aliasedDraftMarkdown.replace(aliasedDraftWikiLink, `[[${renameTaskCase.newPath}]]`),
  title: draftAlias,
};
export const taskWithTitlePrefix = {
  markdown: aliasedDraftMarkdown.replace(aliasedDraftWikiLink, `${draftPrefix} ${aliasedDraftWikiLink}`),
  title: oldTitle,
};

export const ambiguousCompletion = `${completionHeader}${projectHeading}\r\n${completionRow(" ")}\r\n${ambiguousTaskRow}${afterCompletion}`;
export const duplicatedCompletion = `${completionHeader}${todayHeading}\r\n${completionRow(" ")}\r\n${projectHeading}\r\n${completionRow(" ")}${afterCompletion}`;
export const externalListEdit = "\n\n## Наброски\nТекст сохранён извне\n";

const brokenNextHeading = "\r\n## [[Оборванный заголовок";
const completionList = `${completionHeader}${projectHeading}\r\n`;

export const completionBeforeBrokenHeading = {
  unchecked: `${completionList}${completionRow(" ")}${brokenNextHeading}${afterCompletion}`,
  checked: `${completionList}${completionRow("x").replace(draftWikiLink, archivedDraftLink)}${brokenNextHeading}${afterCompletion}`,
};
export const completionWithTwoTasks = `${completionList}${completionRow(" ")}\r\n- [ ] [[Вторая задача]]`;
const secondCompletionRow = (mark) => `- [${mark}] [[Вторая задача]]`;
const previouslyCompleted = "- [x] [[Готовая задача]]";
const remainingActive = "- [ ] [[Другая активная задача]]";
const taskAnnotation = "\r\n<!-- Пояснение к предыдущей задаче -->\r\n";
export const completionAcrossAnnotation = `${completionList}${completionRow(" ")}${taskAnnotation}${secondCompletionRow(" ")}`;
const archivedOrderDraft = completionRow("x").replace(draftWikiLink, archivedDraftLink);
const archivedOrderSecond = secondCompletionRow("x").replace("[[Вторая задача]]", completedLink(secondCompletedPath, "tsk_replaced"));
const restoredOrderSecond = secondCompletionRow(" ").replace("Вторая задача", taskFileMove.inboxPath);
export const completionAlongsideAnnotation = `${completionList}${completionRow(" ")}${taskAnnotation}${archivedOrderSecond}`;
export const completedBeforeAnnotation = `${completionList}${completionRow("x")}\r\n${secondCompletionRow("x")}${taskAnnotation}${previouslyCompleted}`;
export const completionWithOneActiveTask = `${completionList}${completionRow(" ")}\r\n${previouslyCompleted}`;
const completionOrderStates = [
  [completionRow(" "), previouslyCompleted, secondCompletionRow(" "), remainingActive],
  [secondCompletionRow(" "), remainingActive, archivedOrderDraft, previouslyCompleted],
  [remainingActive, archivedOrderSecond, archivedOrderDraft, previouslyCompleted],
  [remainingActive, restoredOrderSecond, archivedOrderDraft, previouslyCompleted],
];
const projectCompletionOrder = completionOrderStates.map((rows) =>
  `${completionHeader}${projectHeading}\r\n${rows.join("\r\n")}${afterCompletion}`);
const todayCompletionOrderDocument = (todayRows, projectRows) => `${completionHeader}${[
  todayHeading, ...todayRows, projectHeading, ...projectRows,
].join("\r\n")}${afterCompletion}`;
export const completionOrderCases = [
  [
    todayCompletionOrderDocument([completionRow(" "), secondCompletionRow(" "), remainingActive], [previouslyCompleted]),
    todayCompletionOrderDocument([secondCompletionRow(" "), remainingActive], [archivedOrderDraft, previouslyCompleted]),
    todayCompletionOrderDocument([remainingActive], [archivedOrderSecond, archivedOrderDraft, previouslyCompleted]),
    todayCompletionOrderDocument([remainingActive], [restoredOrderSecond, archivedOrderDraft, previouslyCompleted]),
  ],
  projectCompletionOrder,
];
export const legacyTodayCompletionOrder = `${completionHeader}${todayHeading}\r\n${completionOrderStates[0].join("\r\n")}${afterCompletion}`;
export const completionWithShortLink = `${completionList}${shortDraftRow}`;
const blogHeading = "## [[Блог/Блог|Контент]]";
const editorialHeading = "## [[Блог/Блог|Редакция]]";
const activeBlogRow = "- [ ] [[Блог/Черновик блога]]";
const blogPanelsIntro = `${completionHeader}${[
  todayHeading,
  activeBlogRow,
].join("\r\n")}`;
export const aliasedBlogTasks = `${blogPanelsIntro}\r\n${blogHeading}`;

const archivedTodayRow = `- [x] [[${archiveTaskCase.taskPath}|Архивный черновик]]`;
const secondTodayRow = `- [ ] [[${taskFileMove.workPath}|Вторая задача]]`;
const blogTodayRow = "- [ ] [[Блог/Черновик блога|Черновик публикации]]";
const projectAfterToday = "## [[Мастерская/Мастерская|Творчество]]";
const existingProjectRow = "- [ ] [[Мастерская/project inbox/Готовая заметка]]";
const originalBlogPath = "Блог/Черновик блога.md";
const returnBlogPath = "Блог/project inbox/Черновик блога.md";
const disbandHeader = `${completionHeader}${todayHeading}`;
export const disbandTodayCase = {
  before: [disbandHeader, archivedTodayRow, blogTodayRow, secondTodayRow, projectAfterToday, existingProjectRow, blogHeading].join("\r\n"),
  after: [
    disbandHeader, projectAfterToday, archivedTodayRow,
    `- [ ] [[${taskFileMove.inboxPath}]]`,
    existingProjectRow, blogHeading, `- [ ] [[${returnBlogPath}]]`,
  ].join("\r\n"),
  archivedTitle: oldTitle,
  todayAction: /<button(?=[^>]*aria-label="Расформировать «В работе»")(?=[^>]*aria-haspopup="dialog")(?![^>]*disabled="")[^>]*>/u,
  copiedProjectAction: /Творчество<\/a> <span class="pfa-heading-count"[^>]*>\d+ задач[^<]*<\/span>[^<]*<button[^>]*aria-label="Скопировать путь к файлу проекта «Творчество»"/u,
  copiedProjectPath: "D:\\Тестовое хранилище\\Проекты\\Мастерская\\Мастерская.md",
  originalBlogPath,
  returnBlogPath,
};
export const repeatedBlogPanels = `${aliasedBlogTasks}\r\n${editorialHeading}`;
export const reorderedBlogPanels = `${blogPanelsIntro}\r\n${editorialHeading}\r\n${blogHeading}`;

const draftRow = completionRow(" ");
const moveRow = secondCompletionRow(" ");
const commentForNextTask = "\r\n<!-- Пояснение к следующей задаче -->\r\n";
const reorderOtherGroup = `\r\n${blogHeading}\r\n${activeBlogRow}${afterCompletion}`;
export const reorderCases = [todayHeading, projectHeading].map((heading) => {
  const group = `${completionHeader}${heading}\r\n`;
  return {
    initial: `${group}${[draftRow, previouslyCompleted, moveRow, remainingActive].join("\r\n")}${reorderOtherGroup}`,
    reordered: `${group}${[moveRow, previouslyCompleted, remainingActive, draftRow].join("\r\n")}${reorderOtherGroup}`,
    annotated: `${group}${draftRow}${taskAnnotation}${moveRow}${reorderOtherGroup}`,
  };
});
const reorderGroup = `${completionHeader}${todayHeading}`;
const reorderRows = [draftRow, moveRow].join("\r\n");
export const reorderWithEdgeText = [
  { title: "перед первой задачей", markdown: `${reorderGroup}${commentForNextTask}${reorderRows}${reorderOtherGroup}` },
  { title: "после последней задачи", markdown: `${reorderGroup}\r\n${reorderRows}${taskAnnotation}${reorderOtherGroup}` },
];
const reorderWithinEdges = (middle) => `${reorderGroup}${commentForNextTask}${[draftRow, ...middle, previouslyCompleted].join("\r\n")}${taskAnnotation}${reorderOtherGroup}`;
export const reorderInsideEdgeText = {
  initial: reorderWithinEdges([moveRow, remainingActive]),
  reordered: reorderWithinEdges([remainingActive, moveRow]),
};
const moveDocument = (todayRows, projectRows) => `${completionHeader}${[
  todayHeading, ...todayRows, projectHeading, ...projectRows, blogHeading,
].join("\r\n")}${afterCompletion}`;
const emptyTodayMove = [todayHeading, projectHeading, moveRow];
const archivedDraftRow = archivedOrderDraft;
const activeDraftRow = completionRow(" ");
export const completeTodayCase = {
  before: moveDocument([activeDraftRow, remainingActive], [previouslyCompleted, moveRow]),
  checked: moveDocument([remainingActive], [archivedDraftRow, previouslyCompleted, moveRow]),
  restored: moveDocument([remainingActive], [moveRow, completionRow(" ").replace(draftWikiLink, restoredDraftLink), previouslyCompleted]),
  noOwner: moveDocument([activeDraftRow], []).replace(`\r\n${projectHeading}`, ""),
  duplicateOwner: moveDocument([activeDraftRow], []).replace(projectHeading, `${projectHeading}\r\n${projectHeading}`),
  noOwnerMessage: /не удалось однозначно определить список проекта/iu,
};
export const transferTaskCases = [
  { markdown: moveDocument([draftRow], [moveRow]), today: true, completed: false, updateLinks: true },
  { markdown: moveDocument([], [draftRow]), today: false, completed: false, updateLinks: false },
  { markdown: moveDocument([], [completionRow("x")]), today: false, completed: true, updateLinks: true },
];
export const transferWithShortLink = moveDocument([shortDraftRow], []);
export const transferWithAmbiguousToday = moveDocument([draftRow, ambiguousTaskRow], []);
const sourceDuplicateRow = `- [ ] [[${oldLink}|${draftAlias}]]`;
const duplicateTitle = "Сверить файл по черновику";
const duplicateInboxPath = `${createTaskCase.inboxPath}/${duplicateTitle}.md`;
const duplicateWorkPath = `${taskFileMove.workFolder}/${duplicateTitle}.md`;
const duplicateWorkOriginal = `${taskFileMove.workFolder}/${renameTaskCase.oldTitle}.md`;
const duplicateWorkOriginalRow = sourceDuplicateRow.replace(oldLink, duplicateWorkOriginal);
const duplicateProjectOriginalRow = sourceDuplicateRow.replace("[ ]", "[x]").replace(oldLink, archiveTaskCase.taskPath);
const duplicateRow = (path) => `- [ ] [[${path}]]`;
export const duplicateCases = {
  title: duplicateTitle,
  todayCopyPath: duplicateWorkPath,
  projectCopyPath: duplicateInboxPath,
  occupiedMessage: /уже есть/u,
  today: moveDocument([sourceDuplicateRow], [moveRow]),
  todayWithConflict: moveDocument([sourceDuplicateRow], [moveRow, duplicateRow(duplicateInboxPath)]),
  todaySaved: moveDocument([sourceDuplicateRow, duplicateRow(duplicateWorkPath)], [moveRow]),
  todayFromWorkPath: duplicateWorkOriginal,
  todayFromWork: moveDocument([duplicateWorkOriginalRow], [moveRow]),
  todayFromWorkSaved: moveDocument([duplicateWorkOriginalRow, duplicateRow(duplicateWorkPath)], [moveRow]),
  project: moveDocument([], [duplicateProjectOriginalRow]),
  projectSaved: moveDocument([], [duplicateProjectOriginalRow, duplicateRow(duplicateInboxPath)]),
  wrongProject: moveDocument([], []).replace(blogHeading, `${blogHeading}\r\n${sourceDuplicateRow}`),
};
export const archiveTaskCases = [
  { markdown: moveDocument([draftRow], [moveRow]), after: moveDocument([], [moveRow]), today: true, completed: false },
  { markdown: moveDocument([], [draftRow, moveRow]), after: moveDocument([], [moveRow]), today: false, completed: false },
  { markdown: moveDocument([completionRow("x")], [moveRow]), after: moveDocument([], [moveRow]), today: true, completed: true },
  { markdown: moveDocument([], [moveRow, completionRow("x")]), after: moveDocument([], [moveRow]), today: false, completed: true },
];

const headingCount = /<h3[^>]*>(?:<a [^>]+>)?([^<]+)(?:<\/a>)? <span class="pfa-heading-count"[^>]*>([^<]+)<\/span>/gu;
export const countLabels = { none: "0 задач", one: "1 задача", two: "2 задачи" };

export function readHeadingCounts(markup) {
  const counts = {};
  for (const [, title, label] of markup.matchAll(headingCount)) counts[title] = label;
  return counts;
}

const projectCountsMarkdown = moveDocument([previouslyCompleted], [moveRow, completionRow("x")])
  .replace(blogHeading, `${blogHeading}\r\n${activeBlogRow.replace("[ ]", "[x]")}`);
export const projectHeadingCountCase = {
  markdown: projectCountsMarkdown,
  singleProject: projectCountsMarkdown.slice(0, projectCountsMarkdown.lastIndexOf(blogHeading)),
  expected: { "В работе": countLabels.one, "Мастерская": countLabels.one, "Контент": countLabels.none },
  projectGrip: /class="pfa-project-grip"/gu,
};

const hiddenProjectHeading = "## [[Пример внутри комментария]]";
const hiddenProjectTask = "- [ ] [[Задача внутри комментария]]";
const exampleFence = "```md";
const obsidianComment = "%%";
const sectionLineBreak = "\r\n";
const commentedProject = [
  projectHeading, draftRow, obsidianComment, hiddenProjectTask, hiddenProjectHeading, hiddenProjectTask,
  obsidianComment, moveRow, "### Подробности", "Обычный вложенный текст", exampleFence,
  obsidianComment, hiddenProjectHeading, "```",
].join(sectionLineBreak);
const otherProject = [blogHeading, "Текст второго проекта"].join(sectionLineBreak);
const projectOrderPrefix = `${completionHeader}${todayHeading}${sectionLineBreak}`;
export const commentedProjectOrder = {
  before: `${projectOrderPrefix}${[commentedProject, otherProject].join(sectionLineBreak)}`,
  after: `${projectOrderPrefix}${[otherProject, commentedProject].join(sectionLineBreak)}`,
  attachedComment: `${projectOrderPrefix}${commentedProject
    .replace(`${obsidianComment}${sectionLineBreak}${moveRow}${sectionLineBreak}`, `${obsidianComment}${sectionLineBreak}`)
    .replace(`${draftRow}${sectionLineBreak}${obsidianComment}`, `${moveRow}${sectionLineBreak}${draftRow} ${obsidianComment}`)}`,
  hidden: /Пример внутри комментария|Задача внутри комментария/u,
  links: [oldLink, "Вторая задача"],
};

export const createTaskMarkdown = `${completionHeader}${[
  todayHeading, projectHeading, draftRow, previouslyCompleted, blogHeading,
].join("\r\n")}${afterCompletion}`;

export const danglingCreateTaskMarkdown = createTaskMarkdown.replace(
  previouslyCompleted, createTaskCase.danglingLink,
);
export const danglingHeadingTaskMarkdown = createTaskMarkdown.replace(previouslyCompleted, createTaskCase.danglingHeadingLink);
export const createTaskAlreadyToday = createTaskMarkdown.replace(todayHeading, `${todayHeading}\r\n${createTaskCase.row}`);

export const moveCases = [
  {
    initial: moveDocument([draftRow, activeBlogRow, previouslyCompleted], [remainingActive, moveRow]),
    moved: moveDocument([draftRow, moveRow, activeBlogRow, previouslyCompleted], [remainingActive]),
    returned: moveDocument([draftRow, activeBlogRow, previouslyCompleted], [moveRow, remainingActive]),
  },
  {
    initial: moveDocument([activeBlogRow, previouslyCompleted], [moveRow]),
    moved: moveDocument([activeBlogRow, moveRow, previouslyCompleted], []),
    returned: moveDocument([activeBlogRow, previouslyCompleted], [moveRow]),
  },
  {
    initial: `${completionHeader}${emptyTodayMove.join("\r\n")}`,
    moved: `${completionHeader}${[todayHeading, moveRow, projectHeading].join("\r\n")}`,
    returned: `${completionHeader}${emptyTodayMove.join("\r\n")}`,
  },
].map(({ initial, moved, returned }) => ({
  initial,
  moved: moved.replace("[[Вторая задача]]", "[[Мастерская/work/Вторая задача.md]]"),
  returned: returned.replace("[[Вторая задача]]", "[[Мастерская/project inbox/Вторая задача.md]]"),
}));

const [canonicalMove] = moveCases;
moveCases.push({
  initial: canonicalMove.initial.replace(todayHeading, legacyTodayHeading),
  moved: canonicalMove.moved.replace(todayHeading, legacyTodayHeading),
  returned: canonicalMove.returned.replace(todayHeading, legacyTodayHeading),
});
export const completedMove = moveDocument([], [secondCompletionRow("x")]);
const [{ initial, moved }] = moveCases;
const { title } = moveFeedback;
const { workLink } = taskFileMove;
const moveReference = (target) => `\r\n## Справка\r\nПодробнее в [[${target}]].\r\n`;
export const moveWithReference = {
  initial: `${initial}${moveReference(title)}`,
  saved: `${moved}${moveReference(workLink)}`,
};
export const ambiguousMoveCases = {
  duplicate: moveDocument([moveRow], [moveRow]),
  annotation: moveDocument([], [`${moveRow}${taskAnnotation}${remainingActive}`]),
  todayHeading: moveDocument([todayHeading], [moveRow]),
  mixedHeadings: moveDocument([legacyTodayHeading], [moveRow]),
};

export const moveAfterComment = moveDocument([], [`${remainingActive}${commentForNextTask}${moveRow}`]);
export const moveWithDuplicatePeriod = moveCases[0].initial.replace(
  "period_end:",
  "period_start: 2026-11-24\r\nperiod_end:",
);
