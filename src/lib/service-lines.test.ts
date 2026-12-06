import { describe, expect, it } from "vitest";
import { MAX_SERVICOS, joinNames, lineOf, parseServiceIds, sumLines } from "./service-lines";

const a = { id: "a", nome: "Manicure", descricao: "", preco_centavos: 3700, duracao_minutos: 45, foto_url: null };
const b = { id: "b", nome: "Design de sobrancelhas", descricao: "", preco_centavos: 4000, duracao_minutos: 30, foto_url: null };

describe("service-lines", () => {
  it("soma preço e duração", () => {
    expect(sumLines([lineOf(a), lineOf(b)])).toEqual({ preco_centavos: 7700, duracao_minutos: 75 });
    expect(sumLines([])).toEqual({ preco_centavos: 0, duracao_minutos: 0 });
  });

  it("une os nomes na ordem", () => {
    expect(joinNames([lineOf(b), lineOf(a)])).toBe("Design de sobrancelhas + Manicure");
  });

  it("lê ids da URL ou do formulário sem vazios nem repetidos, com limite", () => {
    const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
    expect(parseServiceIds(`${u(1)}, ${u(2)},,${u(1)}`)).toEqual([u(1), u(2)]);
    expect(parseServiceIds([u(2), u(1), u(2)])).toEqual([u(2), u(1)]);
    expect(parseServiceIds(null)).toEqual([]);
    expect(parseServiceIds(Array.from({ length: 10 }, (_, i) => u(i)))).toHaveLength(MAX_SERVICOS);
  });

  it("descarta o que não é um id válido (antes virava erro 500 no banco)", () => {
    const u = "00000000-0000-4000-8000-000000000001";
    expect(parseServiceIds("x")).toEqual([]);
    expect(parseServiceIds(`x,${u},' or 1=1 --,123`)).toEqual([u]);
    expect(parseServiceIds(["../etc", "", u.toUpperCase()])).toEqual([u.toUpperCase()]);
  });
});
