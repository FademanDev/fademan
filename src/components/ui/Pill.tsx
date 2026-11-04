import type { CallResult } from "@/types/domain";

/** Result pill (DESIGN_SYSTEM §3.7): RIGHT / WRONG / VOID / OPEN / EXCLUDED / DISQUALIFIED. */
export function ResultPill({ result, className = "pill" }: { result: CallResult; className?: string }) {
  const cls = result === "right" ? "right" : result === "wrong" ? "wrong" : result === "void" ? "void" : result === "open" ? "open" : "ex";
  return <span className={`${className} ${cls}`}>{result.toUpperCase()}</span>;
}

export function Skeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="skeleton" aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <i key={i} style={{ width: `${60 + ((i * 17) % 35)}%` }} />
      ))}
    </div>
  );
}
