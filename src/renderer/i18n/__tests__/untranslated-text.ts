const ATTRIBUTES = ['title', 'aria-label', 'aria-description', 'placeholder', 'alt'];
const WRAPPED = /⟦[^⟦⟧]*⟧/g;
const HAS_LETTER = /\p{L}/u;

function stripWrapped(text: string): string {
  let current = text;
  for (;;) {
    const next = current.replace(WRAPPED, '');
    if (next === current) return current;
    current = next;
  }
}

function isAllowed(piece: string, allow: (string | RegExp)[]): boolean {
  return allow.some((rule) => (typeof rule === 'string' ? piece === rule : rule.test(piece)));
}

/**
 * Text and attribute values under `root` that are not wrapped by the pseudo-locale, so were not
 * translated. Pass `document.body` so portals are included.
 */
export function untranslatedText(
  root: ParentNode,
  options: { allow?: (string | RegExp)[]; skip?: string[] } = {},
): string[] {
  const { allow = [], skip = [] } = options;
  const skipSelector = skip.join(',');
  const found: string[] = [];

  function collect(raw: string) {
    const piece = stripWrapped(raw).trim();
    if (piece && HAS_LETTER.test(piece) && !isAllowed(piece, allow)) found.push(piece);
  }

  function walk(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      collect(node.textContent ?? '');
      return;
    }
    if (node instanceof Element) {
      if (skipSelector && node.matches(skipSelector)) return;
      for (const name of ATTRIBUTES) {
        const value = node.getAttribute(name);
        if (value !== null) collect(value);
      }
    }
    node.childNodes.forEach(walk);
  }

  root.childNodes.forEach(walk);
  return found;
}
