import { beforeEach, describe, expect, it, vi } from "vitest";

const createBooking = vi.fn();
vi.mock("@/lib/booking", () => ({ createBooking: (...a: unknown[]) => createBooking(...a) }));
vi.mock("@/lib/data", () => ({ getSettings: async () => ({ msg_agendamento: "Oi [NOME]", whatsapp: "5511999990000" }) }));

const { POST } = await import("./route");

const pedido = (extra: Record<string, unknown> = {}) =>
  new Request("http://site.test/api/agendar", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}` },
    body: JSON.stringify({
      servicoIds: ["9b0c4f2e-2f4a-4c55-9a51-6f0d2f1a2b3c"],
      date: "2026-11-03",
      time: "09:00",
      nome: "Ana",
      whatsapp: "(83) 99999-8888",
      ...extra,
    }),
  });

describe("POST /api/agendar", () => {
  beforeEach(() => createBooking.mockReset());

  it("campo isca preenchido: responde como se tivesse dado certo e não agenda nada", async () => {
    const r = await POST(pedido({ website: "http://spam.example" }));
    expect(r.status).toBe(201);
    expect(createBooking).not.toHaveBeenCalled();
  });

  it("campo isca vazio: agenda e devolve o link do agendamento", async () => {
    createBooking.mockResolvedValue({ ok: true, id: "x", token: "abc", lines: [{ nome: "Blindagem" }] });
    const r = await POST(pedido({ website: "" }));
    expect(r.status).toBe(201);
    expect(createBooking).toHaveBeenCalledOnce();
    expect(await r.json()).toMatchObject({ link: "/agendamento/abc" });
  });
});
