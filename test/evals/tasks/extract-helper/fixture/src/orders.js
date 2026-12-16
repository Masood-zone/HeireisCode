export function orderLine(order) {
  const sign = order.cents < 0 ? '-' : '';
  const abs = Math.abs(order.cents);
  const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const amount = `${sign}${order.currency} ${whole}.${String(abs % 100).padStart(2, '0')}`;
  return `Order #${order.id}: ${amount}`;
}
