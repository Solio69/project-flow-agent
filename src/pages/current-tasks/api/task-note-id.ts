import { getFrontMatterInfo, parseYaml, type TFile, type Vault } from "obsidian";
import { regex, string } from "zod/mini";
import { isRecord } from "../../../shared/lib";
import { TASK_ID_FIELD, TASK_ID_PATTERN } from "../model/current-tasks.constants";
import { periodDateSchema } from "../model/period-properties";
import { TASK_COMPLETED_DATE } from "../model/task-completion";
import { TASK_RECURRING_FIELD } from "../model/task-create";
import { TaskEditError } from "../model/task-edit";
import { matchesCompletedTaskId } from "./completed-folder";
import { TASK_DATE_YEAR_ZERO_PREFIX } from "./constants";

const taskIdSchema = string().check(regex(TASK_ID_PATTERN));

export function taskPropertiesFromMarkdown(markdown: string) {
  const { exists, frontmatter } = getFrontMatterInfo(markdown);
  if (!exists) return;
  try {
    const properties: unknown = parseYaml(frontmatter);
    if (!isRecord(properties)) return;
    const {
      [TASK_ID_FIELD]: id, [TASK_COMPLETED_DATE]: completedAt,
      [TASK_RECURRING_FIELD]: recurring,
    } = properties;
    const { data } = periodDateSchema.safeParse(completedAt);
    const completionDate = data?.startsWith(TASK_DATE_YEAR_ZERO_PREFIX) ? undefined : data;
    return {
      id: taskIdSchema.safeParse(id).data, completedAt: completionDate,
      isRecurring: recurring === true ? true : undefined,
    };
  } catch {
    //TODO: Некорректный YAML не содержит подтверждённого ID задачи.
  }
}

export async function readTaskId(vault: Vault, file: TFile) {
  return (await readTaskProperties(vault, file))?.id;
}

export async function readTaskProperties(vault: Vault, file: TFile) {
  return taskPropertiesFromMarkdown(await vault.read(file));
}

export async function verifyTaskNote(vault: Vault, path: string, id: string | undefined, message: string) {
  if (!matchesCompletedTaskId(path, id)) throw new TaskEditError(message);
  const file = vault.getFileByPath(path);
  if (!file) throw new TaskEditError(message);
  const { stat: { mtime, size } } = file;

  const assertUnchanged = () => {
    const { path: currentPath, stat: { mtime: currentMtime, size: currentSize } } = file;
    const isSameFile = currentPath === path && vault.getFileByPath(path) === file;
    const isSameVersion = currentMtime === mtime && currentSize === size;
    if (!isSameFile || !isSameVersion) throw new TaskEditError(message);
  };

  const markdown = await vault.read(file);
  const properties = taskPropertiesFromMarkdown(markdown);
  if (properties?.id !== id) throw new TaskEditError(message);
  assertUnchanged();
  return { file, markdown, properties, assertUnchanged };
}

export async function tryReadTaskProperties(vault: Vault, file: TFile) {
  try {
    return await readTaskProperties(vault, file);
  } catch {
    //TODO: Недоступный файл или некорректные свойства отмечаются в модели просмотра.
  }
}
