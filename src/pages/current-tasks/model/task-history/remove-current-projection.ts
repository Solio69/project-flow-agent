import type { TasksSnapshot } from "../linked-tasks";

export function removeCurrentTaskProjection(snapshot: TasksSnapshot, removed: number, sourceMarkdown: string): TasksSnapshot {
  const shifted = (line: number) => line > removed ? line - 1 : line;
  return {
    ...snapshot,
    sourceMarkdown,
    groups: snapshot.groups.map(({ line, nextHeadingLine, tasks, ...group }) => ({
      ...group,
      line: shifted(line),
      nextHeadingLine: nextHeadingLine === undefined ? undefined : shifted(nextHeadingLine),
      tasks: tasks.flatMap((task) => {
        if (task.line === removed) return [];
        return task.line < removed ? [task] : [{ ...task, line: shifted(task.line) }];
      }),
    })),
    diagnostics: snapshot.diagnostics.map(({ line, ...diagnostic }) => ({
      ...diagnostic, line: line === undefined ? undefined : shifted(line),
    })),
  };
}
