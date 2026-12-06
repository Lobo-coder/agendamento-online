import { describe, expect, it } from "vitest";
import { formatPhone, formatPrice, normalizePhone, parseMoney, phonePlaceholder } from "./format";

describe("telefone", () => {
  it("normaliza formatos comuns para 55 + DDD + número", () => {
    expect(normalizePhone("(83) 99999-8888")).toBe("5583999998888");
    expect(normalizePhone("+55 83 99999-8888")).toBe("5583999998888");
    expect(normalizePhone("8332221111")).toBe("558332221111");
    expect(normalizePhone("99999-8888")).toBeNull();
  });
  it("formata para exibir", () => {
    expect(formatPhone("5583999998888")).toBe("(83) 99999-8888");
  });
});

describe("dinheiro", () => {
  it("entende vírgula, ponto de milhar e R$", () => {
    expect(parseMoney("50")).toBe(5000);
    expect(parseMoney("35,50")).toBe(3550);
    expect(parseMoney("R$ 1.234,56")).toBe(123456);
    expect(parseMoney("abc")).toBeNull();
  });
});

describe("formatPrice", () => {
  it("mostra 'Sem custo' para preço zero e reais para o resto", () => {
    expect(formatPrice(0)).toBe("Sem custo");
    expect(formatPrice(7000).replace(/\s/g, " ")).toBe("R$ 70,00");
  });
});

describe("phonePlaceholder", () => {
  it("usa o DDD do WhatsApp do negócio; sem WhatsApp, pede o DDD", () => {
    expect(phonePlaceholder("5583988887777")).toBe("(83) 99999-9999");
    expect(phonePlaceholder("1133334444")).toBe("(11) 99999-9999");
    expect(phonePlaceholder("")).toBe("(DDD) 99999-9999");
  });
});
