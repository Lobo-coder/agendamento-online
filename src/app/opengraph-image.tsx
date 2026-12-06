import { ImageResponse } from "next/og";
import { getSettings } from "@/lib/data";

/** Imagem que aparece quando o link é compartilhado (WhatsApp, Instagram…). Base: só texto, nas cores da vitrine. */
export const alt = "Agende online";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** Baixa só as letras usadas de uma fonte do Google Fonts (a imagem é gerada uma vez, no build). */
async function googleFont(family: string, text: string) {
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family}&text=${encodeURIComponent(text)}`)).text();
  const url = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/)?.[1];
  if (!url) throw new Error(`Fonte não encontrada: ${family}`);
  return (await fetch(url)).arrayBuffer();
}

export default async function Image() {
  const s = await getSettings();
  const linha = s.slogan || "Agende seu horário online";
  const fonte = await googleFont("Figtree:wght@600", `${s.nome_negocio}Agende seu horário online${linha}`);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 96px",
          background: "#1b2329",
          color: "#f6f5f2",
          fontFamily: "Sans",
        }}
      >
        <div style={{ fontSize: 76, lineHeight: 1.1 }}>{s.nome_negocio}</div>
        <div style={{ marginTop: 24, fontSize: 44, color: "#c9a36a" }}>Agende seu horário online</div>
        <div style={{ marginTop: 28, fontSize: 28, color: "rgba(246,245,242,0.7)" }}>{linha}</div>
      </div>
    ),
    { ...size, fonts: [{ name: "Sans", data: fonte, style: "normal", weight: 600 }] },
  );
}
