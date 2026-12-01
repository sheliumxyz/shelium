import type { Row } from "@/lib/seal/visibility";

const LABEL = { public: "Public", matcher: "Matcher", you: "You" } as const;

/* Rows of "who can read what", each with its source in the transaction or the sheet. */
export function WhoTable({ rows }: { rows: Row[] }) {
  return (
    <div className="tbl-wrap">
      <table className="tbl stack">
        <thead>
          <tr>
            <th>Field</th>
            <th>Value</th>
            <th>Who sees it</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.field} data-testid={`who-${r.field.toLowerCase().replace(/\W+/g, "-")}`}>
              <td data-k="Field">
                {r.field}
                <span className="block faint text-[12px] mt-1">{r.note}</span>
              </td>
              <td data-k="Value" className="num break">
                {r.value}
              </td>
              <td data-k="Who sees it">
                <span className="who">
                  {r.who.map((w) => (
                    <span key={w} className={w}>
                      {LABEL[w]}
                    </span>
                  ))}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
