// Soft cinnamon and saffron shapes that drift slowly behind the page, so the glass
// cards and bars have colour moving behind them. Drawn with soft gradients (no blur
// filter) and only moved with transform, so cheap phones stay smooth.
// Styles and the "less motion" / high-contrast off switches: app/glass-motion.css.
export default function FloatingShapes() {
  return (
    <div className="float-shapes" aria-hidden="true">
      <span />
      <span />
      <span />
      <span />
    </div>
  );
}
