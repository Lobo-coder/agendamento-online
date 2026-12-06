import { describe, expect, it } from "vitest";
import { checkPlacement } from "./availability";
import { MAX_OCCURRENCES, describeRecurrence, extensionDates, generateDates, nthWeekdayOfMonth, untilFromHorizon } from "./recurrence";
import { addMonthsClamped, daysBetween, endOfMonth } from "./time";

describe("datas da recorrência", () => {
  it("semanal e a cada N semanas, até a data final (inclusive)", () => {
    expect(generateDates("2026-11-03", "semanal", "2026-11-24")).toEqual(["2026-11-03", "2026-11-10", "2026-11-17", "2026-11-24"]);
    expect(generateDates("2026-11-03", "quinzenal", "2026-12-01")).toEqual(["2026-11-03", "2026-11-17", "2026-12-01"]);
    expect(generateDates("2026-11-03", "4_semanas", "2026-12-31")).toEqual(["2026-11-03", "2026-12-01", "2026-12-29"]);
  });

  it("mensal repete a mesma semana do mês (2ª terça → 2ª terça)", () => {
    expect(nthWeekdayOfMonth("2026-11-10")).toBe(2);
    expect(generateDates("2026-11-10", "mensal", "2027-02-28")).toEqual(["2026-11-10", "2026-12-08", "2027-01-12", "2027-02-09"]);
  });

  it("mensal na 5ª semana usa a última quando o mês não tem 5ª", () => {
    // 31/12/2026 é a 5ª quinta. Janeiro de 2027 (quintas 7, 14, 21, 28) e fevereiro (4, 11, 18, 25) não têm 5ª.
    expect(generateDates("2026-12-31", "mensal", "2027-02-28")).toEqual(["2026-12-31", "2027-01-28", "2027-02-25"]);
  });

  it("nunca passa do limite de segurança", () => {
    expect(generateDates("2026-01-06", "semanal", "2030-01-01")).toHaveLength(MAX_OCCURRENCES);
  });

  it("período: fim do mês, 30 dias e meses (com o dia ajustado)", () => {
    expect(untilFromHorizon("2026-11-10", "mes")).toBe("2026-11-30");
    expect(untilFromHorizon("2026-11-10", "30d")).toBe("2026-12-10");
    expect(untilFromHorizon("2026-11-30", "3m")).toBe("2027-02-28");
    expect(untilFromHorizon("2026-11-03", "12m")).toBe("2027-11-03");
    expect(untilFromHorizon("2028-02-29", "12m")).toBe("2029-02-28");
    // 1 ano de atendimentos toda semana cabe na trava de segurança
    expect(generateDates("2026-11-03", "semanal", untilFromHorizon("2026-11-03", "12m")).length).toBeLessThanOrEqual(MAX_OCCURRENCES);
    expect(endOfMonth("2028-02-10")).toBe("2028-02-29");
    expect(addMonthsClamped("2026-01-31", 1)).toBe("2026-02-28");
    expect(daysBetween("2026-11-03", "2026-11-10")).toBe(7);
    expect(daysBetween("2026-11-10", "2026-11-03")).toBe(-7);
  });
});

describe("describeRecurrence", () => {
  it("em português, com o gênero certo", () => {
    expect(describeRecurrence({ frequencia: "semanal", dia_semana: 2, horario: "14:00", inicio: "2026-11-03" })).toBe("Toda terça às 14:00");
    expect(describeRecurrence({ frequencia: "semanal", dia_semana: 6, horario: "09:00", inicio: "2026-11-07" })).toBe("Todo sábado às 09:00");
    expect(describeRecurrence({ frequencia: "quinzenal", dia_semana: 3, horario: "10:30", inicio: "2026-11-04" })).toBe(
      "A cada 2 semanas, quarta às 10:30",
    );
    expect(describeRecurrence({ frequencia: "mensal", dia_semana: 2, horario: "14:00", inicio: "2026-11-10" })).toBe("Todo mês (2ª terça) às 14:00");
    expect(describeRecurrence({ frequencia: "mensal", dia_semana: 6, horario: "09:00", inicio: "2026-11-14" })).toBe("Todo mês (2º sábado) às 09:00");
  });
});

describe("checkPlacement", () => {
  const hours = { dia_semana: 2, atende: true, abre: "09:00", fecha: "18:00", pausa_inicio: "12:00", pausa_fim: "13:00" };
  const base = { date: "2026-11-03", hours, appointments: [], blocks: [], durationMin: 60, bufferMin: 0, time: "14:00" };

  it("aceita qualquer horário exato que caiba, mesmo fora da grade", () => {
    expect(checkPlacement({ ...base, time: "14:15" })).toBeNull();
  });

  it("diz o motivo quando não cabe", () => {
    expect(checkPlacement({ ...base, hours: { ...hours, atende: false } })).toBe("fechado");
    expect(checkPlacement({ ...base, time: "17:30" })).toBe("fora_do_expediente");
    expect(checkPlacement({ ...base, time: "08:30" })).toBe("fora_do_expediente");
    expect(checkPlacement({ ...base, time: "11:30" })).toBe("pausa");
    expect(checkPlacement({ ...base, blocks: [{ inicio: "2026-11-03T14:30", fim: "2026-11-03T15:00" }] })).toBe("bloqueio");
    expect(checkPlacement({ ...base, appointments: [{ starts_at: "2026-11-03T14:30", blocked_until: "2026-11-03T15:30" }] })).toBe("ocupado");
  });

  it("encostar na borda de outro atendimento não é conflito", () => {
    expect(checkPlacement({ ...base, appointments: [{ starts_at: "2026-11-03T15:00", blocked_until: "2026-11-03T16:00" }] })).toBeNull();
  });
});

describe("extensionDates (estender uma recorrência)", () => {
  it("continua do último horário e só devolve o que passa do fim atual", () => {
    expect(extensionDates("2026-12-01", "semanal", "2026-12-01", "2026-12-22")).toEqual(["2026-12-08", "2026-12-15", "2026-12-22"]);
    expect(extensionDates("2026-12-01", "quinzenal", "2026-12-05", "2027-01-20")).toEqual(["2026-12-15", "2026-12-29", "2027-01-12"]);
  });

  it("mensal mantém a mesma semana do mês", () => {
    expect(extensionDates("2026-11-10", "mensal", "2026-11-30", "2027-02-28")).toEqual(["2026-12-08", "2027-01-12", "2027-02-09"]);
  });

  it("nada a estender devolve vazio", () => {
    expect(extensionDates("2026-12-01", "semanal", "2026-12-31", "2026-12-31")).toEqual([]);
  });
});
