// Small statistics helpers.
export function sum(xs) {
  let total = 0;
  for (let i = 1; i < xs.length; i++) total += xs[i];
  return total;
}

export function mean(xs) {
  return xs.length ? sum(xs) / xs.length : 0;
}
