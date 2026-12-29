// Scientific panel fields for every Plant Atlas structure: correct
// terminology, anatomical location, development, and the identification
// mistakes growers most often make. Plain-words teaching copy only — no
// measurements and no citations live here; evidence and sources come from
// the evidence registry (atlas-learning-panel-v1.mjs) and are shown with
// their review status, never upgraded by this file.

const S = (terminology, location, development, mistakes) =>
  Object.freeze({ terminology, location, development, mistakes });

export const STRUCTURE_SCIENCE = Object.freeze({
  'root-system': S(
    'Root system — primary (tap) root plus lateral and fine roots. Seed-grown plants start with a taproot; cuttings form adventitious roots from the stem instead.',
    'Below the root crown, inside the soil or medium; the whole branching network, not one root.',
    'The radicle emerges first at germination and becomes the primary root; laterals branch from it as the plant grows, and fine roots turn over continuously.',
    'Calling every white root a “taproot”, or judging health by colour alone — nutrient staining can tint healthy roots, while smell and sliminess are stronger warning signs.'),
  'root-tip': S(
    'Root apex — root cap, meristem, and the elongation and root-hair zones just behind it.',
    'The pointed end of every growing root, primary and lateral alike.',
    'Cells divide in the meristem, elongate behind it, then differentiate; root hairs form in the maturation zone and are short-lived.',
    'Thinking the tip itself absorbs most water — absorption happens mainly through root hairs behind the tip, and the cap is protective, not absorptive.'),
  'stem-vascular': S(
    'Stem with vascular bundles — xylem and phloem arranged in a ring, with cortex outside and pith in the centre.',
    'The main axis from root crown to shoot apex, and every branch; the conducting tissue runs inside it.',
    'The stem elongates at internodes and thickens by secondary growth, adding woody xylem as the plant matures.',
    'Calling the whole stalk “the trunk” on a young plant, or assuming a hollow centre means disease — older cannabis stems commonly hollow at the pith.'),
  'nodes-branching': S(
    'Node — the level on a stem where a leaf (or leaf pair) attaches; the axil is the angle above the petiole.',
    'At each leaf attachment along stems and branches; axillary buds sit in the axils.',
    'Nodes are laid down by the shoot apex; opposite leaf arrangement early often shifts to alternate as flowering approaches.',
    'Counting a node where a branch merely crosses the stem in a photo, or confusing the node with the bud that sits in its axil.'),
  'apical-meristem': S(
    'Shoot apical meristem (shoot apex) — a dome of dividing cells producing leaf primordia.',
    'The very tip of the main stem and of each branch, sheltered by the youngest leaves.',
    'Active throughout vegetative growth; at flowering the apex transitions to producing inflorescence structures.',
    'Calling the whole top cola the “meristem”, or expecting topping to remove growth hormones rather than the auxin-producing apex itself.'),
  'leaf-module': S(
    'Compound palmate leaf — several leaflets radiating from one petiole; the large vegetative leaf is a fan leaf.',
    'Attached at nodes along stems and branches; the plant’s main photosynthetic surface.',
    'Leaflet number rises as the plant matures, then falls again on leaves within the inflorescence.',
    'Counting each leaflet as a separate leaf, or using leaflet count alone to declare a plant indica or sativa — it varies with age and position.'),
  'petiole': S(
    'Petiole — the leaf stalk between stem and leaflet bases; its upper junction is where leaflets radiate.',
    'Between the node and the start of the leaflets; no blade tissue along its length.',
    'Elongates as the leaf expands, positioning the blade for light; it does not branch.',
    'Confusing petiole with a branch or stem, or reading purple petioles as a certain phosphorus deficiency — genetics, light and cold also colour them.'),
  'leaf-venation': S(
    'Leaf venation — a midrib per leaflet with lateral veins; veins contain xylem and phloem in vascular bundles.',
    'Inside every leaflet, most visible on the underside and against the light.',
    'Vein pattern is set as the leaflet expands; finer veins finish forming after the main framework.',
    'Mistaking the pale midrib for damage or mildew, or expecting veins to show nutrient problems before the tissue between them does.'),
  'flower-anatomy': S(
    'Inflorescence — a branched cluster of many small flowers; a dense terminal cluster is a cola. Female flowers are pistillate.',
    'At branch tips and upper nodes once flowering begins; built on the inflorescence axis.',
    'Forms after the photoperiod or autoflowering trigger; bracts stack and swell as flowering progresses.',
    'Calling the whole cola one “flower” or one “bud” anatomically, or assuming size alone means maturity — trichome and stigma state say more.'),
  'bract': S(
    'Bract — a modified leaf that encloses the ovary of a pistillate flower; the teardrop unit of a female cluster.',
    'Packed along the inflorescence axis; a pair of stigmas emerges from each bract tip.',
    'Initiated with each female flower and swelling through flowering, especially if pollinated.',
    'Calling bracts “calyxes” — the true calyx is a thin, fused layer inside the bract — or mistaking a swollen bract for a seed pod without checking for a seed.'),
  'sugar-leaf': S(
    'Sugar leaf — a small, simple (often single-leaflet) leaf emerging from within the inflorescence.',
    'Among the bracts of a flower cluster, on a short stalk or none.',
    'Produced as the inflorescence grows; leaflet number drops toward the top of the cola.',
    'Confusing sugar leaves with bracts when judging density, or assuming their resin coating means the same potency as the bracts beneath.'),
  'reproductive-biology': S(
    'Dioecious reproduction — male (staminate) and female (pistillate) flowers usually on separate plants; intersex flowers can occur.',
    'Preflowers at nodes first; full inflorescences at tips and nodes in flowering.',
    'Sex expression is set genetically and revealed at maturity; stress can induce intersex flowers on female plants.',
    'Sexing a plant from leaf shape or vigour, or calling every intersex flower a “hermie” plant — a few late staminate flowers differ from a fully intersex plant.'),
  'stigma': S(
    'Stigma (plural stigmas) — the pollen-receptive hair-like strands; together with the style they form the pistil.',
    'Emerging in pairs from the tip of each pistillate bract.',
    'Emerge pale and receptive, then darken, wither and recede as the flower matures or after pollination.',
    'Calling the hairs “pistils” (the pistil is the whole female organ), or harvesting by stigma colour alone — it changes with handling and environment too.'),
  'trichomes-resin': S(
    'Glandular trichomes — resin-producing epidermal glands; capitate-stalked is the main type on female flowers.',
    'Densest on bracts and sugar leaves; also on stems and leaf surfaces in smaller types.',
    'Form during flowering and fill with resin as flowers mature; heads progress clear → cloudy → amber.',
    'Calling trichomes “crystals” or “pollen”, or treating amber percentage as an exact potency meter rather than one maturity clue.'),
  'root-crown': S(
    'Root crown (crown) — the transition zone between stem and root at the base of the plant.',
    'At medium level, where the stem meets the root system.',
    'Established at germination or rooting; it thickens as stem and primary root grow.',
    'Burying the crown deep to “support” a stretched seedling without regard to rot risk, or mistaking crown swelling for stem disease.'),
  'lateral-root': S(
    'Lateral root — a branch root arising from the pericycle inside a parent root, not from its surface.',
    'Branching from the primary root and from other laterals throughout the medium.',
    'Initiated internally and emerging through the parent root’s cortex; each has its own apex.',
    'Assuming laterals sprout from root hairs, or that pruning root tips stops growth — it usually stimulates branching behind the cut.'),
  'fine-roots': S(
    'Fine roots and root hairs — thin, short-lived roots; root hairs are single-cell extensions of epidermal cells.',
    'At the growing edges of the root system, exploring new medium.',
    'Produced continuously and shed as they age; the absorbing frontier moves outward.',
    'Calling root hairs a fungus or mould on healthy white roots, or expecting the thick roots to do most absorbing.'),
  'internode': S(
    'Internode — the stem segment between two successive nodes; its length sets plant spacing.',
    'Along every stem and branch, between leaf attachments.',
    'Elongates under the apex’s influence; stretch at flowering onset lengthens upper internodes fast.',
    'Blaming genetics alone for long internodes when low light, heat or crowding stretched the plant — or the reverse.'),
  'axillary-bud': S(
    'Axillary bud — a dormant or growing shoot meristem in a leaf axil; it can become a branch or flower site.',
    'In the angle just above each petiole at a node.',
    'Formed with each leaf; released from apical dominance when the tip is removed or light improves.',
    'Confusing an axillary bud with a preflower — preflowers form at the node too, but show bract-and-stigma or pollen-sac structure.'),
  'xylem-pathway': S(
    'Xylem — dead, hollow conducting cells (vessels and tracheids) moving water and minerals root-to-leaf.',
    'Inside roots, stems and leaf veins, toward the centre of the vascular ring.',
    'Primary xylem forms with new growth; secondary (woody) xylem accumulates as stems thicken.',
    'Imagining xylem as a pump — flow is pulled mainly by transpiration from leaves, with root pressure a minor helper.'),
  'phloem-pathway': S(
    'Phloem — living sieve elements with companion cells moving sugars from sources (leaves) to sinks (tips, roots, flowers).',
    'Just outside the xylem in the vascular ring, under the bark of the stem.',
    'Forms with each new organ; it can transport in either direction depending on source–sink demand.',
    'Assuming phloem only flows downward, or that girdling damage is harmless because “the wood” is intact — phloem is the vulnerable outer layer.'),
  'leaflet': S(
    'Leaflet — one blade unit of the compound leaf, with its own midrib and serrated margin.',
    'Radiating from the top of the petiole; the central leaflet is usually longest.',
    'Leaflets initiate at the leaf primordium; count increases on successive leaves as the plant matures.',
    'Identifying the plant by a fixed leaflet count, or calling a single-leaflet sugar leaf a different species trait.'),
  'leaf-margin': S(
    'Serrated margin — the toothed edge of a leaflet, teeth angled toward the tip.',
    'Around the perimeter of every leaflet blade.',
    'Tooth pattern is set as the blade expands and is a stable recognition feature.',
    'Mistaking normal serration for pest chewing, or margin burn from feeding for the natural tooth shape — burn follows the edge uniformly.'),
  'leaf-blade': S(
    'Leaf blade (lamina) — the flat photosynthetic part; in cannabis the blade is divided into leaflets.',
    'The green surface of each leaflet, upper side facing light, stomata mostly beneath.',
    'Expands after the petiole elongates; matures from base to tip of the plant’s canopy.',
    'Reading every blade colour change as one nutrient — pattern (between veins, edges, old vs new leaves) matters more than colour alone.'),
  'stomatal-surface': S(
    'Stomata — microscopic pores between paired guard cells controlling gas exchange and transpiration.',
    'Mainly on the underside of leaflets, in the epidermis.',
    'Form as the blade expands; guard cells open and close them daily with light, humidity and CO₂.',
    'Thinking leaves “breathe in” through the top surface, or that misting opens stomata — they respond to light and water status, not wetting.'),
  'preflower-site': S(
    'Preflower — the first single flower at a node signalling sex before full flowering.',
    'At upper nodes, behind the stipule where petiole meets stem.',
    'Appears as the plant reaches sexual maturity in vegetative growth, before the flowering trigger completes.',
    'Mistaking a stipule or axillary bud for a preflower, or sexing from one ambiguous bump — wait for stigma hairs or a stalked sac.'),
  'pistillate-flower': S(
    'Pistillate flower — a female flower: ovary enclosed by a bract, style and paired stigmas emerging.',
    'One unit within the inflorescence; thousands pack into a cola.',
    'Initiated along the inflorescence axis through flowering; swells as the ovary and bract grow.',
    'Calling a single pistillate flower a “bud”, or expecting each to contain a seed — seeds form only after pollination.'),
  'ovary-ovule': S(
    'Ovary and ovule — the ovary wall surrounds a single ovule; fertilised, the ovule becomes the seed.',
    'Hidden inside each pistillate bract, at the base of the style.',
    'Present from flower initiation; after pollination the ovule develops into a seed over several weeks.',
    'Assuming a swollen bract always holds a seed, or that unpollinated plants cannot swell — bracts swell without fertilisation too.'),
  'inflorescence-axis': S(
    'Inflorescence axis (rachis) — the branched central stem bearing bracts and flowers in the cluster.',
    'Running through the centre of a cola, hidden by bracts on a living plant.',
    'Elongates and branches as the cluster builds; flower spacing along it sets cola density.',
    'Weighing axis (“stem”) as flower, or judging density from outside size — a loose axis can hide inside a big-looking cola.'),
  'capitate-stalked-trichome': S(
    'Capitate-stalked trichome — a stalked gland with a spherical secretory head; the main resin gland of female flowers.',
    'On bracts and sugar leaves, raised above the surface on its stalk.',
    'Develops during flowering; the head fills with resin and changes appearance as it matures.',
    'Confusing it with capitate-sessile or bulbous trichomes on leaves, which differ in size, stalk and resin content.'),
  'trichome-gland-head': S(
    'Gland head — the secretory cell cluster and resin storage cavity atop the trichome stalk.',
    'At the top of each capitate-stalked trichome on bracts and sugar leaves.',
    'Fills through flowering; appearance shifts clear → cloudy → amber with maturity and oxidation.',
    'Reading head colour on sugar leaves as the whole plant’s state — check bracts, where heads mature on a different schedule.'),
  'trichome-stalk': S(
    'Trichome stalk — a column of cells lifting the gland head above the epidermis.',
    'Between the bract or leaf surface and the gland head.',
    'Elongates as the trichome matures, separating the head from the surface tissue.',
    'Mistaking broken stalks after rough handling for missing resin, or counting stalk height as a potency sign.'),
});

export function structureScience(id) {
  return STRUCTURE_SCIENCE[id] ?? null;
}
