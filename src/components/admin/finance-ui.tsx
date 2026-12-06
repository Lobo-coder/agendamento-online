import { ActionForm, SubmitButton } from "@/components/admin/action-form";
import { financialStatus, FIN_LABEL, isRealized, type FinStatus } from "@/lib/finance";
import type { Appointment } from "@/lib/types";
import { changeBilling, markPaid } from "@/app/admin/(painel)/actions";

const FIN_CLASS: Record<FinStatus, string> = {
  pago: "bg-success-soft text-success",
  pendente: "bg-warn-soft text-warn",
  em_fechamento: "bg-primary-soft text-primary",
  fechado: "bg-warn-soft text-warn",
  cancelado: "bg-surface-2 text-muted",
};

/** Etiqueta do status financeiro (calculado). Atendimento ainda por vir em avulso não pago não mostra nada. */
export function FinChip({ a, now }: { a: Appointment; now: string }) {
  const st = financialStatus(a);
  if (st === "cancelado") return null;
  if (st === "pendente" && !isRealized(a, now)) return null;
  const label = st === "em_fechamento" && !isRealized(a, now) ? "Pacote" : FIN_LABEL[st];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${FIN_CLASS[st]}`}>{label}</span>;
}

/** "Recebi" / "Desmarcar pagamento" de um atendimento avulso ativo. */
export function PayButton({ a }: { a: Appointment }) {
  if (a.cobranca !== "avulso" || (a.status !== "agendado" && a.status !== "concluido")) return null;
  const pago = Boolean(a.pago_em);
  return (
    <ActionForm action={markPaid}>
      <input type="hidden" name="id" value={a.id} />
      <input type="hidden" name="paid" value={pago ? "0" : "1"} />
      <SubmitButton variant={pago ? "ghost" : "outline"} size="sm">
        {pago ? "Desmarcar pagamento" : "Recebi"}
      </SubmitButton>
    </ActionForm>
  );
}

/** Passar UM atendimento de avulso para pacote, ou o contrário (quando não está pago nem fechado). */
export function BillingButton({ a }: { a: Appointment }) {
  if (a.fechamento_id || (a.status !== "agendado" && a.status !== "concluido")) return null;
  if (a.cobranca === "avulso" && a.pago_em) return null;
  const para = a.cobranca === "avulso" ? "pacote" : "avulso";
  return (
    <ActionForm action={changeBilling}>
      <input type="hidden" name="id" value={a.id} />
      <input type="hidden" name="cobranca" value={para} />
      <SubmitButton variant="ghost" size="sm">
        {para === "pacote" ? "Passar para o pacote" : "Cobrar avulso"}
      </SubmitButton>
    </ActionForm>
  );
}
