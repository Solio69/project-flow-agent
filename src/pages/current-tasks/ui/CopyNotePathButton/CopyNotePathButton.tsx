import type { MouseEvent } from "react";
import { BUTTON_TYPE } from "../../../../shared/lib/dom";
import { Icon } from "../../../../shared/ui";
import { NOTE_PATH_ICON, isTaskNotePath, type CopyTaskPath, type TaskNoteReference } from "../../model/task-note-path";
import { WORD_JOINER } from "./constants";

export function CopyNotePathButton({ label, note, onCopyPath }: {
  label: string;
  note: TaskNoteReference;
  onCopyPath?: CopyTaskPath;
}) {
  if (!onCopyPath || !note.link || !isTaskNotePath(note.notePath)) return null;

  function handleCopyPath({ currentTarget }: MouseEvent<HTMLButtonElement>) {
    const { ownerDocument: { defaultView } } = currentTarget;
    void onCopyPath?.(note, defaultView?.navigator.clipboard);
  }

  return (
    <>
      {WORD_JOINER}
      <button type={BUTTON_TYPE} className="pfa-task-copy" onClick={handleCopyPath} aria-label={label}>
        <Icon name={NOTE_PATH_ICON} />
      </button>
    </>
  );
}
