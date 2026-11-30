const eurFmt = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const eur0Fmt = new Intl.NumberFormat('el-GR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const intFmt = new Intl.NumberFormat('el-GR', { maximumFractionDigits: 0 });
const decFmt = new Intl.NumberFormat('el-GR', { maximumFractionDigits: 2 });

export const eur = (n: number) => (Math.abs(n) < 0.005 ? '–' : eurFmt.format(n));
export const eur0 = (n: number) => eur0Fmt.format(n);
export const int = (n: number) => (n === 0 ? '–' : intFmt.format(n));
export const sqm = (n: number) => (n === 0 ? '–' : `${decFmt.format(n)} τ.μ.`);
export const dateTime = (iso: string) =>
  new Date(iso).toLocaleString('el-GR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
