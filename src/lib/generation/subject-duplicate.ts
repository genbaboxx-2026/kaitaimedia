/** タイトルから「対象・作業・目的」を取り、同じ主題かを判定する */

export interface SubjectParts {
  target: string;
  work: string;
  purpose: string;
}

const PURPOSE_CANON: [RegExp, string][] = [
  [/品質を落とさない|品質を保つ|品質を維持/, "品質維持"],
  [/工期を圧縮|工期を短縮|工期が止まらない/, "工期"],
  [/失敗しない|未然に防ぐ|防ぐ/, "防止"],
];

function normalize(text: string): string {
  return text
    .replace(/[「」『』【】（）()［］\[\]]/g, "")
    .replace(/\s+/g, "")
    .trim();
}

function canonPurpose(raw: string): string {
  const t = normalize(raw);
  for (const [re, canon] of PURPOSE_CANON) {
    if (re.test(t)) return canon;
  }
  return t;
}

/** 「AでBするためのC」形式を優先して分解する */
export function extractSubjectParts(title: string): SubjectParts {
  const t = normalize(title);

  const de = /^(.+?)で(.+?)ため(?:の)?(.+)$/.exec(t);
  if (de) {
    return {
      target: de[1],
      purpose: canonPurpose(de[2]),
      work: de[3].replace(/^の/, ""),
    };
  }

  const tame = /^(.+?)ための(.+)$/.exec(t);
  if (tame) {
    return {
      target: tame[1],
      purpose: canonPurpose(tame[1]),
      work: tame[2],
    };
  }

  return { target: t, work: t, purpose: t };
}

export function subjectKey(title: string): string {
  const p = extractSubjectParts(title);
  return `${p.target}|${p.work}|${p.purpose}`;
}

export function isSameSubject(a: string, b: string): boolean {
  if (!a.trim() || !b.trim()) return false;
  return subjectKey(a) === subjectKey(b);
}

export function findDuplicateSubject(
  title: string,
  existingTitles: string[],
): string | null {
  for (const other of existingTitles) {
    if (other === title) return other;
    if (isSameSubject(title, other)) return other;
  }
  return null;
}
