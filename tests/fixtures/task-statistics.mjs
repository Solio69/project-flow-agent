const firstPath = "Блог/Блог.md";
const secondPath = "Мастерская/Мастерская.md";
const period = { start: "2026-11-23", end: "2026-11-29" };
const task = (line, title, completed, completedAt, notePath, projectPath) =>
  ({ line, title, completed, completedAt, notePath, projectPath });

const firstDone = task(8, "Сценарий", true, period.start, "Блог/archive/Сценарий.md", firstPath);
const today = {
  kind: "today", title: "Сегодня", line: 7,
  tasks: [firstDone, task(9, "Задача без проекта", false)],
};
const first = {
  kind: "project", title: "Блог", notePath: firstPath, line: 10, projectEmoji: "📝",
  tasks: [
    firstDone, task(12, "Монтаж", true, period.end), task(13, "Открытая с датой", false, period.start),
    task(14, "Готова раньше", true, "2026-11-22"),
  ],
};
const second = {
  kind: "project", title: "Мастерская", notePath: secondPath, line: 15,
  tasks: [task(16, "Правки", true, "2026-11-26"), task(17, "Готова позже", true, "2026-11-30"), task(18, "Активная", false)],
};
const groups = [today, first, second];
const oldDone = { ...firstDone, completedAt: "2026-11-22" };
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

export const statisticsCases = [{
  groups, period, summarize,
  expected: { total: 6, completed: 3, remaining: 3, projects: [["Блог", 2, 3], ["Мастерская", 1, 2], ["Без проекта", 0, 1]] },
}, {
  groups, summarize,
  expected: { total: 8, completed: 5, remaining: 3, projects: [["Блог", 3, 4], ["Мастерская", 2, 3], ["Без проекта", 0, 1]] },
}, {
  period, summarize,
  groups: [{ ...first, tasks: [task(11, "Без даты", true)] }],
  expected: { total: 0, completed: 0, remaining: 0, projects: [] },
}, {
  summarize,
  groups: [{ ...first, tasks: [task(11, "Без даты", true)] }],
  expected: { total: 1, completed: 1, remaining: 0, projects: [["Блог", 1, 1]] },
}, {
  period, summarize,
  groups: [...sameNoteWithMismatchedMarks].reverse(),
  expected: { total: 0, completed: 0, remaining: 0, projects: [] },
}, {
  summarize,
  groups: [...sameNoteWithMismatchedMarks].reverse(),
  expected: { total: 1, completed: 1, remaining: 0, projects: [["Блог", 1, 1]] },
}, ...[sameNoteInDifferentProjects, [...sameNoteInDifferentProjects].reverse()].map(groups => ({
  groups, period, summarize,
  expected: { total: 1, completed: 1, remaining: 0, projects: [["Блог", 1, 1]] },
}))];
