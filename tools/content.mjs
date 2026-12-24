// Reads content/notes/ and content/papers/ and returns { items, edges, errors }.
// Every edge is an explicit [[wikilink]]. Build fails on broken links or orphan items.
import { readFileSync, readdirSync } from 'node:fs';
import { marked } from 'marked';

const slug = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

const esc = (s) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const parseVal = (v) => (v.startsWith('"') ? JSON.parse(v) : v);

export function loadKnowledge(root = new URL('..', import.meta.url)) {
  const items = [];
  const errors = [];
  const edges = new Map();

  for (const dir of ['content/notes', 'content/papers']) {
    const dirUrl = new URL(dir + '/', root);
    const files = readdirSync(dirUrl)
      .filter((x) => x.endsWith('.md'))
      .sort();

    for (const file of files) {
      const raw = readFileSync(new URL(file, dirUrl), 'utf8');
      const m = /^---\n([\s\S]*?)\n---\n+([\s\S]*)$/.exec(raw);
      if (!m) {
        errors.push(`${dir}/${file}: missing YAML frontmatter`);
        continue;
      }
      const header = {};
      for (const line of m[1].split('\n')) {
        const idx = line.indexOf(':');
        if (idx === -1) continue;
        header[line.slice(0, idx).trim()] = parseVal(line.slice(idx + 1).trim());
      }
      const id = file.slice(0, -3);
      const isPaper = header.type === 'Paper';
      for (const req of ['title', 'subject', 'collection', 'type', 'summary']) {
        if (!header[req]) errors.push(`${dir}/${file}: missing required field "${req}"`);
      }

      items.push({
        id,
        name: header.title,
        subject: header.subject,
        collection: header.collection,
        collectionSlug: slug(header.collection || ''),
        kind: header.type,
        sub: isPaper
          ? `Paper · ${(header.published || '').slice(0, 7)}`
          : `${header.type} · ${header.collection}`,
        def: header.summary,
        date: header.published ?? header.updated ?? '',
        body: m[2],
        file: `${dir}/${file}`,
        authors: header.authors || '',
        arxiv: header.arxiv || '',
        links: isPaper && header.arxiv
          ? [{ label: `arXiv ${header.arxiv}`, url: `https://arxiv.org/abs/${header.arxiv}` }]
          : [],
      });
    }
  }

  const byId = new Map(items.map((t) => [t.id, t]));
  const neighbors = new Map(items.map((t) => [t.id, new Set()]));

  for (const t of items) {
    for (const match of t.body.matchAll(/\[\[([^\]|]+)(?:\|[^\]]+)?\]\]/g)) {
      const target = match[1];
      if (!byId.has(target)) {
        errors.push(`${t.file}: broken wikilink [[${target}]]`);
        continue;
      }
      if (target !== t.id) {
        const pair = [t.id, target].sort();
        edges.set(pair.join('|'), { a: pair[0], b: pair[1] });
        neighbors.get(t.id).add(target);
        neighbors.get(target).add(t.id);
      }
    }

    const md = t.body
      .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, id, alias) => {
        const label = alias ?? byId.get(id)?.name ?? id;
        return `<button type="button" class="wikilink" data-kb-id="${esc(id)}">${esc(label)}</button>`;
      })
      .replaceAll('](https://kpu-traces.vercel.app/)', '](#chip)');

    t.html = marked
      .parse(md, { gfm: true })
      .replace(/<a href="http/g, '<a target="_blank" rel="noopener noreferrer" href="http')
      .replace(/<table>/g, '<div class="table-wrap"><table>')
      .replace(/<\/table>/g, '</table></div>');

    t.searchText = (
      t.name +
      ' ' +
      t.def +
      ' ' +
      t.subject +
      ' ' +
      t.collection +
      ' ' +
      t.body.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, a, b) => b ?? byId.get(a)?.name ?? a)
    )
      .replace(/[*`#|]/g, ' ')
      .replace(/\s+/g, ' ')
      .toLowerCase()
      .slice(0, 1800);

    delete t.body;
  }

  for (const t of items) {
    const deg = neighbors.get(t.id).size;
    t.degree = deg;
    t.neighbors = [...neighbors.get(t.id)];
    if (deg === 0) {
      errors.push(`${t.file}: orphan entry with zero links`);
    }
  }

  return { items, edges: [...edges.values()], errors };
}
