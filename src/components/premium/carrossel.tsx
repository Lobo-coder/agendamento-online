"use client";

import Image from "next/image";
import { Autoplay, EffectCoverflow, Pagination } from "swiper/modules";
import { Swiper, SwiperSlide } from "swiper/react";
import "swiper/css";
import "swiper/css/effect-coverflow";
import "swiper/css/pagination";

/**
 * Carrossel em 3D (coverflow) das fotos do salão: desliza com o dedo no celular.
 * Adaptado do Skiper 49 (Carousel_003) — Skiper UI, https://skiper-ui.com (licença gratuita, com atribuição).
 */
export function Carrossel({ fotos }: { fotos: { src: string; alt: string }[] }) {
  return (
    <Swiper
      effect="coverflow"
      grabCursor
      centeredSlides
      loop={fotos.length >= 5}
      slidesPerView="auto"
      autoplay={{ delay: 2600, disableOnInteraction: true }}
      coverflowEffect={{ rotate: 32, stretch: 0, depth: 120, modifier: 1, slideShadows: true }}
      pagination={{ clickable: true }}
      modules={[EffectCoverflow, Autoplay, Pagination]}
      className="carrossel !pb-12"
    >
      {fotos.map((f) => (
        <SwiperSlide key={f.src} className="!w-64 overflow-hidden rounded-[1.75rem] sm:!w-72">
          <Image src={f.src} alt={f.alt} width={560} height={700} sizes="288px" className="aspect-[4/5] w-full object-cover" />
        </SwiperSlide>
      ))}
    </Swiper>
  );
}
