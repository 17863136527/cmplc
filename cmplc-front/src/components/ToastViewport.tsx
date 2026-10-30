import { useEffect } from "react";
import { Icons } from "../icons";

export type ToastKind = "success" | "error" | "info" | "warning";

export type ToastMessage = {
  id: number;
  kind: ToastKind;
  title: string;
  detail?: string;
  duration?: number;
};

type ToastViewportProps = {
  messages: ToastMessage[];
  onDismiss: (id: number) => void;
};

const toastIcons = {
  success: Icons.Success,
  error: Icons.Error,
  info: Icons.Info,
  warning: Icons.Alert,
};

function ToastItem({ message, onDismiss }: { message: ToastMessage; onDismiss: (id: number) => void }) {
  const Icon = toastIcons[message.kind];

  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(message.id), message.duration ?? 4200);
    return () => window.clearTimeout(timer);
  }, [message, onDismiss]);

  return (
    <div className={`toast toast-${message.kind}`} role={message.kind === "error" ? "alert" : "status"}>
      <div className="toast-icon"><Icon /></div>
      <div className="toast-copy">
        <strong>{message.title}</strong>
        {message.detail && <span>{message.detail}</span>}
      </div>
      <button
        type="button"
        className="toast-close"
        onClick={() => onDismiss(message.id)}
        aria-label="关闭提示"
        title="关闭提示"
      >
        <Icons.Close />
      </button>
    </div>
  );
}

export function ToastViewport({ messages, onDismiss }: ToastViewportProps) {
  return (
    <div className="toast-viewport" aria-live="polite" aria-atomic="false">
      {messages.map((message) => (
        <ToastItem key={message.id} message={message} onDismiss={onDismiss} />
      ))}
    </div>
  );
}
