import { getFrontMatterInfo, parseYaml, type TFile, type Vault } from "obsidian";
import { regex, string } from "zod/mini";
import { isRecord, isString } from "../../../shared/lib";
import { TASK_ID_FIELD, TASK_ID_PATTERN } from "../model/current-tasks.constants";
import { periodDateSchema } from "../model/period-properties";
import { TASK_COMPLETED_DATE, TASK_COMPLETION_NAME, TASK_COMPLETION_TITLE } from "../model/task-completion";
import { TaskEditError } from "../model/task-edit";
import { matchesCompletedTaskId } from "./completed-folder";
import { TASK_DATE_YEAR_ZERO_PREFIX } from "./constants";

const taskIdSchema = string().check(regex(TASK_ID_PATTERN));

function taskPropertiesFromMarkdown(markdown: string) {
  const { exists, frontmatter } = getFrontMatterInfo(markdown);
  if (!exists) return;
  try {
    const properties: unknown = parseYaml(frontmatter);
    if (!isRecord(properties)) return;
    const {
      [TASK_ID_FIELD]: id, [TASK_COMPLETED_DATE]: completedAt,
      [TASK_COMPLETION_NAME]: completionName, [TASK_COMPLETION_TITLE]: completionTitle,
    } = properties;
    const { data } = periodDateSchema.safeParse(completedAt);
    const completionDate = data?.startsWith(TASK_DATE_YEAR_ZERO_PREFIX) ? undefined : data;
    return {
      id: taskIdSchema.safeParse(id).data, completedAt: completionDate,
      completionName: isString(completionName) ? completionName : undefined,
      completionTitle: isString(completionTitle) ? completionTitle : undefined,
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
  if (taskPropertiesFromMarkdown(markdown)?.id !== id) throw new TaskEditError(message);
  assertUnchanged();
  return { file, markdown, assertUnchanged };
}

export async function readCachedTaskProperties(vault: Vault, file: TFile) {
  try {
    return taskPropertiesFromMarkdown(await vault.cachedRead(file));
  } catch {
    //TODO: Недоступный файл или некорректные свойства отмечаются в модели просмотра.
  }
}
