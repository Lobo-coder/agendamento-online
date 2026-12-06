import { describe, expect, it } from "vitest";
import { computeSlots, effectiveHours, freeWindows, mergeWindows } from "./availability";
import type { BusinessHour } from "./types";

const hours: BusinessHour = { dia_semana: 1, atende: true, abre: "09:00", fecha: "12:00", pausa_inicio: null, pausa_fim: null };
const base = { date: "2026-10-12", hours, appointments: [], blocks: [], durationMin: 60, bufferMin: 0, stepMin: 30 };

describe("computeSlots", () => {
  it("oferece a grade do expediente sem passar do fechamento", () => {
    expect(computeSlots(base)).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00"]);
  });

  it("dia fechado não tem horários", () => {
    expect(computeSlots({ ...base, hours: { ...hours, atende: false } })).toEqual([]);
    expect(computeSlots({ ...base, hours: undefined })).toEqual([]);
  });

  it("terminar às 10:00 libera as 10:00 (sem conflito na borda)", () => {
    const slots = computeSlots({ ...base, appointments: [{ starts_at: "2026-10-12T09:00", blocked_until: "2026-10-12T10:00" }] });
    expect(slots).toEqual(["10:00", "10:30", "11:00"]);
  });

  it("respeita o intervalo entre clientes e oferece o encaixe logo depois", () => {
    const slots = computeSlots({
      ...base,
      bufferMin: 15,
      appointments: [{ starts_at: "2026-10-12T09:00", blocked_until: "2026-10-12T10:15" }],
    });
    // 10:30 + 60 + 15 cabe até 11:45; 11:00 + 60 = 12:00 no limite.
    expect(slots).toEqual(["10:15", "10:30", "11:00"]);
  });

  it("não marca atendimento atravessando a pausa nem um bloqueio", () => {
    const withPause = computeSlots({ ...base, hours: { ...hours, pausa_inicio: "10:00", pausa_fim: "10:30" } });
    expect(withPause).toEqual(["09:00", "10:30", "11:00"]);
    const withBlock = computeSlots({ ...base, blocks: [{ inicio: "2026-10-12T11:00", fim: "2026-10-12T12:00" }] });
    expect(withBlock).toEqual(["09:00", "09:30", "10:00"]);
  });

  it("aplica a antecedência mínima a partir de agora", () => {
    expect(computeSlots({ ...base, now: "2026-10-12T08:50", minNoticeMin: 60 })).toEqual(["10:00", "10:30", "11:00"]);
  });
});

describe("effectiveHours", () => {
  const semana: BusinessHour[] = [
    { dia_semana: 1, atende: false, abre: "09:00", fecha: "18:00", pausa_inicio: null, pausa_fim: null },
    { dia_semana: 6, atende: true, abre: "09:00", fecha: "18:00", pausa_inicio: "12:00", pausa_fim: "13:00" },
  ];

  it("sem dia especial, vale o horário da semana", () => {
    expect(effectiveHours("2026-11-07", semana)).toEqual(semana[1]); // sábado
    expect(effectiveHours("2026-11-08", semana)).toBeUndefined(); // domingo sem cadastro
  });

  it("o dia especial substitui o horário só naquela data, sem pausa", () => {
    const ex = [{ data: "2026-11-07", abre: "09:00", fecha: "14:00", motivo: "" }];
    expect(effectiveHours("2026-11-07", semana, ex)).toEqual({ dia_semana: 6, atende: true, abre: "09:00", fecha: "14:00", pausa_inicio: null, pausa_fim: null });
    expect(effectiveHours("2026-11-14", semana, ex)).toEqual(semana[1]);
  });

  it("abre um dia que normalmente é folga", () => {
    const ex = [{ data: "2026-11-09", abre: "10:00", fecha: "16:00", motivo: "Encaixe" }];
    expect(effectiveHours("2026-11-09", semana, ex)?.atende).toBe(true);
  });
});

describe("freeWindows", () => {
  const dia = { date: "2026-10-12", hours, appointments: [], blocks: [], bufferMin: 0, stepMin: 30 };

  it("dia sem nada marcado: o expediente inteiro", () => {
    expect(freeWindows(dia)).toEqual([["09:00", "12:00"]]);
  });

  it("tira atendimentos, bloqueios, pausa e o que já passou", () => {
    const janelas = freeWindows({
      ...dia,
      hours: { ...hours, fecha: "18:00", pausa_inicio: "12:00", pausa_fim: "13:00" },
      appointments: [{ starts_at: "2026-10-12T10:00", blocked_until: "2026-10-12T11:00" }],
      blocks: [{ inicio: "2026-10-12T15:00", fim: "2026-10-12T16:00" }],
      now: "2026-10-12T09:12",
    });
    expect(janelas).toEqual([
      ["09:12", "10:00"],
      ["11:00", "12:00"],
      ["13:00", "15:00"],
      ["16:00", "18:00"],
    ]);
  });

  it("ignora sobras menores que o passo e dia fechado", () => {
    const janelas = freeWindows({ ...dia, appointments: [{ starts_at: "2026-10-12T09:15", blocked_until: "2026-10-12T12:00" }] });
    expect(janelas).toEqual([]);
    expect(freeWindows({ ...dia, hours: { ...hours, atende: false } })).toEqual([]);
  });
});

describe("mergeWindows", () => {
  it("junta janelas de agendas diferentes que se encostam ou cruzam", () => {
    expect(
      mergeWindows([
        [["09:00", "10:00"], ["14:00", "15:00"]],
        [["09:30", "11:00"], ["16:00", "17:00"]],
      ]),
    ).toEqual([
      ["09:00", "11:00"],
      ["14:00", "15:00"],
      ["16:00", "17:00"],
    ]);
  });
});
