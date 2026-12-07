/** 台北時區的今天（YYYY-MM-DD）。不能用 toISOString()，那是 UTC，凌晨 0–8 點會變成前一天。 */
export function todayTaipei(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Taipei' });
}
