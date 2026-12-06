"use client";

import { createContext, startTransition, useActionState, useContext, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { Loader2 } from "lucide-react";
import { btn } from "@/components/ui/button";
import type { ActionState } from "@/app/admin/(painel)/actions";

type Action = (state: ActionState, fd: FormData) => Promise<ActionState>;

const Pending = createContext(false);

/**
 * Formulário ligado a uma server action, com aviso de sucesso/erro embaixo.
 * Envia pelo onSubmit (e não por `<form action>`) para o React não limpar os campos quando a ação
 * devolve um ERRO: ela corrige só o que precisa e envia de novo. Depois de um sucesso, o formulário volta
 * aos valores iniciais.
 */
export function ActionForm({
  action,
  children,
  className,
  confirm,
}: {
  action: Action;
  children: React.ReactNode;
  className?: string;
  /** Pergunta antes de enviar (ex.: "Cancelar este agendamento?"). */
  confirm?: string;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return (
    <form
      ref={ref}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (confirm && !window.confirm(confirm)) return;
        const fd = new FormData(e.currentTarget);
        startTransition(() => formAction(fd));
      }}
    >
      <Pending value={pending}>{children}</Pending>
      {state?.error && <p role="alert" className="mt-2 text-sm text-danger">{state.error}</p>}
      {state?.ok && <p role="status" className="mt-2 text-sm text-success">{state.ok}</p>}
    </form>
  );
}

export function SubmitButton({
  children,
  variant = "primary",
  size = "md",
  className = "",
}: {
  children: React.ReactNode;
  variant?: Parameters<typeof btn>[0];
  size?: Parameters<typeof btn>[1];
  className?: string;
}) {
  // Dentro do ActionForm o "enviando" vem do contexto; num <form> comum, do useFormStatus.
  const fromContext = useContext(Pending);
  const fromForm = useFormStatus().pending;
  const pending = fromContext || fromForm;
  return (
    <button type="submit" disabled={pending} className={btn(variant, size, className)}>
      {pending && <Loader2 className="size-4 animate-spin" />}
      {children}
    </button>
  );
}
