import { orderLine } from './src/orders.js';
import { invoiceTotal } from './src/invoices.js';

console.log(orderLine({ id: 7, cents: 1234567, currency: 'USD' }));
console.log(orderLine({ id: 8, cents: -5, currency: 'EUR' }));
console.log(invoiceTotal([{ cents: 99 }, { cents: 100001 }], 'GHS'));
