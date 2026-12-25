const todayKind = "today";
const projectKind = "project";
const todayTitle = "В работе";
const blogTitle = "Блог";
const workshopTitle = "Мастерская";
const unknownProjectTitle = "Без проекта";
const draftTitle = "Сценарий";
const noProjectTaskTitle = "Задача без проекта";
const montageTitle = "Монтаж";
const openWithDateTitle = "Открытая с датой";
const completedEarlyTitle = "Готова раньше";
const correctionsTitle = "Правки";
const completedLateTitle = "Готова позже";
const activeTaskTitle = "Активная";
const undatedTitle = "Без даты";
const projectEmoji = "📝";
const firstPath = "Блог/Блог.md";
const secondPath = "Мастерская/Мастерская.md";
const firstTaskPath = "Блог/archive/Сценарий.md";
const period = { start: "2026-11-23", end: "2026-11-29" };
const beforePeriod = "2026-11-22";
const insidePeriod = "2026-11-26";
const afterPeriod = "2026-11-30";
const task = (line, title, completed, completedAt, notePath, projectPath) =>
  ({ line, title, completed, completedAt, notePath, projectPath });

const firstDone = task(8, draftTitle, true, period.start, firstTaskPath, firstPath);
const today = {
  kind: todayKind,
  title: todayTitle,
  line: 7,
  tasks: [firstDone, task(9, noProjectTaskTitle, false)],
};
const first = {
  kind: projectKind,
  title: blogTitle,
  notePath: firstPath,
  line: 10,
  projectEmoji,
  tasks: [
    firstDone,
    task(12, montageTitle, true, period.end),
    task(13, openWithDateTitle, false, period.start),
    task(14, completedEarlyTitle, true, beforePeriod),
  ],
};
const second = {
  kind: projectKind,
  title: workshopTitle,
  notePath: secondPath,
  line: 15,
  tasks: [
    task(16, correctionsTitle, true, insidePeriod),
    task(17, completedLateTitle, true, afterPeriod),
    task(18, activeTaskTitle, false),
  ],
};
const groups = [today, first, second];
const groupsWithUndatedTask = [{ ...first, tasks: [task(11, undatedTitle, true)] }];
const oldDone = { ...firstDone, completedAt: beforePeriod };
const uncheckedDuplicate = { ...firstDone, completed: false };
const sameNoteWithMismatchedMarks = [
  { ...today, tasks: [oldDone] }, { ...first, tasks: [uncheckedDuplicate] },
];
const sameNoteInDifferentProjects = [
  { ...today, tasks: [firstDone] },
  { ...first, tasks: [] },
  { ...second, tasks: [{ ...uncheckedDuplicate, projectPath: undefined }] },
];
const summarize = ({ projects, total, completed, remaining }) => ({
  total, completed, remaining,
  projects: projects.map(({ title, completed, total }) => [title, completed, total]),
});

const emptyStatistics = { total: 0, completed: 0, remaining: 0, projects: [] };
const oneCompletedBlogTask = { total: 1, completed: 1, remaining: 0, projects: [[blogTitle, 1, 1]] };
const reversedMismatchedMarks = [...sameNoteWithMismatchedMarks].reverse();

export const statisticsCases = [{
  groups, period, summarize,
  expected: {
    total: 6, completed: 3, remaining: 3,
    projects: [[blogTitle, 2, 3], [workshopTitle, 1, 2], [unknownProjectTitle, 0, 1]],
  },
}, {
  groups, summarize,
  expected: {
    total: 8, completed: 5, remaining: 3,
    projects: [[blogTitle, 3, 4], [workshopTitle, 2, 3], [unknownProjectTitle, 0, 1]],
  },
}, {
  period, summarize,
  groups: groupsWithUndatedTask,
  expected: emptyStatistics,
}, {
  summarize,
  groups: groupsWithUndatedTask,
  expected: oneCompletedBlogTask,
}, {
  period, summarize,
  groups: reversedMismatchedMarks,
  expected: emptyStatistics,
}, {
  summarize,
  groups: reversedMismatchedMarks,
  expected: oneCompletedBlogTask,
}, ...[sameNoteInDifferentProjects, [...sameNoteInDifferentProjects].reverse()].map(groups => ({
  groups, period, summarize,
  expected: oneCompletedBlogTask,
}))];
