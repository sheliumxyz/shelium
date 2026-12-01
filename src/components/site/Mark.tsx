/*
 * Shelium's mark: the owner's logo (mint rings over an upward chevron), trimmed and squared by
 * referensi/tools/apply-owner-assets.mjs. The mint artwork reads on every dark surface of the site.
 * Bump MARK_V (sha256 prefix of public/brand/mark.webp) when the file changes.
 */
export const MARK_V = "be74fad6";

export function Mark({ size = 28 }: { size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element -- small icon, plain img renders reliably
  return <img src={`/brand/mark.webp?v=${MARK_V}`} alt="" aria-hidden="true" width={size} height={size} className="shrink-0" data-testid="brand-mark" />;
}

export function Wordmark() {
  return (
    <span className="logo">
      <Mark />
      <span>Shelium</span>
    </span>
  );
}
