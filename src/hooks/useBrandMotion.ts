import { useEffect } from 'react';
import { createScope, createTimeline, stagger } from 'animejs';
import { useReveal } from './useReveal';

export function useBrandMotion() {
  const root = useReveal(
    '#beneficios .cd-section-head, #beneficios .cd-feature-card, #demo .cd-product-demo, .cd-onboarding-head, .cd-onboarding-timeline li, .cd-operation-grid article, .cd-pricing-card, .cd-faq details, .cd-final .cd-wrap',
  );
  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    let scope: ReturnType<typeof createScope> | undefined;
    const start = () => {
      scope?.revert();
      if (preference.matches || document.documentElement.dataset.startupPending) return;
      scope = createScope({ root });
      scope.add(() => {
        createTimeline()
          .add('#inicio .category, #inicio h1', { opacity: [0, 1], y: [22, 0], duration: 620, delay: stagger(90), ease: 'out(4)' }, 0)
          .add('#inicio .hero-copy > p:not(.category), #inicio .hero-actions, #inicio .hero-proof', { opacity: [0, 1], y: [12, 0], duration: 520, delay: stagger(75), ease: 'out(3)' }, 180)
          .add('#inicio .hero-art', { opacity: [0, 1], y: [18, 0], scale: [.98, 1], duration: 800, ease: 'out(3)' }, 120);
      });
    };
    start();
    window.addEventListener('chkdor:ready', start);
    preference.addEventListener('change', start);
    return () => { scope?.revert(); window.removeEventListener('chkdor:ready', start); preference.removeEventListener('change', start); };
  }, [root]);
  return root;
}
