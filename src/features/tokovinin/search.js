// «Чтение»: find the post a pasted text came from — a piece of the article itself or one of its five
// ideas (which are retellings, so words are compared, not only the exact string).

const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

const stripHtml = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/&[a-z]+;|&#\d+;/gi, ' ')

// Russian endings differ («стеснение» / «стеснением»): a word is compared by its first 5 letters.
const stems = (text) => text.split(' ').filter((w) => w.length > 3).map((w) => w.slice(0, 5))

export function buildIndex(posts, ideas) {
  const docs = posts.map((p, i) => {
    const body = norm(stripHtml(p.html))
    const own = (ideas?.[p.id] || []).map(norm)
    return { i, body, ideas: own, words: new Set(stems(`${body} ${own.join(' ')}`)) }
  })
  const df = new Map()
  docs.forEach((d) => d.words.forEach((w) => df.set(w, (df.get(w) || 0) + 1)))
  return { docs, df }
}

// Returns [{ i, score, exact }] — best first. `i` is the post's position in `posts`.
export function searchPosts(index, query, limit = 5) {
  const q = norm(query)
  if (q.length < 3) return []
  const words = [...new Set(stems(q))]
  const n = index.docs.length
  // A rare word says far more about where the text came from than a common one.
  const weight = (w) => Math.log(1 + n / (index.df.get(w) || n))
  const total = words.reduce((sum, w) => sum + weight(w), 0)
  return index.docs
    .map((d) => {
      const exact = d.body.includes(q) || d.ideas.some((x) => x.includes(q))
      const hit = words.reduce((sum, w) => sum + (d.words.has(w) ? weight(w) : 0), 0)
      return { i: d.i, exact, score: (exact ? 1 : 0) + (total ? hit / total : 0) }
    })
    .filter((r) => r.exact || r.score >= 0.35)
    .sort((a, b) => b.score - a.score || b.i - a.i)
    .slice(0, limit)
}

export const snippet = (html, length = 110) => {
  const text = stripHtml(html).replace(/\s+/g, ' ').trim()
  return text.length > length ? `${text.slice(0, length)}…` : text
}
