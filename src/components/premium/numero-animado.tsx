"use client";

import NumberFlow from "@number-flow/react";
import { useInView } from "framer-motion";
import { useRef } from "react";

/**
 * Número que conta até o valor quando aparece na tela.
 * Inspirado no Skiper 37 (Number Flow) — Skiper UI, https://skiper-ui.com (licença gratuita, com atribuição).
 */
export function NumeroAnimado({ valor, casas = 0 }: { valor: number; casas?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const visivel = useInView(ref, { once: true, margin: "-40px" });
  return (
    <span ref={ref}>
      <NumberFlow
        value={visivel ? valor : 0}
        locales="pt-BR"
        format={{ minimumFractionDigits: casas, maximumFractionDigits: casas }}
        transformTiming={{ duration: 1400, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }}
      />
    </span>
  );
}
