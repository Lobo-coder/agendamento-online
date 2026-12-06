"use client";

import { motion, useScroll, useTransform, type MotionValue } from "framer-motion";
import Image from "next/image";
import { useRef, type ReactNode } from "react";

export type Cartao = { titulo: string; frase: string; foto: string; conteudo: ReactNode };

/**
 * Cartões que grudam no topo e vão se empilhando (e encolhendo) enquanto a página rola.
 * Adaptado do Skiper 16 (StickyCard_001) — Skiper UI, https://skiper-ui.com (licença gratuita, com atribuição).
 */
export function CartoesEmpilhados({ cartoes }: { cartoes: Cartao[] }) {
  const container = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: container, offset: ["start start", "end end"] });

  return (
    <div ref={container} className="relative pb-16">
      {cartoes.map((c, i) => (
        <CartaoFixo
          key={c.titulo}
          i={i}
          cartao={c}
          progress={scrollYProgress}
          range={[i / cartoes.length, 1]}
          escalaFinal={1 - (cartoes.length - i - 1) * 0.05}
        />
      ))}
    </div>
  );
}

function CartaoFixo({
  i,
  cartao,
  progress,
  range,
  escalaFinal,
}: {
  i: number;
  cartao: Cartao;
  progress: MotionValue<number>;
  range: [number, number];
  escalaFinal: number;
}) {
  const scale = useTransform(progress, range, [1, escalaFinal]);
  return (
    <div className="sticky top-20 flex h-[78svh] items-start justify-center pt-6">
      <motion.article
        style={{ scale, top: `${i * 22}px` }}
        className="relative grid w-full origin-top overflow-hidden rounded-[2rem] border border-line bg-surface shadow-[0_30px_80px_-30px_rgb(42_20_24/0.35)] md:grid-cols-[0.9fr_1.1fr]"
      >
        <div className="relative h-28 sm:h-56 md:h-auto">
          <Image src={cartao.foto} alt={cartao.titulo} fill sizes="(min-width: 768px) 420px, 100vw" className="object-cover" />
          <span className="absolute left-5 top-5 rounded-full bg-white/85 px-3 py-1 text-xs font-bold text-primary backdrop-blur">
            {String(i + 1).padStart(2, "0")}
          </span>
        </div>
        <div className="p-5 sm:p-10">
          <h3 className="font-display text-3xl sm:text-5xl">{cartao.titulo}</h3>
          <p className="mt-2 text-sm text-muted sm:text-base">{cartao.frase}</p>
          <div className="mt-3 sm:mt-6">{cartao.conteudo}</div>
        </div>
      </motion.article>
    </div>
  );
}
