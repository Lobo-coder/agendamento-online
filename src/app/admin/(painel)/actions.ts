"use server";

/**
 * Ações do painel. TODA ação começa com requireAdmin(): uma server action é um endpoint
 * público, quem chama não precisa ter passado pela tela.
 */
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/admin";
import {
  cancelSeriesFrom,
  changeRecurrenceUntil,
  changeAppointmentClient,
  closePackage,
  changeAppointmentServices,
  createBooking,
  createRecurringBooking,
  endRecurrence,
  rescheduleAppointment,
  rescheduleSeries,
  type EditError,
} from "@/lib/booking";
import { FREQUENCIES, HORIZONS, type Frequency, type Horizon } from "@/lib/recurrence";
import {
  addGalleryPhoto,
  createBlock,
  createResource,
  createService,
  deleteBlock,
  deleteClient,
  deleteFechamento,
  deleteClientData,
  deleteDayException,
  deleteGalleryPhoto,
  deleteResource,
  deleteService,
  getServicePhoto,
  getSettings,
  moveGalleryPhoto,
  saveBusinessHours,
  saveDayException,
  markRemindersSent,
  setAppointmentBilling,
  setAppointmentPaid,
  setFechamentoPaid,
  setAppointmentNote,
  setAppointmentStatus,
  shrinkFutureBuffers,
  updateClient,
  updateResource,
  updateService,
  updateSettings,
} from "@/lib/data";
import { isConflictError } from "@/lib/db";
import { normalizePhone, parseMoney } from "@/lib/format";
import { deleteImage, isUploadedUrl } from "@/lib/storage";
import { DATE_RE, TIME_RE, addDays, toMin, todayInTz } from "@/lib/time";
import { bookingSchema, firstError, optionalEmail } from "@/lib/validation";

export type ActionState = { ok?: string; error?: string } | null;

const str = (fd: FormData, key: string) => String(fd.get(key) ?? "").trim();
/** "2026-11-17" → "17/11" */
const dm = (d: string) => `${d.slice(8)}/${d.slice(5, 7)}`;
const int = (fd: FormData, key: string) => Number.parseInt(str(fd, key), 10);

/* ---------- agendamentos ---------- */

const statusSchema = z.enum(["agendado", "concluido", "cancelado", "faltou"]);

export async function changeStatus(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  const status = statusSchema.safeParse(str(fd, "status"));
  if (!id.success || !status.success) return { error: "Pedido inválido." };
  try {
    await setAppointmentStatus(id.data, status.data);
  } catch (e) {
    // Reativar um cancelado cujo horário já foi ocupado por outra pessoa.
    if (isConflictError(e)) return { error: "Esse horário já está ocupado por outro agendamento." };
    throw e;
  }
  refresh();
  return { ok: "Atualizado." };
}

/** Pedido de exclusão de dados (LGPD): apaga o cliente e todo o histórico dele. */
export async function forgetClient(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  if (!id.success) return { error: "Pedido inválido." };
  await deleteClientData(id.data);
  refresh();
  return { ok: "Dados apagados." };
}

