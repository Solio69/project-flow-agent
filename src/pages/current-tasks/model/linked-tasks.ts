import type { CurrentTask, CurrentTaskGroup, CurrentTasksDocument } from "./types";
import type { HistoryPeriodContext } from "./task-history/parse-document";

export type LinkedTask = CurrentTask & {
  notePath?: string;
  id?: string;
  completedAt?: string;
  project?: string;
  projectPath?: string;
  projectEmoji?: string;
};

export interface LinkedTaskGroup extends CurrentTaskGroup<LinkedTask> {
  notePath?: string;
  projectEmoji?: string;
}

export type LinkedHistoryGroup = LinkedTaskGroup & {
  legacyPeriod?: HistoryPeriodContext;
  legacyDate?: string;
  legacyProject?: string;
};

export interface TasksSnapshot extends CurrentTasksDocument<LinkedTaskGroup> {
  sourcePath: string;
  sourceMarkdown: string;
  historyGroups?: LinkedHistoryGroup[];
  isHistoryUnavailable?: boolean;
}
