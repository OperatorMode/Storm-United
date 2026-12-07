import { SidelnrLink } from "@/components/SidelnrLink";

// A referee link that no longer works (the referee was removed, or it was mistyped).
export function Stopped() {
  return (
    <div className="mx-auto max-w-md space-y-3 p-4">
      <SidelnrLink className="text-sm text-zinc-900" />
      <p className="rounded-2xl border border-zinc-200 bg-white p-4 text-sm text-zinc-600">
        This link has stopped working. Ask the organiser for a new one.
      </p>
    </div>
  );
}