export async function createManualBooking(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = bookingSchema.safeParse({
    servicoIds: fd.getAll("servicoIds").map(String),
    date: str(fd, "date"),
    time: str(fd, "time"),
    nome: str(fd, "nome"),
    whatsapp: str(fd, "whatsapp"),
    email: str(fd, "email"),
    observacao: str(fd, "observacao"),
  });
  if (!parsed.success) return { error: firstError(parsed.error) };

  // "Repetir": cliente fixa. Cria a regra e os atendimentos do período (ou diz quais datas não cabem).
  const frequencia = str(fd, "frequencia");
  if (frequencia) {
    const horizonte = str(fd, "horizonte");
    if (!FREQUENCIES.some((f) => f.value === frequencia) || !HORIZONS.some((h) => h.value === horizonte)) return { error: "Escolha a frequência e o período." };
    const r = await createRecurringBooking(
      {
        ...parsed.data,
        data: parsed.data.date,
        horario: parsed.data.time,
        frequencia: frequencia as Frequency,
        horizonte: horizonte as Horizon,
      },
      fd.get("pular") === "on",
    );
    if (r.status === "conflicts") {
      const lista = r.conflitos.map((c) => `${dm(c.data)} (${c.motivo})`).join("; ");
      return {
        error: `${r.conflitos.length} de ${r.total} datas não cabem: ${lista}. Nada foi criado. Marque "pular as datas que não cabem" para criar as outras, ou troque o horário.`,
      };
    }
    if (r.status === "error") {
      return {
        error:
          r.error === "nenhuma_livre"
            ? "Nenhuma das datas cabe nesse horário. Escolha outro dia, horário ou frequência."
            : r.error === "servico_invalido"
              ? "Serviços inválidos."
              : "Data ou horário inválido.",
      };
    }
    refresh();
    const pulados = r.ignorados.length ? ` Ficaram de fora: ${r.ignorados.map((i) => `${dm(i.data)} (${i.motivo})`).join("; ")}.` : "";
    return { ok: `Cliente fixa criada: ${r.criados} ${r.criados === 1 ? "horário marcado" : "horários marcados"}.${pulados}` };
  }

  const result = await createBooking(parsed.data, "painel");
  if (!result.ok) {
    return {
      error:
        result.error === "horario_indisponivel"
          ? "Esse horário não está livre (ocupado, bloqueado ou fora do expediente)."
          : "Serviços ou data inválidos.",
    };
  }
  refresh();
  return { ok: "Agendamento criado." };
}

/* ---------- editar atendimento ---------- */

const EDIT_ERRORS: Record<EditError, string> = {
  nao_encontrado: "Esse agendamento não existe mais.",
  data_invalida: "Data ou horário inválido.",
  servico_invalido: "Escolha ao menos um serviço.",
  bloqueado: "Esse período está bloqueado na agenda. Remova o bloqueio para marcar aqui.",
  conflito: "Isso bate em outro atendimento. Escolha outro horário ou tire um serviço.",
  cliente_invalida: "Cliente não encontrada.",
};

const editResult = (r: { ok: true } | { ok: false; error: EditError }, ok: string): ActionState => {
  if (!r.ok) return { error: EDIT_ERRORS[r.error] };
  refresh();
  return { ok };
};

export async function reschedule(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  if (!id.success) return { error: "Pedido inválido." };
  const r = await rescheduleAppointment(id.data, str(fd, "date"), str(fd, "time"));
  return editResult(r, `Remarcado para ${str(fd, "date").split("-").reverse().join("/")} às ${str(fd, "time")}.`);
}

export async function changeServices(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  const ids = z.array(z.uuid()).safeParse(fd.getAll("servicoIds").map(String));
  if (!id.success || !ids.success) return { error: "Pedido inválido." };
  const precoRaw = str(fd, "preco");
  const preco = precoRaw ? parseMoney(precoRaw) : null;
  if (precoRaw && preco === null) return { error: "Valor inválido. Ex.: 85 ou 85,50." };
  return editResult(await changeAppointmentServices(id.data, ids.data, preco), "Serviços atualizados.");
}

export async function changeClient(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  const cliente = z.uuid().safeParse(str(fd, "clienteId"));
  if (!id.success || !cliente.success) return { error: "Escolha uma cliente da lista." };
  return editResult(await changeAppointmentClient(id.data, cliente.data), "Cliente trocada.");
}

export async function saveNote(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  if (!id.success) return { error: "Pedido inválido." };
  const obs = str(fd, "observacao");
  if (obs.length > 500) return { error: "Observação: até 500 letras." };
  await setAppointmentNote(id.data, obs);
  refresh();
  return { ok: "Observação salva." };
}

/* ---------- lembretes da semana ---------- */

/** Marca (sent=1) ou desmarca (sent=0) os atendimentos de uma cliente como lembrados. */
export async function markReminders(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const ids = z.array(z.uuid()).min(1).safeParse(fd.getAll("ids").map(String));
  if (!ids.success) return { error: "Pedido inválido." };
  const sent = str(fd, "sent") === "1";
  await markRemindersSent(ids.data, sent);
  refresh();
  return { ok: sent ? "Marcado como enviado." : "Desmarcado." };
}

/* ---------- financeiro ---------- */

