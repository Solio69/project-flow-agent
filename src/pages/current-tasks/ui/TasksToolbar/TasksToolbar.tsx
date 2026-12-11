import type { IconName } from "obsidian";
import type { MouseEvent, Ref } from "react";
import { BUTTON_TYPE, DIALOG_POPUP, GROUP_ROLE } from "../../../../shared/lib/dom";
import { ActionButton, Icon } from "../../../../shared/ui";
import type { ChangePeriod, PeriodSource } from "../../model/task-period";
import type { TaskPeriod } from "../../model/types";
import type { SetCompletedVisible } from "../../model/view-preferences";
import { HISTORY_COPY, HISTORY_ICON, type RequestTaskHistory } from "../../model/task-history";
import { PeriodControl } from "../PeriodControl";
import { TASK_HISTORY_PAGE_COPY, TASK_HISTORY_PAGE_ICONS } from "../TaskHistory";
import { COPY, ICONS } from "./constants";

const { showCompletedLabel, hideCompletedLabel, toolsLabel, collapseProjects, expandProjects, statistics } = COPY;
const { showCompleted, hideCompleted, collapse, expand, statistics: statisticsIcon } = ICONS;

type ToolbarTool = {
  label: string;
  icon: IconName;
  onClick?: () => void;
  controlRef?: Ref<HTMLButtonElement>;
  controls?: string;
  isDisabled?: boolean;
};

function renderTool({ label, icon, onClick, controlRef, controls, isDisabled }: ToolbarTool) {
  return (
    <button
      ref={controlRef}
      type={BUTTON_TYPE}
      className="pfa-tool-button"
      aria-label={label}
      aria-controls={controls}
      disabled={isDisabled}
      onClick={onClick}
    >
      <Icon name={icon} />
    </button>
  );
}

export function TasksToolbar({
  period,
  isPeriodEditable = false,
  onChangePeriod,
  periodSource,
  showCompleted: isCompletedVisible,
  onShowCompletedChange,
  completedToggleRef,
  isAnyProjectExpanded,
  onToggleProjects,
  onOpenStatistics,
  onRequestHistory,
  statisticsId,
  statisticsButton,
  onOpenHistory,
  historyId,
  historyButton,
}: {
  period?: TaskPeriod;
  isPeriodEditable?: boolean;
  onChangePeriod?: ChangePeriod;
  periodSource?: PeriodSource;
  showCompleted: boolean;
  onShowCompletedChange: SetCompletedVisible;
  completedToggleRef: Ref<HTMLButtonElement>;
  isAnyProjectExpanded: boolean;
  onToggleProjects?: () => void;
  onOpenStatistics: () => void;
  onRequestHistory?: RequestTaskHistory;
  statisticsId: string;
  statisticsButton: Ref<HTMLButtonElement>;
  onOpenHistory: () => void;
  historyId: string;
  historyButton: Ref<HTMLButtonElement>;
}) {
  const completedLabel = isCompletedVisible ? hideCompletedLabel : showCompletedLabel;
  const completedIcon = isCompletedVisible ? hideCompleted : showCompleted;
  const projectsLabel = isAnyProjectExpanded ? collapseProjects : expandProjects;
  const projectsIcon = isAnyProjectExpanded ? collapse : expand;
  const isProjectToggleDisabled = !onToggleProjects;
  const toggleCompleted = () => void onShowCompletedChange(!isCompletedVisible);
  const requestHistory = onRequestHistory ? ({ currentTarget }: MouseEvent<HTMLButtonElement>) => onRequestHistory(currentTarget) : undefined;

  return (
    <div className="pfa-tasks-toolbar">
      <PeriodControl period={period} isPeriodEditable={isPeriodEditable} onChangePeriod={onChangePeriod} periodSource={periodSource} />
      <ActionButton label={HISTORY_COPY.bulkAction} icon={HISTORY_ICON} showLabel aria-haspopup={DIALOG_POPUP} onClick={requestHistory} />
      <ActionButton ref={historyButton} label={TASK_HISTORY_PAGE_COPY.history} icon={TASK_HISTORY_PAGE_ICONS.history} showLabel aria-controls={historyId} onClick={onOpenHistory} />
      <div className="pfa-toolbar-tools" role={GROUP_ROLE} aria-label={toolsLabel}>
        {renderTool({
          label: completedLabel,
          icon: completedIcon,
          controlRef: completedToggleRef,
          onClick: toggleCompleted,
        })}
        {renderTool({
          label: projectsLabel,
          icon: projectsIcon,
          isDisabled: isProjectToggleDisabled,
          onClick: onToggleProjects,
        })}
        {renderTool({
          label: statistics, icon: statisticsIcon, controls: statisticsId, controlRef: statisticsButton, onClick: onOpenStatistics,
        })}
      </div>
    </div>
  );
}
