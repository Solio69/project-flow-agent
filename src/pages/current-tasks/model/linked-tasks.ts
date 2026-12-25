import type { CurrentTask, CurrentTaskGroup, CurrentTasksDocument } from "./types";

export type LinkedTask = CurrentTask & {
  notePath?: string;
  id?: string;
  completedAt?: string;
  isCompletionRecorded?: boolean;
  isHistoryTransferPending?: boolean;
  isRecurring?: boolean;
  project?: string;
  projectPath?: string;
  projectEmoji?: string;
};

export interface LinkedTaskGroup extends CurrentTaskGroup<LinkedTask> {
  notePath?: string;
  projectEmoji?: string;
}

export type LinkedHistoryGroup = LinkedTaskGroup & {
  historyMonth?: string;
  historyDay?: string;
  historyProject?: string;
  historyProjectPath?: string | null;
  historyReferenceLink?: string;
  isReusedHistoryPath?: boolean;
};

export interface TasksSnapshot extends CurrentTasksDocument<LinkedTaskGroup> {
  sourcePath: string;
  sourceMarkdown: string;
  historyGroups?: LinkedHistoryGroup[];
  isHistoryUnavailable?: boolean;
}
