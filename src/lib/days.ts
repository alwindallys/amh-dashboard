// Days, shared by every screen (UTC dates as yyyy-mm-dd, so they compare as strings)
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], WDL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const at = (s: string) => new Date(s + "T00:00:00Z");
export const addDay = (s: string, n: number) => { const t = at(s); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
export const daysFrom = (a: string, b: string) => Math.round((+at(b) - +at(a)) / 864e5);
export const weekday = (s: string) => at(s).getUTCDay();
export const dayShort = (s: string) => `${at(s).getUTCDate()} ${MON[at(s).getUTCMonth()]}`;
export const dayFull = (s: string) => `${dayShort(s)} ${at(s).getUTCFullYear()}`;
export const weekdayLong = (s: string) => WDL[weekday(s)];
export const dayLabel = (s: string, yesterday: string) => (s === yesterday ? `Yesterday · ${dayShort(s)}` : `${WD[weekday(s)]} ${dayFull(s)}`);
export const today = () => new Date().toISOString().slice(0, 10);
export const fmtDay = (s: string) => `${s.slice(8)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
// "dd/mm/yyyy" typed by the person to a real day, or null
export function parseDay(t: string) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t); if (!m) return null;
  const s = `${m[3]}-${m[2]}-${m[1]}`;
  return !isNaN(+at(s)) && at(s).toISOString().slice(0, 10) === s ? s : null;
}
/** The day field while someone types: each part is put right as soon as it is complete, to the nearest there is (31/02 becomes 28/02, 99/99 becomes 31/12), and a whole date to the first or last day. out: it was outside those. */
export function typeDay(typed: string, first: string, last: string) {
  const n = typed.replace(/\D/g, "").slice(0, 8), near = (v: string, max: number) => String(Math.min(max, Math.max(1, +v))).padStart(2, "0");
  let d = n.slice(0, 2), m = n.slice(2, 4); const y = n.slice(4);
  if (d.length === 2) d = near(d, 31);
  if (m.length === 2) {
    m = near(m, 12);
    const most = new Date(Date.UTC(y.length === 4 ? +y : 2023, +m, 0)).getUTCDate();
    if (+d > most && !(d === "29" && y.length < 4)) d = String(most); // 29/02 waits for its year
  }
  if (y.length < 4) return { text: [d, m, y].filter(Boolean).join("/"), out: false };
  const s = `${y}-${m}-${d}`, day = s < first ? first : s > last ? last : s;
  return { text: fmtDay(day), out: day !== s };
}
