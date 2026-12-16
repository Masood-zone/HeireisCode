export function invoiceTotal(items, currency) {
  const cents = items.reduce((a, i) => a + i.cents, 0);
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `Total due: ${sign}${currency} ${whole}.${String(abs % 100).padStart(2, '0')}`;
}
