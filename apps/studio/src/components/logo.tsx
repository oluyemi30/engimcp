/** A hexagonal bolt head, open on one side, with a beam that goes past its edge. */
export function Logo({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" fill="none" strokeWidth={7.5} className={`shrink-0 ${className}`}>
      <path className="mark-hex" stroke="currentColor" d="M46 21.6 28 11.2 10 21.6v20.8L28 52.8l18-10.4" />
      <path className="mark-bar" stroke="var(--color-orange)" d="M20 32h39" />
    </svg>
  );
}
