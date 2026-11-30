import { getFrontMatterInfo, parseYaml, type App, type TFile } from "obsidian";
import { isRecord } from "../../../shared/lib";
import { TASK_ID_FIELD } from "../model/current-tasks.constants";
import { TASK_COMPLETED_DATE, TASK_COMPLETION_ORIGIN } from "../model/task-completion";
import { TASK_EDIT_COPY, TaskEditError } from "../model/task-edit";
import { verifyTaskNote } from "./task-note-id";

type CompletionProperties = { date?: unknown; origin?: unknown };
type CompletedTaskLocation = { date: string; origin: string };
const { taskChanged } = TASK_EDIT_COPY;

function completionProperties(properties: Record<string, unknown>): CompletionProperties {
  const { [TASK_COMPLETED_DATE]: date, [TASK_COMPLETION_ORIGIN]: origin } = properties;
  return { date, origin };
}

function areCompletionPropertiesEqual(
  { date, origin }: CompletionProperties, { date: expectedDate, origin: expectedOrigin }: CompletionProperties,
) {
  return Object.is(date, expectedDate) && Object.is(origin, expectedOrigin);
}

function updateProperty(properties: Record<string, unknown>, key: string, value: unknown) {
  if (value === undefined) delete properties[key];
  else properties[key] = value;
}

export async function readCompletionProperties({ vault }: App, file: TFile): Promise<CompletionProperties> {
  const markdown = await vault.read(file);
  const { exists, frontmatter } = getFrontMatterInfo(markdown);
  if (!exists) throw new TaskEditError(taskChanged);
  const properties: unknown = parseYaml(frontmatter);
  if (!isRecord(properties)) throw new TaskEditError(taskChanged);
  return completionProperties(properties);
}

export async function writeCompletionProperties(
  { fileManager, vault }: App,
  file: TFile,
  path: string,
  id: string,
  expected: CompletionProperties,
  next: CompletionProperties = {},
  onWrite?: () => void,
) {
  const { date: nextDate, origin: nextOrigin } = next;
  if (areCompletionPropertiesEqual(expected, next)) return;
  await fileManager.processFrontMatter(file, (properties) => {
    const isSameTask = file.path === path && vault.getFileByPath(path) === file && properties[TASK_ID_FIELD] === id;
    if (!isSameTask) throw new TaskEditError(taskChanged);
    const current = completionProperties(properties);
    if (areCompletionPropertiesEqual(current, next)) return;
    if (!areCompletionPropertiesEqual(current, expected)) throw new TaskEditError(taskChanged);
    onWrite?.();
    updateProperty(properties, TASK_COMPLETED_DATE, nextDate);
    updateProperty(properties, TASK_COMPLETION_ORIGIN, nextOrigin);
  });
}

export function prepareCompletionProperties(
  app: App, file: TFile, path: string, id: string, previous: CompletionProperties, next: CompletedTaskLocation,
) {
  let isWriteStarted = false;

  return {
    async write() {
      await writeCompletionProperties(app, file, path, id, previous, next, () => { isWriteStarted = true; });
      const { file: savedFile, assertUnchanged } = await verifyTaskNote(app.vault, path, id, taskChanged);
      if (savedFile !== file) throw new TaskEditError(taskChanged);
      const saved = await readCompletionProperties(app, file);
      assertUnchanged();
      if (!areCompletionPropertiesEqual(saved, next)) throw new TaskEditError(taskChanged);
      return assertUnchanged;
    },
    async restoreAtOriginalPath() {
      if (!isWriteStarted || file.path !== path || app.vault.getFileByPath(path) !== file) return;
      await writeCompletionProperties(app, file, path, id, next, previous);
    },
  };
}
