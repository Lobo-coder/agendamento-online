/**
 * Prints do site no celular (380 px) e no desktop (1280 px), página inteira, para revisar o visual
 * e mandar ao cliente:
 *
 *   npm run dev                       (em outro terminal)
 *   npm run prints                    → http://localhost:3000, páginas inicio e agendar
 *   npm run prints -- --url https://www.cliente.com.br --paginas inicio,agendar,privacidade
 *
 * Páginas sem a barra do começo: o Git Bash troca "/agendar" por um caminho do Windows.
 *
 * Usa o Google Chrome já instalado (playwright-core não baixa navegador). Os arquivos vão para
 * prints/ (fora do git), com o nome da página e do tamanho: inicio-celular.png, agendar-desktop.png…
 */
import { mkdirSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "playwright-core";

const TAMANHOS = [
  { nome: "celular", width: 380, height: 800, isMobile: true, deviceScaleFactor: 2 },
  { nome: "desktop", width: 1280, height: 800, isMobile: false, deviceScaleFactor: 1 },
];

const { values } = parseArgs({ options: { url: { type: "string", default: "http://localhost:3000" }, paginas: { type: "string", default: "inicio,agendar" } } });
const base = values.url.replace(/\/+$/, "");
// "inicio" (ou "/") é a página inicial; o resto vira "/nome".
const paginas = values.paginas.split(",").map((p) => p.trim().replace(/^\/+/, "")).map((p) => (p === "" || p === "inicio" ? "/" : `/${p}`));
const saida = path.join(import.meta.dirname, "..", "prints");
mkdirSync(saida, { recursive: true });

try {
  await fetch(base);
} catch {
  console.error(`O site não respondeu em ${base}. Rode "npm run dev" em outro terminal (ou passe --url).`);
  process.exit(1);
}

const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const t of TAMANHOS) {
    const ctx = await browser.newContext({ viewport: { width: t.width, height: t.height }, isMobile: t.isMobile, deviceScaleFactor: t.deviceScaleFactor, hasTouch: t.isMobile });
    const page = await ctx.newPage();
    for (const p of paginas) {
      await page.goto(base + p, { waitUntil: "networkidle" });
      // Some com o selo do modo de desenvolvimento do Next (o "N" no canto): o print pode ir para o cliente.
      await page.addStyleTag({ content: "nextjs-portal { display: none !important; }" });
      // Animações de entrada terminam antes do print; rolar até o fim carrega as imagens "lazy".
      await page.evaluate(async () => {
        for (let y = 0; y < document.body.scrollHeight; y += 600) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 80));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(800);
      const largura = await page.evaluate(() => document.documentElement.scrollWidth);
      const nome = `${p === "/" ? "inicio" : p.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-")}-${t.nome}.png`;
      await page.screenshot({ path: path.join(saida, nome), fullPage: true });
      console.log(`${nome}${largura > t.width ? `  ⚠ rolagem lateral: ${largura}px > ${t.width}px` : ""}`);
    }
    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log(`Prints em ${saida}`);
