import { describe, expect, it } from "vitest";
import { fillMessage, firstName, weeklyMessage } from "./messages";

const base = { nome: "Maria Clara Souza", servico: "Blindagem", data: "2026-11-03", horario: "14:00" };

describe("fillMessage", () => {
  it("troca as variáveis, com a data real e só o primeiro nome", () => {
    expect(fillMessage("Oi [NOME], [SERVIÇO] em [DATA] às [HORÁRIO]", base)).toBe("Oi Maria, Blindagem em terça-feira, 3 de novembro às 14:00");
  });

  it("aceita marcador sem acento e em qualquer caixa; desconhecido fica como está", () => {
    expect(fillMessage("[servico] [Horario] [XPTO]", base)).toBe("Blindagem 14:00 [XPTO]");
  });

  it("[VALOR] sai em reais; sem valor, vazio", () => {
    expect(fillMessage("[VALOR]", { ...base, precoCentavos: 7000 }).replace(/\s/g, " ")).toBe("R$ 70,00");
    expect(fillMessage("[VALOR]", base)).toBe("");
  });
});

describe("firstName", () => {
  it("arruma nome todo em maiúscula ou minúscula e respeita o que já está bem escrito", () => {
    expect(firstName("MARIA CLARA")).toBe("Maria");
    expect(firstName("  joana  ")).toBe("Joana");
    expect(firstName("McKenzie Silva")).toBe("McKenzie");
  });
});

describe("weeklyMessage", () => {
  const itens = [
    { starts_at: "2026-11-03T09:00", servico_nome: "Manicure e pedicure" },
    { starts_at: "2026-11-06T15:30", servico_nome: "Design de sobrancelhas" },
  ];
  const template = "Olá, [NOME]! Seus horários:\n\n[AGENDAMENTOS]\n\nLocal: [LOCAL]\n\nAté lá!";

  it("lista os horários da cliente, um por linha, com o endereço", () => {
    expect(weeklyMessage({ template, nome: "ANA", itens, local: "Rua Exemplo, 100" })).toBe(
      "Olá, Ana! Seus horários:\n\n• Terça-feira, 3 de novembro, às 09:00 – Manicure e pedicure\n• Sexta-feira, 6 de novembro, às 15:30 – Design de sobrancelhas\n\nLocal: Rua Exemplo, 100\n\nAté lá!",
    );
  });

  it("sem endereço, a linha do [LOCAL] some sem deixar buraco", () => {
    expect(weeklyMessage({ template, nome: "Ana", itens: itens.slice(0, 1), local: " " })).toBe(
      "Olá, Ana! Seus horários:\n\n• Terça-feira, 3 de novembro, às 09:00 – Manicure e pedicure\n\nAté lá!",
    );
  });
});
