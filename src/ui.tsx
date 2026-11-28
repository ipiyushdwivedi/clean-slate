import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";

/** A yes/no question in a modal dialog. */
export function Confirm(props: {
  open: boolean; title: string; confirmLabel: string; danger?: boolean;
  onConfirm: () => void; onCancel: () => void; children: ComponentChildren;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (props.open && !dialog.open) dialog.showModal();
    if (!props.open && dialog.open) dialog.close();
  }, [props.open]);
  return (
    <dialog ref={ref} onClose={props.onCancel} aria-labelledby="confirm-title">
      <div class="body">
        <h2 id="confirm-title">{props.title}</h2>
        <div style="margin-top:12px">{props.children}</div>
      </div>
      <div class="foot">
        <button type="button" class="btn quiet" onClick={props.onCancel}>Cancel</button>
        <button type="button" class={`btn ${props.danger ? "danger" : ""}`} onClick={props.onConfirm}>{props.confirmLabel}</button>
      </div>
    </dialog>
  );
}
