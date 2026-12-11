import { ALERT_ROLE } from "../../../shared/lib/dom";
import type { TasksSnapshot } from "./linked-tasks";
import { CURRENT_TASKS_STATE, LOADING_STATUS } from "./view-state.constants";

const { loading, error, ready } = CURRENT_TASKS_STATE;

type LoadingState = { kind: typeof loading };
type ReadyState = { kind: typeof ready; document: TasksSnapshot };

export type CurrentTasksState = LoadingState | ReadyState | { kind: typeof error; message: string };

export function isKindReady(state: CurrentTasksState): state is ReadyState {
  const { kind } = state;
  return kind === ready;
}

export function taskReadStatus(state: Exclude<CurrentTasksState, ReadyState>) {
  const { kind } = state;
  return kind === loading ? LOADING_STATUS : { role: ALERT_ROLE, message: state.message };
}
