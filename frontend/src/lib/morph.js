'use client';

import { flushSync } from 'react-dom';

// "Photo morph": the product photo grows smoothly from its card into the pop-up
// (and shrinks back into the card when the pop-up closes), using the browser's
// View Transitions. Styles: app/glass-motion.css (product-photo).
//
// morphPhoto(fromElement, update, toSelector)
//   fromElement  the photo box the picture starts from (or null)
//   update       the React state change that opens or closes the pop-up
//   toSelector   finds the photo box the picture lands on, after the update
// Browsers without View Transitions, and people who asked for less motion,
// just get the update straight away.
const NAME = 'product-photo';

const onScreen = (element) => {
  if (!element?.isConnected) return false;
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight;
};

export function morphPhoto(fromElement, update, toSelector) {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (calm || typeof document.startViewTransition !== 'function') {
    update();
    return;
  }

  let target = null;
  const from = onScreen(fromElement) ? fromElement : null;
  if (from) from.style.viewTransitionName = NAME;

  const run = () => {
    if (from) from.style.viewTransitionName = '';
    flushSync(update);
    const to = toSelector ? document.querySelector(toSelector) : null;
    // Only morph between two visible photos; otherwise the page just fades
    if (from && onScreen(to)) {
      target = to;
      target.style.viewTransitionName = NAME;
    }
  };

  let transition;
  try {
    transition = document.startViewTransition({ update: run, types: ['product-morph'] });
  } catch {
    // Older browsers only take a function
    transition = document.startViewTransition(run);
  }
  transition.finished.finally(() => {
    if (from) from.style.viewTransitionName = '';
    if (target) target.style.viewTransitionName = '';
  });
}
