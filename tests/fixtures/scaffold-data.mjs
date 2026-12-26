const taskId = "tsk_example";
const draftFolder = "Мастерская/project inbox";
const draftTitle = "Черновик";
const renamedDraftTitle = "Правки к черновику";
const draftLink = `${draftFolder}/${draftTitle}`;
const renamedDraftLink = `${draftFolder}/${renamedDraftTitle}`;
const legacyCompletedPath = `Мастерская/archive/completed/${taskId}.md`;
const completedTitle = draftTitle;
const completedPath = `Мастерская/archive/completed/${completedTitle}.md`;
const completedLink = (path, id = taskId) => `[[${path}]] <!-- pfa-task-id: ${id} -->`;
const taskBody = "Рабочая подборка";
const legacySibling = "Мастерская/archive/Другая заметка.md";
const editedAlias = "Моё название";
const foreignId = "tsk_foreign";

export const taskNoteMarkdown = `---\nid: ${taskId}\n---\n`;
export const completionArchiveCase = {
  completedPath, completedTitle, legacyCompletedPath, completedLink,
  secondCompletedTitle: "Вторая задача",
  renamedCompletedTitle: renamedDraftTitle,
  secondCompletedPath: "Мастерская/archive/completed/Вторая задача.md",
  renamedCompletedPath: `Мастерская/archive/completed/${renamedDraftTitle}.md`,
  doubleExtensionCompletedPath: `Мастерская/archive/completed/${draftTitle}.md.md`,
  occupiedCompletedPath: `Мастерская/archive/completed/${draftTitle} — example.md`,
  occupiedRenamedPath: `Мастерская/archive/completed/${renamedDraftTitle} — example.md`,
  occupiedOtherPath: `Блог/archive/completed/${draftTitle} — example.md`,
  nestedPath: "Мастерская/work/Подборка/Черновик.md",
  rootPath: "Черновик.md",
  body: `${taskNoteMarkdown}\n${taskBody}\n`,
  taskBody,
  doubleExtensionPath: `${draftLink}.md.md`,
  archivedWithoutOrigin: /исходную папку/u,
  secondArchivedPath: "Мастерская/archive/Вторая задача.md",
  occupied: /уже есть файл/u,
  missingArchive: /не найдена папка.*archive/iu,
  partial: /проверьте ссылку на файл/iu,
  cleanupFailed: /отметка снята.*очистить свойства/iu,
  writeFailure: "Синтетический отказ после записи свойств",
};
export const completionSafetyCases = {
  projectArchive: "Блог/archive",
  projectHeading: "## [[Блог/Блог|Контент]]",
  projectCompletedFolder: "Блог/archive/completed",
  movedCompletedPath: `Блог/archive/completed/${completedTitle}.md`,
  legacySibling,
  withLegacySibling: (text) => `${text}\n- [x] [[${legacySibling}|Другая заметка]]\n`,
  foreignMarkdown: `---\nid: ${foreignId}\n---\nЧужая задача\n`,
  foreignId,
  editedAlias,
  aliasSuffix: `|${editedAlias}`,
  historyLink: completedPath.slice(0, -3),
  historyShortLink: taskId,
  legacyHistoryPath: `Мастерская/_archive/completed/${taskId}.md`,
  historyProjectLink: "Мастерская/Мастерская",
  legacyMoveMessage: /уже в архиве/u,
  systemTrashMessage: /системн.*корзин/u,
  finishTransferMessage: /завершите перенос/iu,
  historyNeighborPath: "Мастерская/archive/completed/tsk_history_neighbor.md",
  historyNeighborTitle: "tsk_history_neighbor",
  writeDatedNeighbor: (date) => `---\nid: tsk_history_neighbor\ncompleted_at: ${date}\n---\n`,
  historyRow: ({ notePath, title }) => `- [x] [[${notePath}|${title}]]`,
  changeConfirmedDate: (markdown, { completedAt }) => {
    const otherDay = completedAt.endsWith("-01") ? "02" : "01";
    return markdown.replace(completedAt, `${completedAt.slice(0, 8)}${otherDay}`);
  },
  historyTransferConflictVariants: [
    (markdown, task) => markdown.replace(task.notePath, "Блог/archive/completed/tsk_example.md"),
    (markdown) => markdown.replace("Мастерская/Мастерская.md", "Блог/Блог.md"),
    (markdown, task) => {
      const month = task.completedAt.slice(0, 7);
      const otherDay = task.completedAt.endsWith("-01") ? "02" : "01";
      return `${markdown}\n${markdown.replace(task.completedAt, `${month}-${otherDay}`)}`;
    },
  ],
  completedWikiWithoutAlias: /\|Черновик(?=\]\])/u,
  completedRow: /^-[ \t]+\[x\].*$/mu,
  currentRowVariants: [
    ({ notePath, title }) => `  - [x] [[${notePath}|${title}]]`,
    ({ notePath, title }) => `- [ ] [${title}](<${notePath}>)`,
  ],
};
export function moveCompletedRowToBlog(markdown, notePath) {
  const { projectHeading, movedCompletedPath, completedRow } = completionSafetyCases;
  const [row] = markdown.match(completedRow);
  const moved = row.replace(notePath, movedCompletedPath);
  return markdown.replace(completedRow, "").replace(projectHeading, `${projectHeading}\r\n${moved}`);
}

