/** The three boxes of `app/icon.svg` without its dark tile, so that they stand on a light and on a dark page. */
export function Logo() {
  return (
    <>
      <svg viewBox="7 7 18 18" className="size-5 shrink-0" aria-hidden="true">
        <g fill="currentColor">
          <rect x="7" y="17" width="8" height="8" rx="1.5" />
          <rect x="17" y="17" width="8" height="8" rx="1.5" />
        </g>
        <rect x="12" y="7" width="8" height="8" rx="1.5" fill="#ff6a45" />
      </svg>
      <span className="wordmark">HotERP</span>
    </>
  );
}
