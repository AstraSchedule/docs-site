import fs from 'node:fs';
import path from 'node:path';

/** Options for {@link glossaryLinks}. */
export interface GlossaryLinksOptions {
  /** Directory holding one markdown file per term. Default: `<cwd>/docs/glossary`. */
  dir?: string;
  /** Route prefix of the glossary pages. Default: `/glossary`. */
  route?: string;
  /** File names (without extension) to leave unlinked. */
  ignore?: string[];
  /**
   * Suffix appended to generated URLs. Rspress rewrites hand-written internal links to
   * `.html`, and that rewrite runs before user remark plugins, so the default matches it.
   */
  suffix?: string;
}

interface Alias {
  /** Text as it should be matched in prose. */
  text: string;
  /** Glossary page this alias points at. */
  url: string;
  /** Latin aliases need word boundaries; CJK aliases are matched as-is. */
  latin: boolean;
}

interface Match {
  index: number;
  alias: Alias;
}

interface Node {
  type?: string;
  url?: string;
  value?: string;
  children?: Node[];
}

const CJK = /[\u3000-\u303f\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/;

/** Node types that hold no prose: never rewritten, never descended into. */
const SKIP = new Set([
  'link',
  'linkReference',
  'code',
  'inlineCode',
  'html',
  'definition',
  'footnoteDefinition',
]);

/** Containers we walk into, but whose own text children are left alone. */
const DESCEND_ONLY = new Set(['heading', 'mdxJsxFlowElement', 'mdxJsxTextElement']);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function loadAliases(dir: string, route: string, suffix: string, ignore: string[]): Alias[] {
  if (!fs.existsSync(dir)) return [];
  const aliases: Alias[] = [];
  for (const file of fs.readdirSync(dir)) {
    const name = /^(.+)\.mdx?$/.exec(file)?.[1];
    if (!name || name === 'index' || ignore.includes(name)) continue;
    const heading = /^#\s+(.+)$/m.exec(fs.readFileSync(path.join(dir, file), 'utf8'))?.[1];
    if (!heading) continue;
    // 'JWT（JSON Web Token）' -> 'JWT'; 'CSS 变量' -> 'CSS 变量'
    const text = heading.trim().split(/[（(]/)[0].trim();
    if (!text) continue;
    aliases.push({ text, url: `${route}/${name}${suffix}`, latin: !CJK.test(text) });
  }
  // Longest first, so the longer alias wins when two match at the same offset.
  return aliases.sort((a, b) => b.text.length - a.text.length);
}

function toRegExp(alias: Alias): RegExp {
  const body = escapeRegExp(alias.text);
  return alias.latin ? new RegExp(`(?<![\\w-])${body}(?![\\w-])`, 'i') : new RegExp(body);
}

/** URLs are compared without the suffix, so the option never changes the bookkeeping. */
function key(url: string): string {
  return url.replace(/\.[a-z]+$/, '');
}

/** Mark already hand-written glossary links so we never add a second link to the same page. */
function collectLinkedRoutes(node: Node, route: string, used: Set<string>): void {
  if (!node || typeof node !== 'object') return;
  if (typeof node.url === 'string') {
    const url = node.url.replace(/\.html$/, '').replace(/\/$/, '');
    if (url.startsWith(`${route}/`)) used.add(key(url));
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) collectLinkedRoutes(child, route, used);
  }
}

/**
 * Links the first occurrence of every glossary term on a page to its glossary page.
 *
 * Terms come from the `# Heading` of each markdown file in `dir`; everything before the
 * first `（`/`(` is the text that gets matched. Each term is linked at most once per page,
 * never inside code, headings or existing links, and never to the page's own term.
 */
export default function glossaryLinks(options: GlossaryLinksOptions = {}) {
  const dir = options.dir ?? path.join(process.cwd(), 'docs', 'glossary');
  const route = (options.route ?? '/glossary').replace(/\/+$/, '');
  const ignore = options.ignore ?? [];
  const suffix = options.suffix ?? '.html';

  return (tree: Node, file: { path?: string } = {}): void => {
    const aliases = loadAliases(dir, route, suffix, ignore);
    if (aliases.length === 0) return;

    const patterns = new Map(aliases.map((alias) => [alias, toRegExp(alias)]));
    const used = new Set<string>();
    collectLinkedRoutes(tree, route, used);

    const current = typeof file.path === 'string' ? file.path.replace(/\\/g, '/') : '';
    if (current.includes(`${route}/`)) {
      used.add(`${route}/${path.basename(current).replace(/\.mdx?$/, '')}`);
    }

    const matchAt = (text: string): Match | null => {
      let best: Match | null = null;
      for (const alias of aliases) {
        if (used.has(key(alias.url))) continue;
        const found = patterns.get(alias)!.exec(text);
        if (found && (best === null || found.index < best.index)) best = { index: found.index, alias };
      }
      return best;
    };

    const splitText = (value: string): Node[] | null => {
      const parts: Node[] = [];
      let rest = value;
      let matched = false;
      for (;;) {
        const hit = matchAt(rest);
        if (!hit) break;
        matched = true;
        used.add(key(hit.alias.url));
        if (hit.index > 0) parts.push({ type: 'text', value: rest.slice(0, hit.index) });
        parts.push({
          type: 'link',
          url: hit.alias.url,
          children: [{ type: 'text', value: rest.slice(hit.index, hit.index + hit.alias.text.length) }],
        });
        rest = rest.slice(hit.index + hit.alias.text.length);
      }
      if (!matched) return null;
      if (rest) parts.push({ type: 'text', value: rest });
      return parts;
    };

    const walk = (node: Node): void => {
      if (!node || typeof node !== 'object' || SKIP.has(node.type ?? '')) return;
      if (!Array.isArray(node.children)) return;
      const rewritable = !DESCEND_ONLY.has(node.type ?? '');
      let changed = false;
      const next: Node[] = [];
      for (const child of node.children) {
        const parts = rewritable && child?.type === 'text' && typeof child.value === 'string' ? splitText(child.value) : null;
        if (parts) {
          changed = true;
          next.push(...parts);
          continue;
        }
        next.push(child);
        walk(child);
      }
      if (changed) node.children = next;
    };

    walk(tree);
  };
}
