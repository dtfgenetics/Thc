// Adapted from BEXONIA src/core/random.ts, MIT; see LICENSE.
  const hash3 = (x, y, z) => {
    const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
    return h - Math.floor(h);
  };

  const sm = (t) => t * t * (3 - 2 * t);

  export const noise = (x, y, z) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    const u = sm(x - xi);
    const v = sm(y - yi);
    const w = sm(z - zi);
    const l = (a, b, t) => a + (b - a) * t;
    const c = (i, j, k) =>
      hash3(xi + i, yi + j, zi + k);
    return l(
      l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v),
      l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v),
      w
    );
  };

