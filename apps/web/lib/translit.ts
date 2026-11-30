// Uzbek Latin -> Uzbek Cyrillic, so every Uzbek text exists in both scripts from one source.

const APOS = "['‘’ʻʼ`]"; // the different apostrophes people type for o' / g' / tutuq belgisi
const VOWELS = "aeiouAEIOU";

const SINGLE: Record<string, string> = {
  a: "а", b: "б", d: "д", e: "е", f: "ф", g: "г", h: "ҳ", i: "и", j: "ж", k: "к", l: "л",
  m: "м", n: "н", o: "о", p: "п", q: "қ", r: "р", s: "с", t: "т", u: "у", v: "в", x: "х",
  y: "й", z: "з", c: "к", w: "в",
};

const matchCase = (src: string, out: string) =>
  src[0] === src[0].toUpperCase() && src[0] !== src[0].toLowerCase()
    ? src.length > 1 && src === src.toUpperCase()
      ? out.toUpperCase()
      : out[0].toUpperCase() + out.slice(1)
    : out;

const isLetter = (ch: string | undefined) => !!ch && /\p{L}/u.test(ch);

export function toCyrillic(text: string): string {
  // Leave URLs and handles alone.
  if (/^(https?:|@)/.test(text)) return text;

  const rules: [RegExp, (m: string, prev: string | undefined) => string][] = [
    [new RegExp(`^o${APOS}`, "i"), (m) => matchCase(m, "ў")],
    [new RegExp(`^g${APOS}`, "i"), (m) => matchCase(m, "ғ")],
    [/^sh/i, (m) => matchCase(m, "ш")],
    [/^ch/i, (m) => matchCase(m, "ч")],
    [/^yo/i, (m) => matchCase(m, "ё")],
    [/^yu/i, (m) => matchCase(m, "ю")],
    [/^ya/i, (m) => matchCase(m, "я")],
    // "ye": е at word start or after a vowel; ье after a consonant (pechenye -> печенье)
    [/^ye/i, (m, prev) => (isLetter(prev) && !VOWELS.includes(prev!) ? "ь" + matchCase(m, "е").toLowerCase() : matchCase(m, "е"))],
    // e at word start is э (Ertaga -> Эртага)
    [/^e/i, (m, prev) => matchCase(m, isLetter(prev) ? "е" : "э")],
    // tutuq belgisi between letters -> ъ (ta'm -> таъм)
    [new RegExp(`^${APOS}`), (m, prev) => (isLetter(prev) ? "ъ" : m)],
  ];

  let out = "";
  let i = 0;
  while (i < text.length) {
    const rest = text.slice(i);
    const prev = text[i - 1];
    let done = false;
    for (const [re, fn] of rules) {
      const m = rest.match(re);
      if (m) {
        // an apostrophe only counts as ъ when a letter follows too
        if (m[0].length === 1 && /['‘’ʻʼ`]/.test(m[0]) && !isLetter(text[i + 1])) break;
        out += fn(m[0], prev);
        i += m[0].length;
        done = true;
        break;
      }
    }
    if (done) continue;
    const ch = text[i];
    const low = ch.toLowerCase();
    out += SINGLE[low] ? (ch === low ? SINGLE[low] : SINGLE[low].toUpperCase()) : ch;
    i++;
  }
  return out;
}
