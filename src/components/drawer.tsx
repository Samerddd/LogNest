"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

export type DrawerKind = "log" | "simulate" | "project" | "keys" | "sign-in";

export function Drawer({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return <dialog className="drawer" ref={ref} aria-labelledby={id} onCancel={(event) => { event.preventDefault(); close(); }}
    onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <section>
      <div className="drawer-head"><h2 id={id}>{title}</h2><button className="icon-button" aria-label="Close panel" onClick={close}><X size={20} /></button></div>
      <div className="drawer-body">{children}</div>
    </section>
  </dialog>;
}
