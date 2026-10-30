import { useCallback, useRef, useState } from "react";
import type { ConfirmDialogState } from "../components/ConfirmDialog";
import type { ToastKind, ToastMessage } from "../components/ToastViewport";

export function useActionFeedback() {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogState | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const toastIdRef = useRef(0);

  const notify = useCallback((kind: ToastKind, title: string, detail?: string, duration?: number) => {
    const id = ++toastIdRef.current;
    setToasts((current) => [...current.slice(-3), { id, kind, title, detail, duration }]);
  }, []);
  const dismissToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  return {
    toasts,
    confirmDialog,
    setConfirmDialog,
    confirmBusy,
    setConfirmBusy,
    notify,
    dismissToast,
  };
}
