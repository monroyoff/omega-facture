'use client';

import { useEffect } from 'react';

export function useScrollReveal() {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const elements = Array.from(document.querySelectorAll('.reveal-on-scroll'));
    if (elements.length === 0) return;

    const revealEl = (el: Element) => {
      el.classList.remove('reveal-pending');
      el.classList.add('revealed');
    };

    const windowHeight = window.innerHeight || document.documentElement.clientHeight;

    // Ne masquer en attente que les éléments réellement sous la ligne de flottaison quand JS + IntersectionObserver sont actifs
    if (!('IntersectionObserver' in window)) {
      elements.forEach(revealEl);
      return;
    }

    elements.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top > windowHeight * 1.05) {
        el.classList.add('reveal-pending');
      } else {
        revealEl(el);
      }
    });

    const checkElements = () => {
      const pending = document.querySelectorAll('.reveal-on-scroll.reveal-pending');
      const vh = window.innerHeight || document.documentElement.clientHeight;
      pending.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.top <= vh * 1.15) {
          revealEl(el);
        }
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            revealEl(entry.target);
            observer.unobserve(entry.target);
          }
        });
      },
      {
        threshold: 0.01,
        rootMargin: '100px 0px 180px 0px',
      }
    );

    elements.forEach((el) => {
      if (el.classList.contains('reveal-pending')) {
        observer.observe(el);
      }
    });

    const safetyTimer = setTimeout(() => {
      document.querySelectorAll('.reveal-on-scroll.reveal-pending').forEach(revealEl);
    }, 3500);

    window.addEventListener('scroll', checkElements, { passive: true });
    window.addEventListener('resize', checkElements, { passive: true });

    return () => {
      clearTimeout(safetyTimer);
      observer.disconnect();
      window.removeEventListener('scroll', checkElements);
      window.removeEventListener('resize', checkElements);
    };
  }, []);
}
