"use client";
/** CustomAlert restyled to the FADEMAN palette (DESIGN_SYSTEM.md §3.14): panel, brass border, display title, Acknowledge. */
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";

interface CustomAlertProps {
  isOpen: boolean;
  title?: string;
  message: string;
  onClose: () => void;
  /** Optional secondary link, e.g. a wallet download page. */
  link?: { href: string; label: string };
}

export default function CustomAlert({ isOpen, title = "Notice", message, onClose, link }: CustomAlertProps) {
  const reduced = useReducedMotion();
  const okRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  const anim = reduced ? {} : { initial: { opacity: 0, scale: 0.98 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 0.98 }, transition: { duration: 0.2, ease: "easeOut" as const } };

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] grid place-items-center p-4">
          <motion.div className="fixed inset-0 bg-ink/70 backdrop-blur-[8px]" onClick={onClose} {...(reduced ? {} : { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } })} />
          <motion.div role="alertdialog" aria-modal="true" aria-labelledby="alert-title" aria-describedby="alert-msg" className="panel relative w-full max-w-md border-brass p-6" {...anim}>
            <h3 id="alert-title" className="text-[22px]">{title}</h3>
            <p id="alert-msg" className="mt-3 text-[15px] text-cream">{message}</p>
            <div className="cta mt-6">
              <button ref={okRef} type="button" className="btn solid" onClick={onClose}>Acknowledge</button>
              {link && (
                <a className="btn" href={link.href} target="_blank" rel="noopener noreferrer">{link.label}</a>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
