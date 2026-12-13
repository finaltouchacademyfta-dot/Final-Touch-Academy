/** Examination session choices for a level. Shared by the server-rendered form and the form script. */
export type ExamLevel = { exam: 'series' | 'national' | 'test' | null; series?: string[]; examName?: string };
const MONTH: Record<string, number> = { January: 1, 'May/June': 6, June: 6, October: 10, November: 11 };

export function sessionOptions(level: ExamLevel | undefined, now = new Date()): { value: string; label: string }[] {
  if (!level?.exam) return [];
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  if (level.exam === 'series') {
    const out: { value: string; label: string }[] = [];
    for (let yr = y; yr <= y + 2; yr++) for (const s of level.series ?? []) if (yr > y || (MONTH[s] ?? 6) > m) out.push({ value: `${s} ${yr}`, label: `${s} ${yr}` });
    return out.slice(0, 7);
  }
  if (level.exam === 'national') {
    const start = m > 4 ? y + 1 : y;
    return [0, 1, 2, 3].map((i) => ({ value: `${level.examName} ${start + i}`, label: `${level.examName} ${start + i}` }));
  }
  const out: { value: string; label: string }[] = [];
  for (let i = 0; i < 18; i++) {
    const d = new Date(y, m - 1 + i, 1);
    out.push({ value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, label: d.toLocaleString('en-GB', { month: 'long', year: 'numeric' }) });
  }
  return out;
}

export const sessionLabel = (level: ExamLevel | undefined) =>
  level?.exam === 'test' ? 'Planned test month' : level?.exam === 'national' ? 'Intended examination year' : 'Intended examination session';