export async function markPaid(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  if (!id.success) return { error: "Pedido inválido." };
  const paid = str(fd, "paid") === "1";
  if (!(await setAppointmentPaid(id.data, paid))) {
    return { error: "Esse atendimento é de pacote (é pago no fechamento) ou foi cancelado." };
  }
  refresh();
  return { ok: paid ? "Pagamento registrado." : "Pagamento desmarcado." };
}

export async function changeBilling(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  const cobranca = z.enum(["avulso", "pacote"]).safeParse(str(fd, "cobranca"));
  if (!id.success || !cobranca.success) return { error: "Pedido inválido." };
  if (!(await setAppointmentBilling(id.data, cobranca.data))) {
    return { error: "Não dá para mudar: ou já está num fechamento (desfaça o fechamento antes), ou já foi pago individualmente (desmarque o pagamento antes)." };
  }
  refresh();
  return { ok: cobranca.data === "pacote" ? "Passou para o pacote." : "Passou a ser pago a cada atendimento." };
}

export async function closeClientPackage(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "clienteId"));
  if (!id.success) return { error: "Pedido inválido." };
  const r = await closePackage(id.data);
  if (!r.ok) {
    return {
      error: r.error === "nada_para_fechar" ? "Não há atendimentos de pacote já realizados para fechar." : "Algum atendimento mudou agora há pouco. Recarregue a página e tente de novo.",
    };
  }
  refresh();
  return { ok: `${r.titulo} feito com ${r.itens} ${r.itens === 1 ? "atendimento" : "atendimentos"}.` };
}

export async function payPackage(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  if (!id.success) return { error: "Pedido inválido." };
  const paid = str(fd, "paid") === "1";
  await setFechamentoPaid(id.data, paid);
  refresh();
  return { ok: paid ? "Fechamento pago." : "Pagamento do fechamento desmarcado." };
}

export async function undoPackage(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  if (!id.success) return { error: "Pedido inválido." };
  if (!(await deleteFechamento(id.data))) return { error: "Esse fechamento já está pago. Desmarque o pagamento antes de desfazer." };
  refresh();
  return { ok: "Fechamento desfeito. Os atendimentos voltaram a ficar em aberto." };
}

/* ---------- clientes fixas: este e os próximos ---------- */

export async function rescheduleFromHere(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  if (!id.success) return { error: "Pedido inválido." };
  const r = await rescheduleSeries(id.data, str(fd, "date"), str(fd, "time"), fd.get("pular") === "on");
  if (r.status === "error") return { error: r.error === "data_invalida" ? "Data ou horário inválido." : "Este atendimento não é de uma cliente fixa." };
  if (r.status === "conflicts") {
    const lista = r.conflitos.map((c) => `${dm(c.data)} iria para ${dm(c.novaData)} (${c.motivo})`).join("; ");
    return { error: `Nada mudou: ${lista}. Marque "pular as que não cabem" para mover as outras.` };
  }
  refresh();
  const mantidos = r.mantidos.length ? ` Ficaram onde estavam: ${r.mantidos.map((m) => dm(m.data)).join(", ")}.` : "";
  return { ok: `${r.alterados} ${r.alterados === 1 ? "horário remarcado" : "horários remarcados"}.${mantidos}` };
}

export async function cancelFromHere(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  if (!id.success) return { error: "Pedido inválido." };
  const n = await cancelSeriesFrom(id.data);
  refresh();
  return { ok: `${n} ${n === 1 ? "horário cancelado" : "horários cancelados"}. A cliente fixa foi encerrada; os anteriores ficam no histórico.` };
}

