/**
 * Lembretes da semana: junta os atendimentos da semana por cliente, para a profissional mandar UMA
 * mensagem por cliente. Função pura (sem banco e sem relógio): tudo entra por parâmetro.
 */
import { addDays, weekdayOf } from "./time";
import type { Appointment } from "./types";

export interface ReminderGroup {
  clienteId: string;
  nome: string;
  whatsapp: string;
  /** Atendimentos da cliente na semana, em ordem de data. */
  itens: Appointment[];
  /** Todos os atendimentos do grupo já foram marcados como enviados. */
  enviado: boolean;
}

/**
 * Agrupa pelo ID da cliente (nunca pelo nome: duas clientes com o mesmo nome ficam separadas). Só entram
 * agendados que ainda não terminaram. Quem tem o primeiro horário mais cedo vem antes; empate pelo nome.
 * `now` = "YYYY-MM-DDTHH:MI" no fuso do negócio.
 */
export function groupWeeklyReminders(appointments: Appointment[], now: string): ReminderGroup[] {
  const byClient = new Map<string, Appointment[]>();
  for (const a of appointments) {
    if (a.status !== "agendado" || a.ends_at <= now) continue;
    byClient.set(a.cliente_id, [...(byClient.get(a.cliente_id) ?? []), a]);
  }
  return [...byClient.values()]
    .map((list) => {
      const itens = [...list].sort((x, y) => x.starts_at.localeCompare(y.starts_at));
      return {
        clienteId: itens[0].cliente_id,
        nome: itens[0].cliente_nome,
        whatsapp: itens[0].cliente_whatsapp,
        itens,
        enviado: itens.every((i) => Boolean(i.lembrete_enviado_em)),
      };
    })
    .sort((a, b) => a.itens[0].starts_at.localeCompare(b.itens[0].starts_at) || a.nome.localeCompare(b.nome));
}

/**
 * Semana padrão da tela de lembretes (segunda a domingo): a da próxima segunda-feira, para mandar com
 * antecedência; se hoje já é segunda, a desta semana.
 */
export function defaultReminderWeek(today: string) {
  const w = weekdayOf(today);
  return w === 1 ? today : addDays(today, (8 - w) % 7 || 7);
}
