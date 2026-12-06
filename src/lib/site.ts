/**
 * Endereço oficial do site (o domínio do cliente, com www; troque o padrão ou defina SITE_URL). Vira a base dos links absolutos: imagem de
 * compartilhamento (WhatsApp, Instagram), canônico e sitemap. Pode ser trocado com SITE_URL na Vercel.
 */
export const SITE_URL = (process.env.SITE_URL ?? "https://www.exemplo.com.br").replace(/\/+$/, "");
