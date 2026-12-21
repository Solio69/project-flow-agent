import { useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { EMPTY_STRING } from "../../../../shared/lib";
import { DOM_EVENT, FOCUS_WITHOUT_SCROLL, KEYBOARD_KEY, POINTER_ID_FIELD } from "../../../../shared/lib/dom";
import type { TasksSnapshot } from "../../model/linked-tasks";
import type { ReorderProject } from "../../model/project-reorder";
import { canRestoreTaskFocus, focusTaskControl } from "../task-focus";
import { insertionSlot, translateVertically } from "../vertical-reorder";
import { CSS_PIXEL, REORDER_ACTIVATION_DISTANCE } from "../vertical-reorder.constants";
import {
  PRIMARY_BUTTON, PROJECT_DRAG_ACTIVE, PROJECT_DRAG_GAP, PROJECT_DRAG_PREVIEW, PROJECT_GRIP_SELECTOR, PROJECT_ORDER_PANEL_SELECTOR,
} from "./constants";

const { pointerMove, pointerUp, pointerCancel, lostPointerCapture, keyDown, scroll, blur } = DOM_EVENT;
const { escape } = KEYBOARD_KEY;

export function useProjectReorder(document: TasksSnapshot, lines: number[], isCollapsed: boolean, reorder?: ReorderProject) {
  const [isSaving, setSaving] = useState(false);
  const [projection, setProjection] = useState<{ document: TasksSnapshot; lines: number[] }>();
  const cancelDrag = useRef<(() => void) | null>(null);
  const pendingFocus = useRef<HTMLButtonElement>(null);
  const suppressClick = useRef(false);
  const ordered = projection?.document === document ? projection.lines : lines;
  const canReorder = Boolean(isCollapsed && reorder && !isSaving);

  useLayoutEffect(() => () => cancelDrag.current?.(), [document, isCollapsed, reorder]);
  useLayoutEffect(() => {
    const control = pendingFocus.current;
    if (!control || isSaving) return;
    pendingFocus.current = null;
    if (canRestoreTaskFocus(control)) focusTaskControl(control, FOCUS_WITHOUT_SCROLL);
  }, [document, isSaving]);

  async function commit(from: number, to: number, control: HTMLButtonElement) {
    if (!canReorder || !reorder || from === to || ordered[to] === undefined) return;
    const next = [...ordered];
    const [line] = next.splice(from, 1);
    next.splice(to, 0, line);
    pendingFocus.current = control;
    setProjection({ document, lines: next });
    setSaving(true);
    try {
      await reorder(line, ordered[to]);
    } finally {
      setProjection(undefined);
      setSaving(false);
    }
  }

  function onClickCapture(event: MouseEvent<HTMLDivElement>) {
    if (!suppressClick.current || !event.detail) return;
    suppressClick.current = false;
    event.preventDefault();
    event.stopPropagation();
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    const { currentTarget: list, target, isPrimary, button, pointerId, clientX: startX, clientY: startY } = event;
    if (!isPrimary || button !== PRIMARY_BUTTON || cancelDrag.current) return;
    suppressClick.current = false;
    if (!canReorder) return;
    const { ownerDocument } = list;
    const { defaultView: host } = ownerDocument;
    if (!host || !(target instanceof host.Element)) return;
    const control = target.closest<HTMLButtonElement>(PROJECT_GRIP_SELECTOR);
    const panel = control?.closest<HTMLElement>(PROJECT_ORDER_PANEL_SELECTOR);
    if (!control || !panel || panel.parentElement !== list) return;

    const panels = Array.from(list.querySelectorAll<HTMLElement>(PROJECT_ORDER_PANEL_SELECTOR));
    const from = panels.indexOf(panel);
    const bounds = panels.map((item) => item.getBoundingClientRect());
    const source = bounds[from];
    const distance = bounds[from + 1] ? bounds[from + 1].top - source.top : source.bottom - bounds[from - 1].bottom;
    const origin = list.getBoundingClientRect();
    const lifetime = new AbortController();
    const { signal } = lifetime;
    let preview: HTMLElement | undefined;
    let slot = from;
    let pointerX = startX;
    let pointerY = startY;

    function finish(save: boolean) {
      lifetime.abort();
      cancelDrag.current = null;
      if (!preview) return;
      suppressClick.current = true;
      if (list.hasPointerCapture(pointerId)) list.releasePointerCapture(pointerId);
      preview.remove();
      panel?.classList.remove(PROJECT_DRAG_GAP);
      list.classList.remove(PROJECT_DRAG_ACTIVE);
      for (const { style } of panels) style.transform = EMPTY_STRING;
      if (control && canRestoreTaskFocus(control)) focusTaskControl(control, FOCUS_WITHOUT_SCROLL);
      if (save && control) void commit(from, slot, control);
    }

    function updatePosition() {
      if (!preview) return;
      const { left, top } = list.getBoundingClientRect();
      const offset = pointerY - startY + origin.top - top;
      preview.style.left = `${source.left + pointerX - startX - left}${CSS_PIXEL}`;
      preview.style.top = `${source.top - origin.top + offset}${CSS_PIXEL}`;
      const next = insertionSlot(bounds, from, offset);
      if (next === slot) return;
      slot = next;
      panels.forEach(({ style }, index) => {
        const movesUp = index > from && index <= slot;
        const movesDown = index < from && index >= slot;
        style.transform = translateVertically(movesUp ? -distance : movesDown ? distance : 0);
      });
    }

    cancelDrag.current = () => finish(false);
    host.addEventListener(pointerMove, (pointer) => {
      if (pointer.pointerId !== pointerId) return;
      if (!pointer.buttons) return finish(false);
      pointerX = pointer.clientX;
      pointerY = pointer.clientY;
      if (!preview) {
        if (Math.abs(pointerY - startY) < REORDER_ACTIVATION_DISTANCE || !panel.isConnected) return;
        if (ownerDocument.activeElement === control) control.blur();
        preview = panel.cloneNode(true) as HTMLElement;
        preview.removeAttribute("data-project-order-line");
        preview.querySelectorAll("[id]").forEach((element) => element.removeAttribute("id"));
        preview.querySelector(".pfa-project-order-actions")?.remove();
        preview.classList.add(PROJECT_DRAG_PREVIEW);
        preview.inert = true;
        preview.style.width = `${source.width}${CSS_PIXEL}`;
        list.append(preview);
        panel.classList.add(PROJECT_DRAG_GAP);
        list.classList.add(PROJECT_DRAG_ACTIVE);
        list.setPointerCapture(pointerId);
      }
      pointer.preventDefault();
      updatePosition();
    }, { passive: false, signal });
    host.addEventListener(pointerUp, (pointer) => {
      if (pointer.pointerId !== pointerId) return;
      ({ clientX: pointerX, clientY: pointerY } = pointer);
      updatePosition();
      finish(list.contains(ownerDocument.elementFromPoint(pointerX, pointerY)));
    }, { signal });
    host.addEventListener(pointerCancel, (pointer) => {
      if (pointer.pointerId === pointerId) finish(false);
    }, { signal });
    list.addEventListener(lostPointerCapture, (pointer) => {
      if (pointer.target === list && POINTER_ID_FIELD in pointer && pointer[POINTER_ID_FIELD] === pointerId) finish(false);
    }, { signal });
    host.addEventListener(keyDown, (keyboard) => {
      if (keyboard.key !== escape) return;
      if (preview) {
        keyboard.preventDefault();
        keyboard.stopPropagation();
      }
      finish(false);
    }, { capture: true, signal });
    host.addEventListener(scroll, updatePosition, { capture: true, signal });
    host.addEventListener(blur, (event) => {
      if (event.target === host) finish(false);
    }, { signal });
  }

  return { ordered, isSaving, canReorder, commit, onClickCapture, onPointerDown };
}
