import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createLayout } from "animejs";

type Props = {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
  dismissible?: boolean;
};

/** Keep the form mounted through its exit transition; let dialog manage focus. */
export default function AnimatedModal({ open, onClose, label, children, dismissible = true }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const layout = useRef<ReturnType<typeof createLayout>>();
  const opener = useRef<HTMLElement | null>(null);
  const [content, setContent] = useState(open ? children : null);
  // Retain the last open form when its parent clears the draft on close.
  if (open && content !== children) setContent(children);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const modalLayout = createLayout(element, {
      children: [".animated-modal-panel"],
      properties: ["--modal-shade"],
      enterFrom: { opacity: 0, scale: 0.96, y: 18 },
      leaveTo: { opacity: 0, scale: 0.98, y: 10 },
      ease: "out(3)",
    });
    layout.current = modalLayout;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finish = () => { if (motion.matches) modalLayout.timeline?.complete(); };
    motion.addEventListener("change", finish);
    return () => {
      motion.removeEventListener("change", finish);
      modalLayout.revert();
      element.close();
    };
  }, []);

  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element || !layout.current || element.open === open) return;
    if (open && document.activeElement instanceof HTMLElement && !element.contains(document.activeElement)) {
      opener.current = document.activeElement;
    }
    const restoreFocus = () => {
      if (opener.current?.isConnected && (document.activeElement === document.body || element.contains(document.activeElement))) {
        opener.current.focus({ preventScroll: true });
      }
    };
    layout.current.update(() => {
      element.inert = !open;
      if (open) element.showModal();
      else { element.close(); restoreFocus(); }
    }, {
      duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : open ? 300 : 180,
      onComplete: () => { if (!element.open) { restoreFocus(); setContent(null); } },
    });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previous; };
  }, [open]);

  const dismiss = () => { if (dismissible) onClose(); };
  return <dialog ref={dialog} className="animated-modal" aria-label={label}
    onCancel={(event) => { event.preventDefault(); dismiss(); }}
    onClick={(event) => { if (event.target === event.currentTarget) dismiss(); }}>
    <div className="animated-modal-panel" onClick={(event) => { if (event.target === event.currentTarget) dismiss(); }}>
      {open ? children : content}
    </div>
  </dialog>;
}
