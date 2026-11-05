import { useEffect } from 'react';
import { createScope, createTimeline, stagger } from 'animejs';
import { useReveal } from './useReveal';

export function useBrandMotion() {
  const root = useReveal('.cd-section-head, .cd-feature-card, .cd-steps article, .cd-faq details, .cd-product-demo, .cd-final .cd-wrap');
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let scope: ReturnType<typeof createScope> | undefined;
    const start = () => {
      scope?.revert();
      if (preference.matches || document.documentElement.dataset.startupPending) return;
      scope = createScope({ root });
      scope.add(() => {
        createTimeline()
          .add('.motion-line', { opacity: [0, 1], y: [30, 0], duration: 650, delay: stagger(110), ease: 'out(4)' }, 0)
          .add('.cd-hero .cd-eyebrow, .cd-intro, .cd-actions, .cd-small', { opacity: [0, 1], y: [10, 0], duration: 500, delay: stagger(70), ease: 'out(3)' }, 180)
          .add('.cd-hero-art', { opacity: [0, 1], y: [20, 0], scale: [.98, 1], duration: 850, ease: 'out(3)' }, 120)
          .add('.cd-floating', { opacity: [0, 1], x: [-15, 0], duration: 450, ease: 'out(3)' }, 650);
      });
    };
    start();
    window.addEventListener('chkdor:ready', start);
    preference.addEventListener('change', start);
    return () => { scope?.revert(); window.removeEventListener('chkdor:ready', start); preference.removeEventListener('change', start); };
  }, [root]);
  return root;
}
