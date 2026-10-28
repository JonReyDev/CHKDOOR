import { useEffect } from "react";
import { animate, createScope, onScroll } from "animejs";
import { useReveal } from "./useReveal";

export function useLandingScroll() {
  const root = useReveal(
    "#inicio h1, #inicio .max-w-3xl > p, [data-scroll-message], main h2, main article, main table, main li, [data-scroll-cta]",
  );

  useEffect(() => {
    const hero = root.current?.querySelector<HTMLElement>("#inicio");
    const glow = root.current?.querySelector<HTMLElement>("[data-scroll-glow]");
    if (!hero || !glow) return;

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let cleanup = () => {};
    const start = () => {
      cleanup();
      if (motion.matches) return;
      const scope = createScope({ root });
      scope.add(() => {
        animate(glow, {
          y: [0, 100],
          opacity: [1, 0.35],
          ease: "linear",
          autoplay: onScroll({
            target: hero,
            enter: "top top",
            leave: "top bottom",
            sync: true,
          }),
        });
      });
      cleanup = () => scope.revert();
    };

    start();
    motion.addEventListener("change", start);
    return () => {
      motion.removeEventListener("change", start);
      cleanup();
    };
  }, [root]);

  return root;
}
