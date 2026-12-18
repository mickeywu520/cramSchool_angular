/** 台北時區的今天（YYYY-MM-DD）。不能用 toISOString()，那是 UTC，凌晨 0–8 點會變成前一天。 */
export function todayTaipei(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });
}

/** 後端 UTC 入庫時間（naive 字串視為 UTC）→ Date。 */
function parseUtc(value: string): Date {
  const hasZone = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value);
  return new Date(hasZone ? value : value.replace(' ', 'T') + 'Z');
}

/** UTC 入庫時間 → 台北時間 YYYY-MM-DD HH:mm:ss；無值回 '-'。 */
export function formatTaipeiDateTime(value: string | null | undefined): string {
  if (!value) return '-';
  const d = parseUtc(value);
  if (isNaN(d.getTime())) return value;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const p = (type: string) => parts.find((x) => x.type === type)?.value ?? '';
  return `${p('year')}-${p('month')}-${p('day')} ${p('hour')}:${p('minute')}:${p('second')}`;
}

/** UTC 入庫時間 → 台北日期 YYYY-MM-DD；無值回 ''。 */
export function formatTaipeiDate(value: string | null | undefined): string {
  if (!value) return '';
  const d = parseUtc(value);
  if (isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}