export async function changeRecurrenceDuration(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  if (!id.success) return { error: "Pedido inválido." };
  const r = await changeRecurrenceUntil(id.data, str(fd, "ate"), fd.get("pular") === "on");
  if (r.status === "error") {
    const texto = {
      nao_encontrada: "Cliente fixa não encontrada.",
      encerrada: "Esta cliente fixa já foi encerrada.",
      data_invalida: "Escolha uma data válida.",
      sem_mudanca: "A recorrência já termina nesta data.",
      muito_longe: "A recorrência pode durar no máximo 24 meses a partir do início.",
      no_passado: "O novo fim não pode ser antes de hoje nem do início da recorrência.",
    }[r.error];
    return { error: texto };
  }
  if (r.status === "conflicts") {
    const lista = r.conflitos.map((c) => `${dm(c.data)} (${c.motivo})`).join("; ");
    return { error: `${r.conflitos.length} datas não cabem: ${lista}. Nada mudou. Marque "pular as datas que não cabem" para criar as outras.` };
  }
  refresh();
  const criados = r.criados ? `${r.criados} ${r.criados === 1 ? "horário novo marcado" : "horários novos marcados"}.` : "";
  const cancelados = r.cancelados ? `${r.cancelados} ${r.cancelados === 1 ? "horário futuro cancelado" : "horários futuros cancelados"}.` : "";
  const pulados = r.ignorados.length ? ` Ficaram de fora: ${r.ignorados.map((i) => `${dm(i.data)} (${i.motivo})`).join("; ")}.` : "";
  return { ok: `Recorrência atualizada. ${criados} ${cancelados}${pulados}`.replace(/\s+/g, " ").trim() };
}

export async function endFixedClient(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  if (!id.success) return { error: "Pedido inválido." };
  const n = await endRecurrence(id.data);
  refresh();
  return { ok: `Encerrada. ${n} ${n === 1 ? "horário futuro cancelado" : "horários futuros cancelados"}.` };
}

/* ---------- clientes ---------- */

export async function saveClient(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  if (!id.success) return { error: "Pedido inválido." };
  const nome = str(fd, "nome");
  if (nome.length < 2 || nome.length > 80) return { error: "Nome: de 2 a 80 letras." };
  const whatsapp = normalizePhone(str(fd, "whatsapp"));
  if (!whatsapp) return { error: "WhatsApp inválido. Use DDD + número." };
  const email = optionalEmail.safeParse(str(fd, "email"));
  if (!email.success) return { error: firstError(email.error) };
  const observacoes = str(fd, "observacoes");
  if (observacoes.length > 1000) return { error: "Observações: até 1000 letras." };
  const cobranca_padrao = str(fd, "cobranca_padrao") === "pacote" ? "pacote" : "avulso";
  const r = await updateClient(id.data, { nome, whatsapp, email: email.data, observacoes, cobranca_padrao });
  if (!r.ok) return { error: "Esse WhatsApp já é de outra cliente. Abra a ficha dela pela lista de clientes." };
  refresh();
  return { ok: "Dados salvos." };
}

/** Pedido de exclusão (LGPD) pela ficha: apaga a cliente e todo o histórico, e volta para a lista. */
export async function removeClient(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  if (!id.success) return { error: "Pedido inválido." };
  await deleteClient(id.data);
  redirect("/admin/clientes");
}

/* ---------- recursos (profissionais, quadras, salas) ---------- */

export async function saveResource(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const nome = str(fd, "nome");
  if (nome.length < 1 || nome.length > 60) return { error: "Nome: de 1 a 60 letras." };
  const data = { nome, ativo: fd.get("ativo") === "on", ordem: int(fd, "ordem") || 0 };
  const id = str(fd, "id");
  if (id) {
    if (!z.uuid().safeParse(id).success) return { error: "Pedido inválido." };
    await updateResource(id, data);
  } else {
    await createResource(data);
  }
  refresh();
  return { ok: "Salvo." };
}

export async function removeResource(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  if (!id.success) return { error: "Pedido inválido." };
  const result = await deleteResource(id.data);
  refresh();
  return { ok: result === "apagado" ? "Apagado." : "Tem agendamentos no histórico, então foi só desativado." };
}

/* ---------- serviços ---------- */

/** Foto do serviço: só aceita o que o painel enviou (ou uma foto que já vem com o site). */
const readPhotoUrl = (url: string) => (url && (isUploadedUrl(url) || url.startsWith("/fotos/")) ? url : null);

function readService(fd: FormData) {
  const preco = parseMoney(str(fd, "preco"));
  const nome = str(fd, "nome");
  const duracao = int(fd, "duracao_minutos");
  if (nome.length < 2 || nome.length > 80) return { error: "Nome do serviço: de 2 a 80 letras." };
  if (preco === null) return { error: "Preço inválido." };
  if (!(duracao >= 5 && duracao <= 600)) return { error: "Duração: de 5 a 600 minutos." };
  if (fd.getAll("recursos").length === 0) return { error: "Marque quem/onde faz este serviço." };
  return {
    data: {
      nome,
      descricao: str(fd, "descricao").slice(0, 300),
      preco_centavos: preco,
      duracao_minutos: duracao,
      ativo: fd.get("ativo") === "on",
      ordem: int(fd, "ordem") || 0,
      foto_url: readPhotoUrl(str(fd, "foto_url")),
      recursos: fd.getAll("recursos").map(String).filter((id) => z.uuid().safeParse(id).success),
    },
  };
}

