'use client';

// "Add to cart" animation: a round copy of the product photo flies in a soft arc
// from the button to the cart button, which then gives a little bounce.
// If no cart button is on screen, it flies to the top-right corner, where the cart opens.
// Calls done() when the photo lands (straight away for people who asked for less motion).
const visible = (element) => {
  if (!element) return false;
  const rect = element.getBoundingClientRect();
  if (!(rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight)) return false;
  // Not hidden behind a pop-up window
  const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
  return Boolean(top && (top === element || element.contains(top)));
};

export function flyToCart(fromElement, image, done = () => {}) {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (calm || !fromElement || typeof Element.prototype.animate !== 'function') {
    done();
    return;
  }

  const target = [...document.querySelectorAll('[data-cart-target]')].find(visible);
  const start = fromElement.getBoundingClientRect();
  const end = target
    ? target.getBoundingClientRect()
    : { left: window.innerWidth - 56, top: 16, width: 40, height: 40 };

  const size = 64;
  const flyer = document.createElement(image ? 'img' : 'div');
  if (image) {
    flyer.src = image;
    flyer.alt = '';
  } else {
    flyer.style.background = 'linear-gradient(135deg, var(--color-magenta), var(--color-saffron))';
  }
  flyer.className = 'cart-fly';
  flyer.setAttribute('aria-hidden', 'true');
  Object.assign(flyer.style, {
    left: `${start.left + start.width / 2 - size / 2}px`,
    top: `${start.top + start.height / 2 - size / 2}px`,
    width: `${size}px`,
    height: `${size}px`,
  });
  document.body.appendChild(flyer);

  const dx = end.left + end.width / 2 - (start.left + start.width / 2);
  const dy = end.top + end.height / 2 - (start.top + start.height / 2);
  // The arc: up first, then down into the cart
  const lift = Math.min(-60, dy / 2 - 120);

  const flight = flyer.animate(
    [
      { transform: 'translate(0, 0) scale(0.6)', opacity: 0.4 },
      { transform: 'translate(0, 0) scale(1.1)', opacity: 1, offset: 0.15 },
      { transform: `translate(${dx * 0.5}px, ${lift}px) scale(0.8)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px, ${dy}px) scale(0.2)`, opacity: 0.7 },
    ],
    { duration: 780, easing: 'cubic-bezier(0.45, 0, 0.25, 1)', fill: 'forwards' }
  );

  let finished = false;
  const land = () => {
    if (finished) return;
    finished = true;
    flyer.remove();
    if (target) {
      target.classList.remove('cart-bump');
      void target.offsetWidth; // restart the bounce
      target.classList.add('cart-bump');
      window.setTimeout(() => target.classList.remove('cart-bump'), 600);
    }
    done();
  };
  flight.onfinish = land;
  flight.oncancel = land;
  window.setTimeout(land, 1200); // safety net
}
