import { describe, expect, it } from "vitest";
import { filterGroups, groupMonthly, isMonth, monthBounds, monthlyScheduleMessage, monthlyStatementMessage, shiftMonth } from "./monthly";
import type { Appointment } from "./types";

let n = 0;
const ap = (o: Partial<Appointment> & { starts_at: string }): Appointment =>
  ({
    id: `a${++n}`,
    cliente_id: "c1",
    cliente_nome: "MARIA SILVA",
    cliente_whatsapp: "5583999990000",
    servico_nome: "Manicure",
    status: "agendado",
    ends_at: o.starts_at.slice(0, 11) + "15:00",
    ...o,
  }) as Appointment;

const NOW = "2026-10-31T10:00";

describe("mês", () => {
  it("valida e navega entre meses", () => {
    expect(isMonth("2026-10")).toBe(true);
    expect(isMonth("2026-13")).toBe(false);
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(monthBounds("2026-12")).toEqual({ from: "2026-12-01T00:00", to: "2027-01-01T00:00" });
  });
});

describe("fechamento mensal", () => {
  it("só conta realizados; cancelado, falta e futuro ficam de fora", () => {
    const itens = [
      ap({ starts_at: "2026-10-05T14:00", status: "concluido" }),
      ap({ starts_at: "2026-10-12T14:00" }), // agendado que já passou = realizado
      ap({ starts_at: "2026-10-19T14:00", status: "cancelado" }),
      ap({ starts_at: "2026-10-26T14:00", status: "faltou" }),
      ap({ starts_at: "2026-10-31T16:00" }), // ainda vai acontecer
    ];
    const [g] = groupMonthly(itens, "fechamento", NOW);
    expect(g.itens.map((i) => i.starts_at.slice(8, 10))).toEqual(["05", "12"]);
  });

  it("separa clientes pelo ID e filtra as fixas", () => {
    const itens = [
      ap({ starts_at: "2026-10-05T14:00", cliente_id: "c1", cliente_nome: "Maria" }),
      ap({ starts_at: "2026-10-06T14:00", cliente_id: "c2", cliente_nome: "Maria" }), // mesmo nome, outra cliente
    ];
    expect(groupMonthly(itens, "fechamento", NOW)).toHaveLength(2);
    expect(groupMonthly(itens, "fechamento", NOW, new Set(["c2"])).map((g) => g.clienteId)).toEqual(["c2"]);
  });

  it("mensagem: datas, serviços e total, sem valores", () => {
    const texto = monthlyStatementMessage({
      nome: "MARIA SILVA",
      mes: "2026-10",
      itens: [
        { starts_at: "2026-10-05T14:00", servico_nome: "Manicure" },
        { starts_at: "2026-10-12T14:00", servico_nome: "Manicure" },
      ],
    });
    expect(texto).toBe(
      ["Olá, Maria! Segue o resumo dos seus atendimentos de outubro:", "", "• 05/10 – Manicure", "• 12/10 – Manicure", "", "Total de atendimentos realizados: 2", "", "Obrigada pela confiança!"].join("\n"),
    );
    expect(texto).not.toMatch(/R\$/);
  });
});

describe("cronograma mensal", () => {
  it("inclui fixos e avulsos em ordem, sem cancelados nem faltas e sem repetir", () => {
    const itens = [
      ap({ starts_at: "2026-11-16T14:00" }),
      ap({ starts_at: "2026-11-02T14:00" }),
      ap({ starts_at: "2026-11-09T14:00", status: "cancelado" }),
      ap({ starts_at: "2026-11-23T14:00", recorrencia_id: "r1" }),
    ];
    const [g] = groupMonthly(itens, "cronograma", NOW);
    expect(g.itens.map((i) => i.starts_at.slice(8, 10))).toEqual(["02", "16", "23"]);
    expect(new Set(g.itens.map((i) => i.id)).size).toBe(3);
  });

  it("mensagem com dia da semana e horário; singular quando é um só", () => {
    expect(
      monthlyScheduleMessage({ nome: "ana", mes: "2026-11", itens: [{ starts_at: "2026-11-02T14:00", servico_nome: "Manicure" }, { starts_at: "2026-11-09T14:30", servico_nome: "Blindagem" }] }),
    ).toBe(
      ["Olá, Ana! Confira seus atendimentos agendados para novembro:", "", "• 02/11 (segunda), às 14:00 – Manicure", "• 09/11 (segunda), às 14:30 – Blindagem", "", "2 atendimentos marcados. Esperamos você!"].join("\n"),
    );
    expect(monthlyScheduleMessage({ nome: "Ana", mes: "2026-11", itens: [{ starts_at: "2026-11-02T14:00", servico_nome: "X" }] })).toContain("1 atendimento marcado.");
  });
});

describe("filtro por cliente", () => {
  const gs = [
    { nome: "Maria José", whatsapp: "5583999990000" },
    { nome: "Ana Paula", whatsapp: "5583988881111" },
  ];
  it("acha por parte do nome, sem acento nem maiúscula", () => {
    expect(filterGroups(gs, "jose").map((g) => g.nome)).toEqual(["Maria José"]);
    expect(filterGroups(gs, "  ANA ").map((g) => g.nome)).toEqual(["Ana Paula"]);
  });
  it("acha pelo telefone, com ou sem máscara", () => {
    expect(filterGroups(gs, "(83) 98888").map((g) => g.nome)).toEqual(["Ana Paula"]);
    expect(filterGroups(gs, "99999-0000").map((g) => g.nome)).toEqual(["Maria José"]);
  });
  it("busca vazia devolve todas; sem resultado devolve vazio", () => {
    expect(filterGroups(gs, "")).toHaveLength(2);
    expect(filterGroups(gs, "zzz")).toEqual([]);
  });
});
