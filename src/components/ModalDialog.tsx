import { type ReactNode, useEffect, useRef } from "react";

interface ModalDialogProps {
  open: boolean;
  dismissible?: boolean;
  ariaLabelledBy?: string;
  ariaLabel?: string;
  panelClassName?: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Native <dialog> modal wrapper using showModal(), declarative closedby="any" | "none",
 * Safari light-dismiss fallback, and top-layer focus/inert management.
 */
export function ModalDialog({
  open,
  dismissible = true,
  ariaLabelledBy,
  ariaLabel,
  panelClassName,
  onClose,
  children
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const dismissibleRef = useRef(dismissible);
  dismissibleRef.current = dismissible;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const closingFromPropRef = useRef(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      closingFromPropRef.current = false;
      if (!dialog.open) {
        dialog.showModal();
      }
    }

    return () => {
      if (dialog.open) {
        closingFromPropRef.current = true;
        dialog.close();
      }
    };
  }, [open]);

  // Safari fallback for closedby="any" light-dismiss (requires both press and release outside bounds)
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !open) return;
    if ("closedBy" in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = dismissibleRef.current && isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && dismissibleRef.current && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);
    return () => {
      dialog.removeEventListener("pointerdown", onPointerDown);
      dialog.removeEventListener("pointerup", onPointerUp);
    };
  }, [open]);

  if (!open) return null;

  const dialogExtraAttrs = {
    closedby: dismissible ? "any" : "none"
  } as Record<string, string>;

  return (
    <dialog
      ref={dialogRef}
      className={panelClassName ? `native-modal ${panelClassName}` : "native-modal"}
      aria-labelledby={ariaLabelledBy}
      aria-label={ariaLabel}
      {...dialogExtraAttrs}
      onCancel={(e) => {
        if (!dismissibleRef.current) {
          e.preventDefault();
        }
      }}
      onClose={(e) => {
        e.currentTarget.returnValue = "";
        if (!closingFromPropRef.current) {
          onCloseRef.current();
        }
      }}
    >
      {children}
    </dialog>
  );
}
