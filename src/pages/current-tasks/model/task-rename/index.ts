import { EMPTY_STRING } from "../../../../shared/lib";
import { noteName } from "../../../../shared/lib/note-path";
import { withoutCompletionSuffix } from "../task-completion";
import { sessionBaseTitle, type CreatedNote } from "../task-create";
import { SESSION_TITLE_SUFFIX } from "../task-create/constants";
import { TASK_EDIT_COPY, TaskEditError, type EditableTask } from "../task-edit";
import { TASK_RENAME_COPY } from "./constants";
import { EDIT_SESSIONS_COPY } from "./edit-sessions.constants";

export { TASK_RENAME_COPY, TASK_RENAME_ICON, TASK_RENAME_TITLE } from "./constants";

const { conflict } = TASK_EDIT_COPY;

type RenameTaskIdentity = Pick<EditableTask, "id" | "notePath">;
export type EditTaskSessionsReceipt = {
  task: RenameTaskIdentity;
  sourcePath: string;
  projectPath: string;
  originalLink: string;
  originalCreatedAt: number;
  groupLink?: string;
  isToday: boolean;
  title: string;
  isRecurring: boolean;
  sessionCount: number;
  taskPath: string;
  notes: readonly CreatedNote[];
  createdPaths: readonly string[];
  linkedPaths: readonly string[];
  isOriginalEdited: boolean;
};
export type RenameTaskRequest = {
  task: RenameTaskIdentity & Pick<EditableTask, "isRecurring" | "completed">;
  title: string;
  sourceMarkdown: string;
  isRecurring?: boolean;
  sessionCount?: number;
  pending?: EditTaskSessionsReceipt;
};
export type RenameTaskResult =
  | { ok: true; taskPath: string }
  | { ok: false; message: string; latestSourceMarkdown?: string; pending?: EditTaskSessionsReceipt };
export type RenameTask = (request: RenameTaskRequest) => Promise<RenameTaskResult>;

export function editableTaskTitle(task: EditableTask, input: string) {
  const title = withoutCompletionSuffix(input, task.id);
  return task.isRecurring ? sessionBaseTitle(title) : title;
}

export function toggleSessionTitle(task: RenameTaskIdentity, input: string, isEnabled: boolean) {
  const suffix = noteName(task.notePath).match(SESSION_TITLE_SUFFIX)?.[0] ?? EMPTY_STRING;
  const title = withoutCompletionSuffix(input, task.id);
  const isNumbered = Boolean(suffix) && title.endsWith(suffix);
  if (isEnabled) return title && !isNumbered ? `${title}${suffix}` : title;
  return isNumbered ? title.slice(0, -suffix.length).trimEnd() : title;
}

export function assertRenameCasing(original: string, destination: string) {
  if (original !== destination && original.toLowerCase() === destination.toLowerCase())
    throw new TaskEditError(TASK_RENAME_COPY.caseOnly);
}

export class RenameTaskSourceChanged extends TaskEditError {
  constructor(readonly sourceMarkdown: string) {
    super(conflict);
  }
}

export class PartialTaskSessionEdit extends TaskEditError {
  constructor(readonly receipt: EditTaskSessionsReceipt, readonly sourceMarkdown: string, cause: string) {
    const { createdPaths, linkedPaths, notes, isOriginalEdited } = receipt;
    super(EDIT_SESSIONS_COPY.partial(createdPaths.length, linkedPaths.length, notes.length, isOriginalEdited, cause));
  }
}
