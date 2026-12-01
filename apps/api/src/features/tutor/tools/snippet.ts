const CONTEXT_CHARACTERS = 80;

export function snippetAround(text: string, query: string): string {
  const match = Math.max(text.toLowerCase().indexOf(query.toLowerCase()), 0);
  const start = Math.max(match - CONTEXT_CHARACTERS, 0);
  const end = Math.min(match + query.length + CONTEXT_CHARACTERS, text.length);
  const prefix = start > 0 ? '…' : '';
  const suffix = end < text.length ? '…' : '';
  return `${prefix}${text.slice(start, end)}${suffix}`;
}
