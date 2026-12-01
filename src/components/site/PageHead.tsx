/* Inner page header in the reference's section language: an uppercase index, a bold heading whose last words turn into the
   italic serif, a lead paragraph. */
export function PageHead({ index, title, accent, lead, children }: { index: string; title: string; accent: string; lead?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="page-top lane">
      <p className="index m-0" data-reveal="">
        {index}
      </p>
      <h1 className="h2 mt-6 max-w-[900px]" data-reveal="">
        {title}
        <br />
        <span className="serif">{accent}</span>
      </h1>
      {lead ? (
        <div className="lede" data-reveal="" style={{ "--delay": "120ms" } as React.CSSProperties}>
          {lead}
        </div>
      ) : null}
      {children}
    </header>
  );
}
