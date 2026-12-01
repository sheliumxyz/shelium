/* Letter-roll text (the reference's nav hover): every letter is a two-high stack that slides up, letter by letter. The
   accessible name is the plain text; the stacks are hidden from assistive technology. */
export function Roll({ text }: { text: string }) {
  return (
    <>
      <span className="sr-only">{text}</span>
      <span className="roll" aria-hidden="true">
        {[...text].map((ch, i) => (
          <span key={i} className="l" style={{ "--i": i } as React.CSSProperties}>
            <span>{ch === " " ? " " : ch}</span>
            <span>{ch === " " ? " " : ch}</span>
          </span>
        ))}
      </span>
    </>
  );
}
