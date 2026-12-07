"use client";

import { useEffect } from "react";

/**
 * Makes /#design-studio land on the section. The browser jumps to the anchor before images
 * and fonts above it settle, so the page ends up scrolled to the wrong place. This re-aligns
 * after hydration and again when the page finishes loading, and stops the moment the visitor
 * scrolls, touches or presses a key.
 */
export function ScrollToHash({ id }: { id: string }) {
  useEffect(() => {
    if (window.location.hash !== `#${id}`) return;
    const el = document.getElementById(id);
    if (!el) return;
    let active = true;
    const align = () => { if (active) el.scrollIntoView({ behavior: "auto", block: "start" }); };
    const stop = () => { active = false; };
    const events = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
    events.forEach((e) => window.addEventListener(e, stop, { once: true, passive: true }));
    align();
    window.addEventListener("load", align, { once: true });
    const timer = setTimeout(() => { align(); stop(); }, 1200);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener("load", align);
      events.forEach((e) => window.removeEventListener(e, stop));
    };
  }, [id]);
  return null;
}
