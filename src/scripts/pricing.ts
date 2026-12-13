/**
 * Shows fees in the visitor's currency.
 *
 * Choice order: ?currency=XXX in the address, the visitor's saved choice, the
 * country suggested by their time zone, the region in their browser language,
 * then the academy's fallback currency. Exact amounts set for a currency are
 * shown as they are; anything else is converted from the base currency with the
 * academy's rates, rounded to a sensible step and marked approximate.
 * Nothing about the visitor is stored except the currency they pick (on their
 * own device), and nothing is sent anywhere.
 */
type Config = {
  base: string; fallback: string; currencies: string[]; rates: Record<string, number>; rounding: Record<string, number>;
  plans: { id: string; prices: Record<string, number> }[]; countryCurrency: Record<string, string>; zoneCountry: Record<string, string>;
};
const KEY = 'fta-currency';

function format(amount: number, cur: string, step: number) {
  return new Intl.NumberFormat(undefined, {
    style: 'currency', currency: cur, currencyDisplay: cur === 'BDT' ? 'narrowSymbol' : 'symbol',
    maximumFractionDigits: step < 1 ? 2 : 0, minimumFractionDigits: 0,
  }).format(amount);
}

function guess(cfg: Config): string {
  const offered = (c?: string | null) => (c && cfg.currencies.includes(c) ? c : null);
  const fromUrl = offered(new URLSearchParams(location.search).get('currency')?.toUpperCase() ?? (window as unknown as { __FTA_QUERY?: string }).__FTA_QUERY?.match(/currency=([A-Za-z]{3})/)?.[1]?.toUpperCase());
  if (fromUrl) return fromUrl;
  try { const saved = offered(localStorage.getItem(KEY)); if (saved) return saved; } catch { /* storage blocked */ }
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const byZone = offered(cfg.countryCurrency[cfg.zoneCountry[zone]]);
    if (byZone) return byZone;
  } catch { /* old browser */ }
  for (const lang of navigator.languages ?? [navigator.language]) {
    const region = lang?.split('-')[1]?.toUpperCase();
    const byLang = offered(region ? cfg.countryCurrency[region] : null);
    if (byLang) return byLang;
  }
  return offered(cfg.fallback) ?? cfg.base;
}

function init(root: HTMLElement) {
  if (root.dataset.ready) return;
  root.dataset.ready = 'true';
  const cfg = JSON.parse(root.querySelector('[data-pricing-config]')?.textContent ?? '{}') as Config;
  const select = root.querySelector<HTMLSelectElement>('[data-currency]');
  const status = root.querySelector<HTMLElement>('[data-pc-status]');
  const note = status?.textContent ?? '';
  const names = new Intl.DisplayNames(undefined, { type: 'currency' });

  const render = (cur: string, announce = false) => {
    const step = cfg.rounding[cur] ?? 1;
    let converted = false;
    cfg.plans.forEach((plan) => {
      const card = root.querySelector<HTMLElement>(`[data-plan="${plan.id}"]`);
      if (!card) return;
      let amount = plan.prices[cur];
      const exact = typeof amount === 'number';
      if (!exact) {
        const raw = plan.prices[cfg.base] * (cfg.rates[cur] ?? 0);
        amount = Math.max(step, Math.round(raw / step) * step);
        converted = true;
      }
      card.querySelector<HTMLElement>('[data-amount]')!.textContent = format(amount, cur, step);
      const approx = card.querySelector<HTMLElement>('[data-approx]');
      if (approx) {
        approx.hidden = exact || cur === cfg.base;
        const base = approx.querySelector<HTMLElement>('[data-base]');
        if (base) base.textContent = format(plan.prices[cfg.base], cfg.base, cfg.rounding[cfg.base] ?? 1);
      }
    });
    if (select) select.value = cur;
    root.dataset.currency = cur;
    if (status && announce) status.textContent = `Showing fees in ${names.of(cur) ?? cur}${converted ? ' (approximate conversion)' : ''}. ${note}`;
  };

  render(guess(cfg));
  select?.addEventListener('change', () => {
    try { localStorage.setItem(KEY, select.value); } catch { /* storage blocked */ }
    render(select.value, true);
  });
}

document.querySelectorAll<HTMLElement>('[data-pricing]').forEach(init);
