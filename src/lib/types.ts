/** Nomes iguais às colunas do banco: sem camada de tradução. */

export interface Settings {
  nome_negocio: string;
  slogan: string;
  hero_titulo: string;
  hero_subtitulo: string;
  sobre: string;
  whatsapp: string;
  instagram: string;
  endereco: string;
  mapa_url: string;
  aviso_agendamento: string;
  intervalo_minutos: number;
  passo_minutos: number;
  antecedencia_horas: number;
  janela_dias: number;
  timezone: string;
  rotulo_recurso: string;
  msg_agendamento: string;
  msg_lembrete: string;
  /** Lembrete da semana: [NOME], [AGENDAMENTOS], [LOCAL]. */
  msg_semana: string;
}

/** Uma agenda independente: uma profissional, uma quadra, uma sala. */
export interface Resource {
  id: string;
  nome: string;
  ativo: boolean;
  ordem: number;
}

export interface Service {
  id: string;
  nome: string;
  descricao: string;
  preco_centavos: number;
  duracao_minutos: number;
  /** Foto opcional (url do Blob ou caminho em /public). */
  foto_url: string | null;
  ativo: boolean;
  ordem: number;
  /** Recursos que fazem este serviço. */
  recursos: string[];
}

/** O que o site público pode ver de um serviço. */
export type PublicService = Pick<Service, "id" | "nome" | "descricao" | "preco_centavos" | "duracao_minutos" | "foto_url">;

export interface GalleryPhoto {
  id: string;
  url: string;
  alt: string;
  ordem: number;
}

export interface BusinessHour {
  dia_semana: number;
  atende: boolean;
  abre: string;
  fecha: string;
  pausa_inicio: string | null;
  pausa_fim: string | null;
}

/** Dia especial: horário diferente do padrão numa data (também abre um dia de folga). */
export interface DayException {
  data: string;
  abre: string;
  fecha: string;
  motivo: string;
}

export interface Block {
  id: string;
  /** null = vale para todos os recursos */
  recurso_id: string | null;
  inicio: string;
  fim: string;
  motivo: string;
}

export type AppointmentStatus = "agendado" | "concluido" | "cancelado" | "faltou";

export interface Appointment {
  id: string;
  cliente_id: string;
  starts_at: string;
  ends_at: string;
  status: AppointmentStatus;
  servico_nome: string;
  preco_centavos: number;
  duracao_minutos: number;
  observacao: string;
  origem: "site" | "painel";
  recurso_nome: string;
  cliente_nome: string;
  cliente_whatsapp: string;
  /** Quando o lembrete da semana foi marcado como enviado (null = não). */
  lembrete_enviado_em: string | null;
  /** Regra de cliente fixa que gerou este atendimento (null = avulso). */
  recorrencia_id: string | null;
  /** Como este atendimento é cobrado: pago na hora (avulso) ou no fechamento do pacote. */
  cobranca: Billing;
  /** Pagamento do atendimento avulso ("YYYY-MM-DDTHH:MI"). */
  pago_em: string | null;
  fechamento_id: string | null;
  fechamento_titulo: string | null;
  /** Pagamento do fechamento a que o atendimento pertence. */
  fechamento_pago_em: string | null;
}

export type Billing = "avulso" | "pacote";

/** Regra de cliente fixa. */
export interface Recurrence {
  id: string;
  cliente_id: string;
  servico_nome: string;
  preco_centavos: number;
  duracao_minutos: number;
  frequencia: "semanal" | "quinzenal" | "3_semanas" | "4_semanas" | "mensal";
  dia_semana: number;
  horario: string;
  inicio: string;
  ate: string;
  ativa: boolean;
  /** atendimentos ainda por vir */
  proximos: number;
}

/** Cliente com os números calculados dos atendimentos (nada disso é gravado). */
export interface ClientSummary {
  id: string;
  nome: string;
  whatsapp: string;
  email: string | null;
  /** atendimentos realizados: concluídos, ou agendados cujo horário já passou */
  atendimentos: number;
  /** soma dos realizados */
  total_centavos: number;
  /** início do último realizado ("YYYY-MM-DDTHH:MI") */
  ultimo: string | null;
  /** início do próximo agendado */
  proximo: string | null;
}

export interface ClientDetail extends ClientSummary {
  observacoes: string;
  /** Sugestão de cobrança para os próximos atendimentos dela. */
  cobranca_padrao: Billing;
  /** "YYYY-MM-DD" */
  criado_em: string;
  faltas: number;
  servico_mais_usado: string | null;
}
