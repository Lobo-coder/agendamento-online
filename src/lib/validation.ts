import { z } from "zod";
import { normalizePhone } from "./format";
import { MAX_SERVICOS } from "./service-lines";
import { DATE_RE, TIME_RE } from "./time";

const trimmed = (max: number) => z.string().trim().max(max);

/** E-mail opcional: vazio vira null. */
export const optionalEmail = z
  .string()
  .trim()
  .max(120, "E-mail muito longo.")
  .optional()
  .transform((v) => v || null)
  .refine((v) => v === null || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "E-mail inválido.");

export const bookingSchema = z.object({
  servicoIds: z
    .array(z.uuid({ error: "Serviço inválido." }), { error: "Escolha ao menos um serviço." })
    .min(1, "Escolha ao menos um serviço.")
    .max(MAX_SERVICOS, `Escolha no máximo ${MAX_SERVICOS} serviços por horário.`)
    .transform((ids) => [...new Set(ids)]),
  date: z.string().regex(DATE_RE, "Data inválida."),
  time: z.string().regex(TIME_RE, "Horário inválido."),
  nome: trimmed(80).min(2, "Digite seu nome."),
  whatsapp: z.string().transform((v, ctx) => {
    const phone = normalizePhone(v);
    if (!phone) {
      ctx.addIssue({ code: "custom", message: "WhatsApp inválido. Use DDD + número." });
      return z.NEVER;
    }
    return phone;
  }),
  email: optionalEmail,
  observacao: trimmed(500).default(""),
});

export type BookingInput = z.input<typeof bookingSchema>;

/** Primeiro erro de validação em texto, para mostrar na tela. */
export const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Dados inválidos.";
