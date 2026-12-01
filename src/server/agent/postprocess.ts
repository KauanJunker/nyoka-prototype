const BREAK_RE = /\s*-{3}\s*break\s*-{3}\s*/i;

/** Divide a resposta nos marcadores ---BREAK--- (usados no WhatsApp) em mensagens separadas. */
export function splitBreaks(text: string): string[] {
  return text
    .split(new RegExp(BREAK_RE.source, 'gi'))
    .map((s) => s.trim())
    .filter(Boolean);
}

const MD_LINK_RE = /\[([^\]]*)\]\(([^)\s]*\/imovel\/(\d+)[^)\s]*)\)/g;
const BARE_LINK_RE = /(?:https?:\/\/)?(?:[\w-]+\.)*[\w-]*\/imovel\/(\d+)/g;

/** Remove links de imóveis cujo id não existe no catálogo (alucinação bloqueada). */
export function stripUnknownListingLinks(text: string, validIds: Set<number>): { text: string; removedIds: number[] } {
  const removed = new Set<number>();
  let out = text.replace(MD_LINK_RE, (match, label: string, _url: string, id: string) => {
    if (validIds.has(Number(id))) return match;
    removed.add(Number(id));
    return label;
  });
  out = out.replace(BARE_LINK_RE, (match, id: string) => {
    if (validIds.has(Number(id))) return match;
    removed.add(Number(id));
    return '(link indisponível)';
  });
  return { text: out, removedIds: [...removed] };
}
