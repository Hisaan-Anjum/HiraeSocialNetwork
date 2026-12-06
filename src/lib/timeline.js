// timeline.js — one list from several paged sources (founder 12-05: "blend posts and nights"), loaded as the reader
// scrolls. Each source: { kind, fetch(cursor) → { items, nextCursor }, at(item) → ms }.
//   chronological: newest first across all sources (a person's page)
//   every: [kind, n] — the first source's order kept (a ranked feed), one item of `kind` after every n others (Home)
'use strict';

export const toMs = (v) => {
  if (v == null) return 0;
  const s = String(v);
  const t = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s.replace(' ', 'T') : s.replace(' ', 'T') + 'Z');
  return Number.isFinite(t) ? t : 0;
};

export function timeline(sources, { every = null, page = 20 } = {}) {
  const st = sources.map((s) => ({ ...s, buf: [], cursor: undefined, done: false }));
  let sinceOther = 0;
  const fill = () => Promise.all(st.filter((s) => !s.done && s.buf.length < page / 2).map(async (s) => {
    const r = await s.fetch(s.cursor);
    s.cursor = r.nextCursor; s.done = r.nextCursor == null;
    s.buf.push(...(r.items || []));
  }));
  const pickChrono = () => {
    if (st.some((s) => !s.done && !s.buf.length)) return null;   // that source may hold something newer: fetch first
    const live = st.filter((s) => s.buf.length);
    if (!live.length) return null;
    live.sort((a, b) => b.at(b.buf[0]) - a.at(a.buf[0]));
    return live[0];
  };
  const pickEvery = () => {
    const [kind, n] = every;
    const extra = st.find((s) => s.kind === kind), main = st.find((s) => s.kind !== kind);
    if (sinceOther >= n && extra.buf.length) { sinceOther = 0; return extra; }
    if (main.buf.length) { sinceOther++; return main; }
    if (!main.done) return null;
    return extra.buf.length ? extra : null;   // the ranked list ran out: the rest in order
  };
  return {
    get done() { return st.every((s) => s.done && !s.buf.length); },
    /** The next page: [{ kind, item }]. May be empty while not done (call again). */
    async next() {
      const out = [];
      for (let round = 0; round < 3 && out.length < page && !this.done; round++) {
        await fill();
        for (let s; out.length < page && (s = every ? pickEvery() : pickChrono());) out.push({ kind: s.kind, item: s.buf.shift() });
        if (out.length) break;
      }
      return out;
    },
  };
}