export const systemTrashCase = {
  stagedPrefix: /^\.pfa-trash-[0-9a-f-]{36}-/u,
  stagedPath: /«([^»]+)»/u,
  maxWindowsPath: 259,
  maxNameBytes: 255,
  withBom: (markdown) => `\uFEFF${markdown}`,
  alreadyTrashed: /уже в системной корзине/u,
};
const longTrashPrefix = "A".repeat(95);
export const longTrashNameCases = [
  { stem: `${longTrashPrefix}😀${"я".repeat(70)}`, expected: `${longTrashPrefix}😀${"я".repeat(52)}.md` },
  { stem: `${"A".repeat(203)}👩‍💻${"B".repeat(20)}`, expected: `${"A".repeat(203)}.md` },
  { stem: `${"я".repeat(180)}😀${"B".repeat(16)}`, expected: `${"я".repeat(180)}.md`, base: `D:/${"A".repeat(23)}` },
];
export const statisticsButton = /<button(?=[^>]*aria-label="Статистика")(?![^>]*(?:aria-disabled="true"|disabled=""))[^>]*>/u;
export const statisticsNavigation = {
  heading: /<h2[^>]*>Статистика<\/h2>/u,
  backButton: /<button[^>]*aria-label="К текущим задачам"/u,
  firstListPosition: 720,
  nextListPosition: 340,
};

export const archiveTaskCase = {
  folder: "Мастерская/archive",
  taskPath: "Мастерская/archive/Черновик.md",
  occupied: /уже есть файл/,
  missing: /не найдена папка archive/,
  partial: /файл уже в архиве/i,
};
export const transferTaskCase = {
  projectPath: "Блог/Блог.md",
  inboxPath: "Блог/project inbox",
  taskPath: "Блог/project inbox/Черновик.md",
  outsidePeriod: "Вне плана/Вне плана.md",
  occupied: /уже есть файл/,
  partial: /файл уже перенесён/i,
};
export const renameTaskCase = {
  oldPath: `${draftLink}.md`,
  oldLink: draftLink,
  oldTitle: draftTitle,
  newPath: `${renamedDraftLink}.md`,
  newLink: renamedDraftLink,
  newTitle: renamedDraftTitle,
  caseOnlyTitle: "черновик",
  invalidTitle: "Черновик: правки",
  body: `${taskNoteMarkdown}\nРабочий текст задачи\n`,
  action: /<button(?=[^>]*aria-label="Действия: Черновик")(?![^>]*disabled="")[^>]*>/,
  invalid: /недопустим/,
  occupied: /уже есть файл/,
  unsupportedCase: /только регистра/,
  changed: /изменилась/,
  failed: /не удалось переименовать/i,
  partial: /файл уже переименован/i,
};
export const differentTaskNoteMarkdown = "---\nid: tsk_replaced\n---\n";
export const blogTaskMarkdown = "---\nid: tsk_blog_example\n---\n";

export const completionReviewNotes = {
  second: { path: "Мастерская/project inbox/Вторая задача.md", link: "Вторая задача" },
  replacement: { path: "Мастерская/Черновик.md" },
  blog: { path: "Блог/Блог.md", link: "Блог/Блог" },
  blogTask: { path: "Блог/Черновик блога.md", link: "Блог/Черновик блога" },
};

export const aliasedBlogExpected = {
  panel: /data-project-tone="blog"[^>]+aria-label="Контент"/,
  todayPrefix: /class="pfa-project-emoji"[^>]*>📝<\/span><strong class="pfa-task-project">Контент:/,
};

export const iconizeFixture = {
  defaultIcons: { "Блог/Блог.md": "📝" },
  projectIcons: { "Мастерская/Мастерская.md": "💼", "Мастерская": "👩‍🎓" },
  emojiMatches: /class="pfa-project-emoji"[^>]*>💼<\/span>/g,
  fallbackMatches: /class="pfa-project-icon"/g,
  rootNote: { path: "Мастерская.md", unrelated: { "Мастерская.m": "💼" }, emoji: /💼/ },
};

