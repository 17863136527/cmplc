import { useEffect, useRef, useState } from "react";
import { Icons } from "../icons";
import { useDraggableDialog } from "../hooks/useDraggableDialog";

export type ConfirmDialogState = {
  title: string;
  description: string;
  confirmLabel: string;
  tone?: "default" | "danger";
  verificationText?: string;
  candidates?: Array<{ id: number; name: string; number: string; certificate_type: string }>;
  onConfirm: () => void | Promise<void>;
};

type ConfirmDialogProps = {
  state: ConfirmDialogState | null;
  busy: boolean;
  onClose: () => void;
};

export function ConfirmDialog({ state, busy, onClose }: ConfirmDialogProps) {
  const [verification, setVerification] = useState("");
  const { dialogRef, dialogProps, handleProps } = useDraggableDialog(state);
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!state) {
      previousFocusRef.current?.focus();
      previousFocusRef.current = null;
      return;
    }

    if (!previousFocusRef.current && document.activeElement instanceof HTMLElement) {
      previousFocusRef.current = document.activeElement;
    }
    setVerification("");
    window.requestAnimationFrame(() => {
      if (state.verificationText) inputRef.current?.focus();
      else confirmButtonRef.current?.focus();
    });
  }, [state]);

  useEffect(() => {
    if (!state) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        onClose();
        return;
      }

      if (event.key !== "Tab") return;
      const focusable = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, onClose, state]);

  if (!state) return null;
  const verified = !state.verificationText || verification === state.verificationText;

  return (
    <div className="modal-overlay" onMouseDown={() => !busy && onClose()}>
      <div
        {...dialogProps}
        className="confirm-dialog draggable-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="confirm-dialog-header dialog-drag-handle" {...handleProps}>
          <div className={`confirm-dialog-icon ${state.tone === "danger" ? "danger" : ""}`}>
            <Icons.Alert />
          </div>
          <div className="confirm-dialog-copy">
            <h2 id="confirm-dialog-title">{state.title}</h2>
          </div>
        </div>
        <div className="confirm-dialog-copy">
          <p>{state.description}</p>
        </div>
        {state.candidates && state.candidates.length > 0 && (
          <div className="confirm-dialog-candidates" aria-label="相似证书编号候选">
            {state.candidates.map((candidate) => (
              <div key={candidate.id} className="confirm-dialog-candidate">
                <strong>{candidate.number}</strong>
                <span>{candidate.name} / {candidate.certificate_type}</span>
              </div>
            ))}
          </div>
        )}
        {state.verificationText && (
          <div className="verification-field">
            <label htmlFor="confirm-verification">请输入“{state.verificationText}”继续</label>
            <input
              ref={inputRef}
              id="confirm-verification"
              className="form-control"
              value={verification}
              onChange={(event) => setVerification(event.target.value)}
              disabled={busy}
              autoComplete="off"
            />
          </div>
        )}
        <div className="confirm-dialog-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>取消</button>
          <button
            ref={confirmButtonRef}
            type="button"
            className={`btn ${state.tone === "danger" ? "btn-danger-solid" : "btn-primary"}`}
            disabled={!verified || busy}
            onClick={() => state.onConfirm()}
          >
            {busy && <Icons.Loader />}
            {busy ? "处理中" : state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
