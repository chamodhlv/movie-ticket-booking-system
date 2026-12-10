import type { ReactNode } from "react";
import { getErrorMessage } from "../../api/errors";
import { ErrorBanner } from "../admin/fields";

// One number with a label and a small explanation under it.
export function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#121216] p-4">
      <p className="text-xs uppercase tracking-wide text-zinc-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-[#E4E4E7]">{value}</p>
      {hint && <p className="mt-1 text-xs text-zinc-400">{hint}</p>}
    </div>
  );
}

// A titled card around one report. `note` states what the numbers MEAN (net? gross? filed under
// which day?), because a chart nobody can interpret is worse than no chart.
// It also owns the loading / error states so each report fails or loads on its own.
export function Section({
  title,
  note,
  isLoading,
  error,
  children,
}: {
  title: string;
  note: string;
  isLoading: boolean;
  error: unknown;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-white/[0.08] bg-[#121216] p-4 sm:p-5">
      <h2 className="text-lg font-semibold text-[#E4E4E7]">{title}</h2>
      <p className="mb-4 text-xs text-zinc-400">{note}</p>
      {error ? (
        <ErrorBanner message={getErrorMessage(error)} />
      ) : isLoading ? (
        <p className="py-10 text-center text-sm text-zinc-500">Loading…</p>
      ) : (
        children
      )}
    </section>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="py-10 text-center text-sm text-zinc-500">{children}</p>;
}
