// Plant Atlas wire-map: clickable SVG region polygons traced over the
// specimen plate, replacing the old numbered pins. Coordinates are percent
// of the full untrimmed specimen image (x right, y down), matching
// PLATE_HOTSPOTS, so the SVG uses viewBox="0 0 100 100" stretched over the
// image. Regions are teaching outlines, not segmentation masks: they follow
// the visible part approximately and say so in the caption.
//
// layer 'surface' regions are clickable in every mode. layer 'internal'
// regions (xylem, phloem, ovary, axis, meristem, bud, venation, stomatal
// surface) sit inside or under surface parts, so they only become visible
// and clickable in transparent / internal modes — that is the honest way to
// show anatomy a surface photo cannot. Microscopic structures (trichome
// head/stalk) and concepts (reproductive biology) get no fake region; they
// are reached through related-part chips and gallery topic pop-ups.
//
// Paint order is hit order: large regions first, small regions last so a
// small part wins clicks where outlines overlap.

const R = (id, label, group, layer, points, dx, dy) =>
  Object.freeze({ id, label, group, layer, points: Object.freeze(points), explode: Object.freeze({ dx, dy }) });

export const WIRE_MAP_MODES = Object.freeze([
  Object.freeze({ id: 'wire', label: 'Wire map', note: 'Outlines over the plant. Click a region — flower, leaf, stem or roots.' }),
  Object.freeze({ id: 'transparent', label: 'Transparent', note: 'The plant fades and every region, including inside parts, is tinted and clickable.' }),
  Object.freeze({ id: 'internal', label: 'Internal', note: 'Inside anatomy only: water and sugar pathways, flower axis, ovary, growing tips.' }),
  Object.freeze({ id: 'exploded', label: 'Exploded', note: 'Schematic: region outlines spread apart so overlapping parts can be picked. The plant itself does not move.' }),
]);

