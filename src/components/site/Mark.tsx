/*
 * Shelium's mark: a sheet of nine sealed slots, one of them opened (filled). Drawn as SVG so it stays sharp; the same shape
 * is rendered to the favicon, the app icons and the share image by referensi/tools/make-assets.mjs.
 */
export function Mark({ size = 28 }: { size?: number }) {
  const cells = [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => ({ r, c })));
  return (
    <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden="true">
      {cells.map(({ r, c }) =>
        r === 1 && c === 2 ? (
          <rect key={`${r}${c}`} x={1 + c * 10} y={1 + r * 10} width="8" height="8" fill="#97FCE4" />
        ) : (
          <rect key={`${r}${c}`} x={1.5 + c * 10} y={1.5 + r * 10} width="7" height="7" fill="none" stroke="currentColor" strokeWidth="1.2" />
        ),
      )}
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="logo">
      <Mark />
      <span>Shelium</span>
    </span>
  );
}