export async function saveService(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const s = readService(fd);
  if ("error" in s) return { error: s.error };
  const id = str(fd, "id");
  if (id) {
    if (!z.uuid().safeParse(id).success) return { error: "Pedido inválido." };
    const antiga = await getServicePhoto(id);
    await updateService(id, s.data);
    if (antiga && antiga !== s.data.foto_url) await deleteImage(antiga);
  } else {
    await createService(s.data);
  }
  refresh();
  return { ok: "Serviço salvo." };
}

export async function removeService(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  if (!id.success) return { error: "Pedido inválido." };
  const result = await deleteService(id.data);
  refresh();
  return { ok: result === "apagado" ? "Serviço apagado." : "Serviço tem histórico, então foi só desativado." };
}

/* ---------- horário de funcionamento e bloqueios ---------- */

export async function saveHours(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const hours = [];
  for (let d = 0; d <= 6; d++) {
    const atende = fd.get(`atende_${d}`) === "on";
    const abre = str(fd, `abre_${d}`) || "09:00";
    const fecha = str(fd, `fecha_${d}`) || "18:00";
    const pi = str(fd, `pausa_inicio_${d}`);
    const pf = str(fd, `pausa_fim_${d}`);
    if (![abre, fecha].every((t) => TIME_RE.test(t))) return { error: "Horário inválido." };
    if (atende && toMin(fecha) <= toMin(abre)) return { error: "O horário de fechar precisa ser depois do de abrir." };
    const hasPause = Boolean(pi || pf);
    if (hasPause) {
      if (!TIME_RE.test(pi) || !TIME_RE.test(pf)) return { error: "Preencha início e fim da pausa (ou deixe os dois vazios)." };
      if (toMin(pf) <= toMin(pi) || toMin(pi) < toMin(abre) || toMin(pf) > toMin(fecha)) {
        return { error: "A pausa precisa ficar dentro do expediente." };
      }
    }
    hours.push({ dia_semana: d, atende, abre, fecha, pausa_inicio: hasPause ? pi : null, pausa_fim: hasPause ? pf : null });
  }
  await saveBusinessHours(hours);
  refresh();
  return { ok: "Horários salvos." };
}

export async function addBlock(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const date = str(fd, "data");
  const ate = str(fd, "ate") || date;
  const diaInteiro = fd.get("dia_inteiro") === "on";
  const inicioHora = str(fd, "inicio");
  const fimHora = str(fd, "fim");
  if (!DATE_RE.test(date) || !DATE_RE.test(ate) || ate < date) return { error: "Datas inválidas." };

  let inicio: string, fim: string;
  if (diaInteiro) {
    inicio = `${date}T00:00`;
    fim = `${addDays(ate, 1)}T00:00`;
  } else {
    if (!TIME_RE.test(inicioHora) || !TIME_RE.test(fimHora)) return { error: "Informe o horário de início e de fim." };
    inicio = `${date}T${inicioHora}`;
    fim = `${ate}T${fimHora}`;
    if (fim <= inicio) return { error: "O fim precisa ser depois do início." };
  }
  const recurso = str(fd, "recurso_id");
  if (recurso && !z.uuid().safeParse(recurso).success) return { error: "Pedido inválido." };
  await createBlock({ recurso_id: recurso || null, inicio, fim, motivo: str(fd, "motivo").slice(0, 120) });
  refresh();
  return { ok: "Bloqueio criado. Agendamentos que já existiam nesse período continuam valendo." };
}

export async function removeBlock(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  if (!id.success) return { error: "Pedido inválido." };
  await deleteBlock(id.data);
  refresh();
  return { ok: "Bloqueio removido." };
}

