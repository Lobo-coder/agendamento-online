import type { AppointmentStatus } from "@/lib/types";

/** Rótulo e cor de cada status de agendamento (agenda e ficha da cliente). */
export const STATUS: Record<AppointmentStatus, { label: string; className: string }> = {
  agendado: { label: "Agendado", className: "bg-primary-soft text-primary" },
  concluido: { label: "Concluído", className: "bg-success-soft text-success" },
  cancelado: { label: "Cancelado", className: "bg-surface-2 text-muted" },
  faltou: { label: "Faltou", className: "bg-warn-soft text-warn" },
};
