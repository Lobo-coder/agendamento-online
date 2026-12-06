import { describe, expect, it } from "vitest";
import { defaultReminderWeek, groupWeeklyReminders } from "./reminders";
import type { Appointment } from "./types";

const ap = (o: Partial<Appointment>): Appointment => ({
  id: crypto.randomUUID(),
  cliente_id: "c1",
  starts_at: "2026-11-03T09:00",
  ends_at: "2026-11-03T10:00",
  status: "agendado",
  servico_nome: "Blindagem",
  preco_centavos: 7000,
  duracao_minutos: 60,
  observacao: "",
  origem: "site",
  recurso_nome: "Profissional",
  cliente_nome: "Ana",
  cliente_whatsapp: "5583999998888",
  lembrete_enviado_em: null,
  recorrencia_id: null,
  cobranca: "avulso",
  pago_em: null,
  fechamento_id: null,
  fechamento_titulo: null,
  fechamento_pago_em: null,
  ...o,
});

describe("groupWeeklyReminders", () => {
  const agora = "2026-11-03T12:00";

  it("uma entrada por cliente (pelo ID), com os horários em ordem; mesmo nome não mistura", () => {
    const g = groupWeeklyReminders(
      [
        ap({ cliente_id: "c1", starts_at: "2026-11-06T15:00", ends_at: "2026-11-06T16:00" }),
        ap({ cliente_id: "c2", cliente_nome: "Ana", starts_at: "2026-11-04T09:00", ends_at: "2026-11-04T10:00" }),
        ap({ cliente_id: "c1", starts_at: "2026-11-04T14:00", ends_at: "2026-11-04T15:00" }),
      ],
      agora,
    );
    expect(g.map((x) => [x.clienteId, x.itens.map((i) => i.starts_at)])).toEqual([
      ["c2", ["2026-11-04T09:00"]],
      ["c1", ["2026-11-04T14:00", "2026-11-06T15:00"]],
    ]);
  });

  it("deixa de fora cancelado, falta, concluído e o que já terminou", () => {
    const g = groupWeeklyReminders(
      [
        ap({ status: "cancelado", starts_at: "2026-11-05T09:00", ends_at: "2026-11-05T10:00" }),
        ap({ status: "faltou", starts_at: "2026-11-05T09:00", ends_at: "2026-11-05T10:00" }),
        ap({ status: "concluido", starts_at: "2026-11-05T09:00", ends_at: "2026-11-05T10:00" }),
        ap({ starts_at: "2026-11-03T09:00", ends_at: "2026-11-03T10:00" }),
      ],
      agora,
    );
    expect(g).toEqual([]);
  });

  it("enviado só quando todos os horários da cliente foram marcados", () => {
    const um = ap({ starts_at: "2026-11-04T09:00", ends_at: "2026-11-04T10:00", lembrete_enviado_em: "2026-11-02T18:00" });
    const outro = ap({ starts_at: "2026-11-05T09:00", ends_at: "2026-11-05T10:00" });
    expect(groupWeeklyReminders([um, outro], agora)[0].enviado).toBe(false);
    expect(groupWeeklyReminders([um, { ...outro, lembrete_enviado_em: "2026-11-02T18:00" }], agora)[0].enviado).toBe(true);
  });
});

describe("defaultReminderWeek", () => {
  it("é a semana da próxima segunda; na segunda, a desta semana", () => {
    expect(defaultReminderWeek("2026-11-01")).toBe("2026-11-02"); // domingo
    expect(defaultReminderWeek("2026-11-02")).toBe("2026-11-02"); // segunda
    expect(defaultReminderWeek("2026-11-04")).toBe("2026-11-09"); // quarta
    expect(defaultReminderWeek("2026-11-07")).toBe("2026-11-09"); // sábado
  });
});
