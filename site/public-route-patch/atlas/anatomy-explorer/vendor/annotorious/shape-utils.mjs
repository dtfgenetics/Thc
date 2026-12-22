// Adapted from Annotorious shapeUtils.ts, BSD-3-Clause. See LICENSE.txt and provenance.json.
export const boundsFromPoints = (points) => {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  points.forEach(([x, y]) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  });

  return { minX, minY, maxX, maxY };
}

export const computePolygonArea = (points) => {
  let area = 0;
  let j = points.length - 1;

  for (let i = 0; i < points.length; i++) {
    area += (points[j][0] + points[i][0]) * (points[j][1] - points[i][1]);
    j = i;
  }

  return Math.abs(0.5 * area);
}

export const isPointInPolygon = (points, x, y) => {
  // Based on https://wrf.ecse.rpi.edu/Research/Short_Notes/pnpoly.html/pnpoly.html
  let inside = false;

  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const xi = points[i][0],
      yi = points[i][1];
    const xj = points[j][0],
      yj = points[j][1];

    const intersect = yi > y != yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;

    if (intersect) inside = !inside;
  }

  return inside;
}

export const pointsToPath = (points, close = true) => {
  let d = 'M ';

  points.forEach(([x, y], idx) => {
    if (idx === 0) {
      // First point after the M command
      d += `${x},${y}`;
    } else {
      d += ` L ${x},${y}`;
    }
  });

  if (close)
    d += ' Z';

  return d;
}
