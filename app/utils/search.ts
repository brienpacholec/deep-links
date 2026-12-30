// A small real search engine: BM25 with prefix matches, one-letter typos and a few synonyms.
import { docs, type Doc } from '~/data/resume'

export interface Hit { index: number; doc: Doc; score: number }

const STOP = new Set('a an and are at by can did do does for from has have he her him his how in is it me my of on or she show tell that the their they to was what when where which who with you your about'.split(' '))

const SYNONYMS: Record<string, string[]> = {
  outage: ['recovery', 'failover'], dr: ['disaster', 'recovery'], incident: ['recovery', 'resiliency'],
  js: ['vue.js', 'nuxt'], javascript: ['vue.js', 'nuxt'], frontend: ['vue.js', 'nuxt', 'frontends'],
  mobile: ['ios', 'android'], cloud: ['aws', 'cloud'], database: ['mysql', 'sql', 'dynamodb'],
  revenue: ['mrr', 'sales'], money: ['mrr', 'sales'], leadership: ['lead', 'led', 'team'], manager: ['lead', 'led', 'team'],
  school: ['college'], education: ['college', 'bachelor', 'master'], degree: ['bachelor', 'master'], mba: ['master', 'business'],
  hire: ['email', 'contact'], phone: ['contact'], fast: ['latency'], elastic: ['elastic', 'elasticsearch'],
}

const tokens = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9.$+@]+/g, ' ').split(' ').map(t => t.replace(/^\.+|\.+$/g, '')).filter(Boolean)

const index = docs.map((d) => {
  const list = [...tokens(d.title), ...tokens(d.title), ...tokens(d.body)] // titles count twice
  const tf = new Map<string, number>()
  for (const t of list) tf.set(t, (tf.get(t) ?? 0) + 1)
  return { tf, len: list.length }
})
const avgLen = index.reduce((n, d) => n + d.len, 0) / index.length
const vocab = [...new Set(index.flatMap(d => [...d.tf.keys()]))]

function oneTypo(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
}

function expand(t: string): [string, number][] {
  const out = new Map<string, number>()
  for (const s of SYNONYMS[t] ?? []) out.set(s, 0.8)
  for (const v of vocab) if (t.length > 1 && v.startsWith(t)) out.set(v, v === t ? 1 : 0.7)
  if (!out.size && t.length > 4) for (const v of vocab) if (oneTypo(t, v)) out.set(v, 0.5)
  return [...out]
}

export function search(q: string): Hit[] {
  const words = tokens(q).filter(t => !STOP.has(t))
  if (!words.length) return []
  const scores = new Float64Array(docs.length)
  for (const w of words) {
    const best = new Float64Array(docs.length) // one query word scores a document once
    for (const [term, weight] of expand(w)) {
      const df = index.filter(d => d.tf.has(term)).length
      const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5))
      index.forEach((d, i) => {
        const tf = d.tf.get(term)
        if (tf) best[i] = Math.max(best[i]!, weight * idf * (tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * d.len / avgLen)))
      })
    }
    best.forEach((s, i) => { scores[i]! += s })
  }
  return docs.map((doc, i) => ({ index: i, doc, score: scores[i]! })).filter(h => h.score > 0).sort((a, b) => b.score - a.score)
}
