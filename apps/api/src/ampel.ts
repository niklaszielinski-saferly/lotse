/** Ampel aus festen Regeln: rot = überfällig oder bis morgen fällig, gelb = innerhalb von 7 Tagen, sonst grün. */
export type Urgency = "rot" | "gelb" | "gruen";

export function urgencyFor(dueAt: Date | null, now = new Date(), status = "offen"): Urgency {
  if (status !== "offen" || !dueAt) return "gruen";
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.floor((dueAt.getTime() - startToday.getTime()) / 86_400_000);
  if (days <= 1) return "rot";
  if (days <= 7) return "gelb";
  return "gruen";
}

export function dueLabel(dueAt: Date | null, now = new Date()): string | null {
  if (!dueAt) return null;
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.floor((dueAt.getTime() - startToday.getTime()) / 86_400_000);
  if (days < 0) return days === -1 ? "Seit gestern überfällig" : `Seit ${-days} Tagen überfällig`;
  if (days === 0) return "Heute fällig";
  if (days === 1) return "Morgen fällig";
  return `In ${days} Tagen fällig`;
}
