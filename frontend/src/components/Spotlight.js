'use client';

import { useEffect } from 'react';

// On computers with a mouse, glass cards get a soft light that follows the pointer,
// and product cards (marked data-tilt) lean a little towards it in 3D.
// It only sets CSS variables (--mx, --my, --tilt-x, --tilt-y) on the card under the mouse;
// the light is drawn in app/premium.css and the tilt in app/glass-motion.css.
// Phones and "reduce motion" users skip it.
const MAX_TILT = 5; // degrees: enough to feel, small enough to keep text easy to read
export default function Spotlight() {
  useEffect(() => {
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)');
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!fine.matches || calm.matches) return undefined;

    let card = null;
    let tiltCard = null;
    let frame = 0;
    let lastEvent = null;

    const clearTilt = () => {
      if (tiltCard) {
        tiltCard.style.removeProperty('--tilt-x');
        tiltCard.style.removeProperty('--tilt-y');
        tiltCard.classList.remove('is-tilting');
      }
      tiltCard = null;
    };

    const clear = () => {
      if (card) {
        card.style.removeProperty('--mx');
        card.style.removeProperty('--my');
      }
      card = null;
      clearTilt();
    };

    const update = () => {
      frame = 0;
      const event = lastEvent;
      const tilt = event?.target instanceof Element ? event.target.closest('[data-tilt]') : null;
      if (tilt !== tiltCard) clearTilt();
      if (tilt) {
        tiltCard = tilt;
        const box = tilt.getBoundingClientRect();
        // -0.5 .. 0.5 across the card
        const px = (event.clientX - box.left) / box.width - 0.5;
        const py = (event.clientY - box.top) / box.height - 0.5;
        tilt.classList.add('is-tilting');
        tilt.style.setProperty('--tilt-x', `${(-py * 2 * MAX_TILT).toFixed(2)}deg`);
        tilt.style.setProperty('--tilt-y', `${(px * 2 * MAX_TILT).toFixed(2)}deg`);
      }

      const target = event?.target instanceof Element ? event.target.closest('[class*="bg-white"][class*="rounded"]') : null;
      if (target !== card) {
        if (card) {
          card.style.removeProperty('--mx');
          card.style.removeProperty('--my');
        }
        card = null;
      }
      if (!target) return;
      card = target;
      const rect = target.getBoundingClientRect();
      target.style.setProperty('--mx', `${event.clientX - rect.left}px`);
      target.style.setProperty('--my', `${event.clientY - rect.top}px`);
    };

    const onMove = (event) => {
      lastEvent = event;
      if (!frame) frame = requestAnimationFrame(update);
    };

    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', clear);
    return () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', clear);
      cancelAnimationFrame(frame);
      clear();
    };
  }, []);

  return null;
}
