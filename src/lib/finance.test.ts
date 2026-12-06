import { describe, expect, it } from "vitest";
import { buildPackages, financialStatus, inRange, isRealized, matchesHistory, packageTitle, periodRange, summarize, type FinanceItem } from "./finance";
import { statementMessage } from "./messages";

const NOW = "2026-11-03T12:00";
let n = 0;
const it_ = (o: Partial<FinanceItem>): FinanceItem => ({
  id: `a${++n}`,
  status: "agendado",
  cobranca: "avulso",
  pago_em: null,
  fechamento_id: null,
  fechamento_pago_em: null,
  preco_centavos: 5000,
  starts_at: "2026-11-02T09:00",
  ends_at: "2026-11-02T10:00",
  servico_nome: "Blindagem",
  ...o,
});

describe("status financeiro (calculado, nunca gravado)", () => {
  it("avulso: pago ou pendente; pacote: em fechamento, fechado a receber ou pago; inativo: cancelado", () => {
    expect(financialStatus(it_({}))).toBe("pendente");
    expect(financialStatus(it_({ pago_em: "2026-11-02T10:00" }))).toBe("pago");
    expect(financialStatus(it_({ cobranca: "pacote" }))).toBe("em_fechamento");
    expect(financialStatus(it_({ cobranca: "pacote", fechamento_id: "f1" }))).toBe("fechado");
    expect(financialStatus(it_({ cobranca: "pacote", fechamento_id: "f1", fechamento_pago_em: "2026-11-03T09:00" }))).toBe("pago");
    expect(financialStatus(it_({ status: "faltou", pago_em: "x" }))).toBe("cancelado");
  });

  it("realizado: concluído, ou agendado que já terminou; falta e cancelado nunca", () => {
    expect(isRealized(it_({}), NOW)).toBe(true);
    expect(isRealized(it_({ starts_at: "2026-11-03T11:30", ends_at: "2026-11-03T12:30" }), NOW)).toBe(false);
    expect(isRealized(it_({ status: "concluido", ends_at: "2026-11-05T10:00" }), NOW)).toBe(true);
    expect(isRealized(it_({ status: "faltou" }), NOW)).toBe(false);
  });
});

describe("resumo", () => {
  it("total = realizado; pago e a receber somam o total; futuro, falta e cancelado ficam de fora", () => {
    const s = summarize(
      [
        it_({ pago_em: "x", preco_centavos: 7000 }),
        it_({ preco_centavos: 3000 }),
        it_({ cobranca: "pacote", fechamento_id: "f", fechamento_pago_em: "x", preco_centavos: 6500 }),
        it_({ cobranca: "pacote", preco_centavos: 4000 }),
        it_({ status: "cancelado", preco_centavos: 9999 }),
        it_({ starts_at: "2026-11-10T09:00", ends_at: "2026-11-10T10:00", preco_centavos: 8888 }),
      ],
      NOW,
    );
    expect(s).toEqual({ atendimentos: 4, total_centavos: 20500, pago_centavos: 13500, pendente_centavos: 7000 });
  });
});

describe("pacote", () => {
  it("atual = realizados soltos; previstos = futuros; fechados com total e a receber", () => {
    const fechamentos = [
      { id: "f1", titulo: "Fechamento - Outubro/2026", pago_em: null, criado_em: "2026-11-01T10:00" },
      { id: "f0", titulo: "Fechamento - Setembro/2026", pago_em: "2026-10-05T10:00", criado_em: "2026-10-01T10:00" },
    ];
    const p = buildPackages(
      [
        it_({ cobranca: "pacote", preco_centavos: 6500 }),
        it_({ cobranca: "pacote", starts_at: "2026-11-10T09:00", ends_at: "2026-11-10T10:00" }),
        it_({ cobranca: "pacote", fechamento_id: "f1", preco_centavos: 12000 }),
        it_({ cobranca: "pacote", fechamento_id: "f0", preco_centavos: 7000 }),
        it_({ cobranca: "pacote", status: "cancelado" }),
        it_({}),
      ],
      fechamentos,
      NOW,
    );
    expect(p.atual.map((a) => a.preco_centavos)).toEqual([6500]);
    expect(p.previstos).toHaveLength(1);
    expect(p.fechados.map((f) => [f.fechamento.id, f.total_centavos, f.pago])).toEqual([
      ["f1", 12000, false],
      ["f0", 7000, true],
    ]);
    expect(p.a_receber_centavos).toBe(12000);
  });

  it("título pelo mês (ou meses) dos atendimentos", () => {
    expect(packageTitle([{ starts_at: "2026-10-05T09:00" }, { starts_at: "2026-10-20T09:00" }])).toBe("Fechamento - Outubro/2026");
    expect(packageTitle([{ starts_at: "2026-09-25T09:00" }, { starts_at: "2026-10-20T09:00" }])).toBe("Fechamento - Setembro a Outubro/2026");
    expect(packageTitle([{ starts_at: "2026-12-20T09:00" }, { starts_at: "2027-01-05T09:00" }])).toBe("Fechamento - Dezembro/2026 a Janeiro/2027");
  });
});

describe("filtros", () => {
  it("períodos", () => {
    expect(periodRange("mes", "2026-11-03")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(periodRange("mes_anterior", "2026-11-03")).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(periodRange("3m", "2026-11-03")).toEqual({ from: "2026-08-04", to: "2026-11-03" });
    expect(periodRange("tudo", "2026-11-03")).toEqual({ from: null, to: null });
    expect(inRange("2026-10-31T18:00", periodRange("mes", "2026-11-03"))).toBe(false);
  });

  it("histórico: cancelado só em Todos", () => {
    const cancelado = it_({ status: "cancelado" });
    expect(matchesHistory(cancelado, "todos")).toBe(true);
    expect(matchesHistory(cancelado, "pendentes")).toBe(false);
    expect(matchesHistory(it_({ pago_em: "x" }), "pagos")).toBe(true);
    expect(matchesHistory(it_({ cobranca: "pacote", fechamento_id: "f" }), "pendentes")).toBe(true);
  });
});

describe("mensagem do fechamento", () => {
  const itens = [
    { starts_at: "2026-10-06T09:00", servico_nome: "Manicure e pedicure", preco_centavos: 6500 },
    { starts_at: "2026-10-20T09:00", servico_nome: "Blindagem", preco_centavos: 7000 },
  ];
  it("lista com data, serviço e valor, o total e o fecho", () => {
    const m = statementMessage({ nome: "ANA SOUZA", titulo: "Fechamento - Outubro/2026", itens, totalCentavos: 13500, negocio: "Studio Exemplo" }).replace(/ /g, " ");
    expect(m).toBe(
      [
        "Olá, Ana! Segue o seu fechamento (Outubro/2026):",
        "",
        "• 06/10 – Manicure e pedicure: R$ 65,00",
        "• 20/10 – Blindagem: R$ 70,00",
        "",
        "Total: R$ 135,00",
        "",
        "Para combinar o pagamento, é só me responder por aqui.",
        "— Studio Exemplo",
      ].join("\n"),
    );
  });
  it("prévia e recibo", () => {
    expect(statementMessage({ nome: "Ana", titulo: "Fechamento - Outubro/2026", itens, totalCentavos: 13500, previa: true })).toContain(
      "Segue o resumo dos seus atendimentos (Outubro/2026), até agora:",
    );
    expect(statementMessage({ nome: "Ana", titulo: "Fechamento - Outubro/2026", itens, totalCentavos: 13500, pago: true })).toContain(
      "Pagamento recebido. Muito obrigada!",
    );
  });
});