/** Dia especial: horário diferente numa data (ou atender num dia de folga). Substitui o que já houver na data. */
export async function addDayException(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const data = str(fd, "data");
  const abre = str(fd, "abre");
  const fecha = str(fd, "fecha");
  if (!DATE_RE.test(data)) return { error: "Data inválida." };
  if (!TIME_RE.test(abre) || !TIME_RE.test(fecha)) return { error: "Informe o horário de abrir e de fechar." };
  if (toMin(fecha) <= toMin(abre)) return { error: "O horário de fechar precisa ser depois do de abrir." };
  await saveDayException({ data, abre, fecha, motivo: str(fd, "motivo").slice(0, 120) });
  refresh();
  return { ok: "Dia especial salvo. Agendamentos que já existiam nessa data continuam valendo." };
}

export async function removeDayException(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const data = str(fd, "data");
  if (!DATE_RE.test(data)) return { error: "Pedido inválido." };
  await deleteDayException(data);
  refresh();
  return { ok: "Dia especial removido: a data volta ao horário normal." };
}

/* ---------- configurações ---------- */

export async function saveSettings(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const whatsappRaw = str(fd, "whatsapp");
  const whatsapp = whatsappRaw ? normalizePhone(whatsappRaw) : "";
  if (whatsapp === null) return { error: "WhatsApp inválido. Use DDD + número." };

  const ranges = {
    intervalo_minutos: [0, 120],
    passo_minutos: [5, 120],
    antecedencia_horas: [0, 168],
    janela_dias: [7, 365],
  } as const;
  const nums = {} as Record<keyof typeof ranges, number>;
  for (const [key, [min, max]] of Object.entries(ranges) as [keyof typeof ranges, readonly [number, number]][]) {
    const n = int(fd, key);
    if (!(n >= min && n <= max)) return { error: `Valor fora do permitido em "${key.replace("_", " ")}" (${min} a ${max}).` };
    nums[key] = n;
  }

  const nome = str(fd, "nome_negocio");
  if (nome.length < 2) return { error: "Informe o nome do negócio." };
  const antes = await getSettings();

  await updateSettings({
    nome_negocio: nome,
    slogan: str(fd, "slogan"),
    hero_titulo: str(fd, "hero_titulo") || nome,
    hero_subtitulo: str(fd, "hero_subtitulo"),
    sobre: str(fd, "sobre"),
    whatsapp,
    instagram: str(fd, "instagram").replace(/^@/, ""),
    endereco: str(fd, "endereco"),
    mapa_url: /^https:\/\//.test(str(fd, "mapa_url")) ? str(fd, "mapa_url") : "",
    aviso_agendamento: str(fd, "aviso_agendamento"),
    msg_agendamento: str(fd, "msg_agendamento"),
    msg_lembrete: str(fd, "msg_lembrete"),
    msg_semana: str(fd, "msg_semana").slice(0, 800),
    rotulo_recurso: str(fd, "rotulo_recurso").slice(0, 30) || "Profissional",
    ...nums,
  });
  // Intervalo menor: os atendimentos já marcados também deixam de segurar o tempo a mais.
  if (nums.intervalo_minutos < antes.intervalo_minutos) await shrinkFutureBuffers(nums.intervalo_minutos, todayInTz(antes.timezone));
  refresh();
  return { ok: "Configurações salvas." };
}

/* ---------- galeria ---------- */

const ALT_PADRAO = "Foto de um trabalho do studio";

/** Chamada pelo botão de envio, uma vez por foto. Devolve um texto se não deu certo. */
export async function addPhoto(url: string): Promise<string | void> {
  await requireAdmin();
  if (!isUploadedUrl(url)) return "Foto inválida. Tente enviar de novo.";
  await addGalleryPhoto(url, ALT_PADRAO);
  refresh();
}

export async function removePhoto(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  if (!id.success) return { error: "Pedido inválido." };
  await deleteImage(await deleteGalleryPhoto(id.data));
  refresh();
  return { ok: "Foto apagada." };
}

export async function movePhoto(_: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = z.uuid().safeParse(str(fd, "id"));
  const dir = str(fd, "dir");
  if (!id.success || (dir !== "up" && dir !== "down")) return { error: "Pedido inválido." };
  await moveGalleryPhoto(id.data, dir);
  refresh();
  return null;
}
