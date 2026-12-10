// Friendly names for hook types. The data keeps the short ids (before_after); people see these.
const HOOK_LABELS: Record<string, string> = {
  stat: "Stat",
  pain: "Pain point",
  contrarian: "Contrarian take",
  gain: "Gain",
  question: "Question",
  before_after: "Before and after",
};
export const hookLabel = (id: string | undefined) => (id ? HOOK_LABELS[id] ?? id.replace(/_/g, " ") : "");
