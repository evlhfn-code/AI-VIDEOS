/**
 * Re-mounts on every navigation, so each page enters with a short fade. Pure CSS: content is
 * visible on first paint without JavaScript, and reduced-motion users get no animation.
 */
export default function StudioTemplate({ children }: { children: React.ReactNode }) {
  return <div className="motion-safe:animate-page-in">{children}</div>;
}
