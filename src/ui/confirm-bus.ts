export type ConfirmRequest = {
  title: string;
  message?: string;
  confirmLabel?: string;
  /** Red confirm button (default), as for deleting or signing out. */
  destructive?: boolean;
  onConfirm: () => void;
};

let show: ((r: ConfirmRequest) => void) | null = null;

/** Opens the app's confirm dialog (the web client's AlertDialog); ConfirmHost renders it. */
export function confirm(request: ConfirmRequest) {
  show?.(request);
}

export function setConfirmHandler(handler: ((r: ConfirmRequest) => void) | null) {
  show = handler;
}