export const completionFeedback = {
  checked: /<input(?=[^>]*type="checkbox")(?=[^>]*checked="")(?=[^>]*aria-label="Выполнено: Черновик")/,
  disabled: /<input(?=[^>]*type="checkbox")(?=[^>]*disabled="")/,
  ambiguous: /Неоднозначная запись/,
  interleaved: /текст между задачами/i,
  conflict: /заметка изменилась/i,
  duplicate: /повторяется/i,
  taskChanged: /Файл или ID задачи изменился/i,
};

export const sourceNotePaths = {
  legacy: "Текущие действия.md",
  renamed: "Текущие задачи.md",
};

export const moveFeedback = {
  title: "Вторая задача",
  toToday: /<button(?=[^>]*aria-label="Взять в работу: Вторая задача")(?![^>]*disabled="")[^>]*>/,
  toProject: /<button(?=[^>]*aria-label="Вернуть в список проекта: Вторая задача")(?![^>]*disabled="")[^>]*>/,
  disabledMove: /<button(?=[^>]*aria-label="Взять в работу: Вторая задача")(?=[^>]*disabled="")[^>]*>/,
  moveButton: /<button[^>]*aria-label="Взять в работу: Вторая задача"/u,
  annotation: /текст.*строк/i,
  todayHeading: /один раздел «В работе»/i,
  projectSection: /определить список проекта/i,
  duplicatePeriod: /Свойство периода повторяется/,
};

const taskWorkLink = "Мастерская/work/Вторая задача";
export const taskFileMove = {
  workFolder: "Мастерская/work",
  blogWorkFolder: "Блог/work",
  workLink: taskWorkLink,
  workPath: `${taskWorkLink}.md`,
  inboxPath: "Мастерская/project inbox/Вторая задача.md",
  externalPath: "Мастерская/Другая папка/Вторая задача.md",
  writeFailure: "Синтетический отказ записи списка",
  missingFolder: /папка work/u,
  occupied: /уже есть файл/u,
};

export const moveProjectConflict = {
  taskTitle: "Черновик блога",
  renamedProjectPath: "Блог/Мастерская.md",
};

const reorderTitles = {
  first: "Черновик",
  second: moveFeedback.title,
  last: "Другая активная задача",
  completed: "Готовая задача",
  otherGroup: "Черновик блога",
};
export const reorderTasks = {
  ...reorderTitles,
  expectedOrder: [reorderTitles.second, reorderTitles.completed, reorderTitles.last, reorderTitles.first],
};

export const tasksDesign = {
  period: /23–29 ноября/,
  emptyToday: /В работе пока нет задач/,
  todayPanel: 'data-section="today"',
  projectPanel: 'data-section="project"',
  disclosure: /aria-expanded="true"/,
  history: /<button(?=[^>]*disabled="")(?=[^>]*aria-label="Перенести выполненные в историю")[^>]*>/,
  showCompleted: /<button[^>]*aria-label="Скрыть выполненные"/,
  hideCompleted: /<button[^>]*aria-label="Показать выполненные"/,
  expandProjects: /<button[^>]*aria-label="Развернуть все проекты"/,
  collapseProjects: /<button[^>]*aria-label="Свернуть все проекты"/,
};

export const completedVisibilityCases = [
  { visible: true, next: false, label: "Скрыть выполненные" },
  { visible: false, next: true, label: "Показать выполненные" },
];

export const taskCompletionOrder = ["Черновик", "Вторая задача"];
export const visibleTaskOrderBeforeWrite = ["Черновик", "Вторая задача", "Другая активная задача", "Готовая задача"];
export const activeTaskOrder = visibleTaskOrderBeforeWrite.slice(0, -1);
export const existingPluginSettings = { sampleSetting: "существующее значение", showCompleted: false };
export const visiblePluginSettings = { ...existingPluginSettings, showCompleted: true };
const firstProjectKeys = ['["Мастерская/Мастерская.md","Мастерская"]'];
const secondProjectKeys = ['["Блог/Блог.md","Контент"]'];
const bothProjectKeys = [...firstProjectKeys, ...secondProjectKeys];
export const collapsedProjectSettings = {
  both: bothProjectKeys,
  first: firstProjectKeys,
  second: secondProjectKeys,
  afterSave: { ...visiblePluginSettings, collapsedProjects: bothProjectKeys },
};
export const repeatedProjectPanels = {
  settings: { ...existingPluginSettings, collapsedProjects: [transferTaskCase.projectPath] },
  legacySecondSettings: { ...existingPluginSettings, collapsedProjects: ['["Блог/Блог.md",1]'] },
  migratedSecondSettings: { ...existingPluginSettings, collapsedProjects: ['["Блог/Блог.md","Редакция"]'] },
  firstCollapsed: /aria-label="Развернуть список проекта «Контент»"[^>]*aria-expanded="false"/,
  firstExpanded: /aria-label="Свернуть список проекта «Контент»"[^>]*aria-expanded="true"/,
  secondCollapsed: /aria-label="Развернуть список проекта «Редакция»"[^>]*aria-expanded="false"/,
  secondExpanded: /aria-label="Свернуть список проекта «Редакция»"[^>]*aria-expanded="true"/,
};
export const taskCheckboxLabel = /<input\s[^>]*aria-label="Выполнено: ([^"]+)"/g;
export const taskGripWithIcon = /class="pfa-task-grip"[^>]*><span/g;

