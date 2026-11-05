import { useEffect, useRef } from "react";
import { animate, createScope, stagger } from "animejs";

/** Reveal visible elements once, without hiding content before JavaScript runs. */
export function useReveal(selector: string, ready = true, revision?: string) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!ready || !root.current) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const scope = createScope({ root });
    let observer: IntersectionObserver | undefined;

    const stop = () => {
      observer?.disconnect();
      scope.revert();
    };
    const start = () => {
      stop();
      if (motion.matches || document.documentElement.dataset.startupPending) return;
      observer = new IntersectionObserver((entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting);
        if (!visible.length) return;
        scope.add(() => {
          animate(visible.map((entry) => entry.target), {
            opacity: [0, 1],
            y: [12, 0],
            duration: 360,
            delay: stagger(45),
            ease: "out(3)",
          });
        });
        visible.forEach((entry) => observer?.unobserve(entry.target));
      }, { threshold: 0.08 });
      root.current?.querySelectorAll(selector).forEach((element) => observer?.observe(element));
    };

    start();
    motion.addEventListener("change", start);
    window.addEventListener("chkdor:ready", start);
    return () => {
      motion.removeEventListener("change", start);
      window.removeEventListener("chkdor:ready", start);
      stop();
    };
  }, [selector, ready, revision]);

  return root;
}