export const PLATE_REGIONS = Object.freeze([
  // Large regions first.
  R('root-system', 'Root system', 'root', 'surface',
    [[46, 71], [54, 71], [66, 76], [72, 82], [64, 84], [70, 90], [58, 88], [60, 95], [52, 90], [50, 99], [47, 90], [40, 95], [42, 88], [30, 90], [37, 84], [28, 82], [35, 76]], 0, 3.5),
  R('leaf-module', 'Fan leaf', 'leaf', 'surface',
    [[33, 43], [24, 40], [14, 40], [5, 45], [13, 47], [7, 52], [16, 50], [13, 56], [21, 51], [24, 57], [28, 50], [34, 52]], -4, 0),
  R('flower-anatomy', 'Top flower (cola)', 'flower', 'surface',
    [[50, 1.5], [55, 4], [57, 9], [56, 14], [58, 18], [52, 17], [50, 20], [47, 17], [42, 18], [44, 13], [43, 8], [46, 4]], 0, -2.5),
  R('pistillate-flower', 'Side flower', 'flower', 'surface',
    [[82, 30], [88, 33], [90, 38], [86, 42], [79, 42], [75, 38], [76, 33]], 4, -2),
  R('stem-vascular', 'Stem', 'stem', 'surface',
    [[47.6, 18], [52.4, 18], [52.2, 45], [52.4, 71], [47.6, 71], [47.8, 45]], 0, 0),
  R('leaf-blade', 'Leaf blade', 'leaf', 'internal',
    [[36, 50], [26, 50], [17, 53], [15, 59], [23, 58], [25, 64], [30, 58], [36, 61], [38, 55]], -4, 2),
  R('lateral-root', 'Side roots', 'root', 'surface',
    [[52, 73], [63, 77], [70, 83], [63, 83], [55, 78], [51, 76]], 3.5, 3),
  R('fine-roots', 'Fine roots', 'root', 'surface',
    [[47, 80], [38, 84], [29, 89], [36, 90], [44, 86], [46, 92], [40, 96], [47, 94], [49, 86]], -3.5, 3),
  R('leaflet', 'Leaflets', 'leaf', 'surface',
    [[59, 45], [68, 43], [79, 44], [85, 48], [76, 50], [80, 55], [70, 53], [66, 58], [62, 52], [57, 50]], 4, 0),
  R('bract', 'Bracts', 'flower', 'surface',
    [[42, 24], [48, 25], [49, 30], [45, 34], [39, 32], [37, 27]], -3, -2),
  R('stigma', 'Stigmas', 'flower', 'surface',
    [[24, 12], [30, 14], [31, 20], [27, 24], [20, 23], [17, 18], [19, 13]], -4, -2.5),
  R('trichomes-resin', 'Resin glands', 'flower', 'surface',
    [[71, 10], [77, 12], [78, 18], [73, 21], [66, 19], [64, 14]], 4, -2.5),
  R('sugar-leaf', 'Sugar leaf', 'flower', 'surface',
    [[55, 11], [63, 10], [69, 13], [62, 15], [66, 18], [57, 17], [54, 14]], 3, -3),
  R('petiole', 'Leaf stalk', 'leaf', 'surface',
    [[27, 49], [38, 52], [40, 55], [29, 53], [26, 51.5]], -3, 1),
  R('leaf-margin', 'Leaf edge', 'leaf', 'surface',
    [[83, 42], [92, 43], [97, 47], [90, 48], [94, 52], [85, 50], [82, 46]], 4.5, 0),
  R('internode', 'Internode', 'stem', 'surface',
    [[47.7, 43], [52.3, 43], [52.3, 51], [47.7, 51]], -3, 0),
  R('nodes-branching', 'Node', 'stem', 'surface',
    [[45, 52.5], [55, 52.5], [55, 57.5], [45, 57.5]], 0, 0),
  R('preflower-site', 'Preflower site', 'flower', 'surface',
    [[50, 36], [57, 36.5], [58, 41], [51, 42], [49.5, 39]], 3.5, -1),
  R('root-crown', 'Root crown', 'root', 'surface',
    [[45, 68.5], [55, 68.5], [55.5, 73.5], [44.5, 73.5]], 0, 2),
  R('root-tip', 'Root tips', 'root', 'surface',
    [[46, 92], [54, 92], [52.5, 97], [50, 99.5], [47.5, 97]], 0, 3.5),
  // Internal regions: visible/clickable only in transparent + internal modes.
  R('leaf-venation', 'Leaf venation', 'leaf', 'internal',
    [[60, 49], [72, 47.5], [83, 48.5], [72, 50.5], [60, 51]], 4, 1.5),
  R('stomatal-surface', 'Stomatal surface', 'leaf', 'internal',
    [[63, 53], [74, 52], [77, 57], [66, 59], [62, 56]], 4, 2.5),
  R('inflorescence-axis', 'Inflorescence axis', 'flower', 'internal',
    [[48.6, 4], [51.4, 4], [51.2, 12], [51.4, 18], [48.6, 18], [48.8, 12]], 0, -2.5),
  R('xylem-pathway', 'Xylem pathway', 'stem', 'internal',
    [[48.5, 20], [49.7, 20], [49.7, 68], [48.5, 68]], -2.5, 0),
  R('phloem-pathway', 'Phloem pathway', 'stem', 'internal',
    [[50.3, 20], [51.5, 20], [51.5, 68], [50.3, 68]], 2.5, 0),
  R('axillary-bud', 'Axillary bud', 'stem', 'internal',
    [[50, 53], [55, 53.5], [55, 56.5], [50, 56.5]], 3, 0),
  R('ovary-ovule', 'Ovary & ovule', 'flower', 'internal',
    [[46.5, 12], [49.5, 12], [50, 15], [48, 16.5], [46, 15]], -3, -2.5),
  R('apical-meristem', 'Shoot apex', 'flower', 'internal',
    [[47, 1], [53, 1], [53.5, 4.5], [46.5, 4.5]], 0, -3),
]);

export const regionFor = (id) => PLATE_REGIONS.find((r) => r.id === id) ?? null;
export const polygonPoints = (region) => region.points.map(([x, y]) => `${x},${y}`).join(' ');
export function regionCentroid(region) {
  const n = region.points.length;
  return {
    x: region.points.reduce((s, [x]) => s + x, 0) / n,
    y: region.points.reduce((s, [, y]) => s + y, 0) / n,
  };
}
export function regionBounds(region) {
  const xs = region.points.map(([x]) => x);
  const ys = region.points.map(([, y]) => y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}
// Which regions can be clicked in a mode. Internal anatomy is never a
// surface click target; exploded keeps surface picking (offsets separate
// overlaps) and adds internal outlines offset from the stem/flower.
export function regionsForMode(mode) {
  if (mode === 'transparent' || mode === 'internal' || mode === 'exploded') return PLATE_REGIONS;
  return PLATE_REGIONS.filter((r) => r.layer === 'surface');
}
export const isMode = (mode) => WIRE_MAP_MODES.some((m) => m.id === mode);