export const currentTasksExpected = {
  viewTitle: "Текущие задачи",
  viewHeading: /<h2\b[^>]*>(?:<a [^>]+>)?Текущие задачи(?:<\/a>)?<\/h2>/,
  linkedSourceHeading: /<h2\b[^>]*><a [^>]*>Текущие задачи<\/a><\/h2>/,
  legacyTask: />Черновик<\/a>/,
  legacyProject: /<h3[^>]*><a [^>]+>Мастерская<\/a>/,
  todayGroup: /В работе/,
  missingNote: /Пропавшая заметка/,
  obsoleteGroup: /Старое чтение/,
  taskId,
  projectAlias: "Творчество",
  projectLink: /<h3[^>]*><a [^>]+>Творчество<\/a>/,
  missingProject: /<h3[^>]*>Пропавший проект <span class="pfa-heading-count"[^>]*>0 задач<\/span><\/h3>/,
  missingSource: /не найдена в этом хранилище/,
  noteOpenFailed: "Не удалось открыть связанную заметку.",
};

export const createTaskCase = {
  title: "Сверить описание",
  invalidTitle: "Проверить: описание",
  duplicateTitle: "Черновик",
  projectPath: "Мастерская/Мастерская.md",
  inboxPath: "Мастерская/project inbox",
  notePath: "Мастерская/project inbox/Сверить описание.md",
  row: "- [ ] [[Мастерская/project inbox/Сверить описание.md]]",
  danglingLink: "- [ ] [[Мастерская/project inbox/Сверить описание]]",
  danglingHeadingLink: "- [ ] [[Мастерская/project inbox/Сверить описание#Описание]]",
  redirectedProjectPath: "Архив/Мастерская.md",
  note: /^---\nid: (tsk_[0-9a-f]{12}4[0-9a-f]{3}[89ab][0-9a-f]{15})\n---\n$/,
  action: /<button(?=[^>]*aria-label="Новая задача: Мастерская")(?![^>]*disabled="")[^>]*>/,
};

export const taskTitleBoundary = {
  maxTitle: "а".repeat(200),
  overLimit: "а".repeat(201),
  message: /до 200 символов/u,
  paddedRename: "  Проверить  сценарий  ",
  renamedPath: "Мастерская/project inbox/Проверить  сценарий.md",
};

export const projectLinkCase = {
  note: { title: "Мастерская", link: "Мастерская/Мастерская", notePath: "Мастерская/Мастерская.md" },
  middleButton: 1,
  rightButton: 2,
};

const buildScript = "esbuild.config.mjs";
const manifestFile = "manifest.json";

export const notePathCopy = {
  root: "D:\\Тестовое хранилище\\Проекты",
  absolute: "D:\\Тестовое хранилище\\Проекты\\Мастерская\\project inbox\\Черновик.md",
  attachment: "Мастерская/project inbox/Файл.pdf",
  copied: /скопирован/i,
  inaccessible: /изменился или недоступен/i,
  unsupported: /Markdown-заметке/u,
};

export const watchFixture = {
  buildScript,
  scriptFiles: ["src", buildScript, "esbuild.constants.mjs", "tsconfig.json", manifestFile],
  environmentFile: ".env.local",
  environmentVariable: "PFA_OBSIDIAN_VAULT",
  explicitWatchOption: "--watch",
  configuredWatchOption: "--watch-obsidian",
  obsidianDirectory: ".obsidian",
  expectedConfigDirectory: /\.obsidian/,
  pluginsDirectory: "plugins",
  pluginId: "project-flow-agent",
  markerFile: ".hotreload",
  scriptFile: "main.js",
  manifestFile,
  styleFile: "styles.css",
  expectedViewType: /project-flow-agent-current-actions/,
  expectedThemeVariable: /--text-muted/,
  originalHeadingContent: "<NoteLink note={sourceNote} onOpenNote={onOpenSource} />",
  probe: "pfa-watch-probe",
  componentPath: ["src", "pages", "current-tasks", "ui", "CurrentTasks", "CurrentTasks.tsx"],
};
