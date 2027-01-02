// Scientific panel fields for every Plant Atlas structure: correct
// terminology, anatomical location, development, the identification
// mistakes growers most often make, what to check on a real plant
// (observe), and how the part links to its neighbours (connects).
// Plain-words teaching copy only — no
// measurements and no citations live here; evidence and sources come from
// the evidence registry (atlas-learning-panel-v1.mjs) and are shown with
// their review status, never upgraded by this file.

const S = (terminology, location, development, mistakes, observe, connects) =>
  Object.freeze({ terminology, location, development, mistakes, observe, connects });

export const STRUCTURE_SCIENCE = Object.freeze({
  'root-system': S(
    'Root system — primary (tap) root plus lateral and fine roots. Seed-grown plants start with a taproot; cuttings form adventitious roots from the stem instead.',
    'Below the root crown, inside the soil or medium; the whole branching network, not one root.',
    'The radicle emerges first at germination and becomes the primary root; laterals branch from it as the plant grows, and fine roots turn over continuously.',
    'Calling every white root a “taproot”, or judging health by colour alone — nutrient staining can tint healthy roots, while smell and sliminess are stronger warning signs.',
    'Look where the stem meets the medium, then follow the thickest roots outward to the thinner branching ones. Healthy growing roots are usually firm and pale, with fresh tips pushing into new medium. Check for sliminess, a sour smell, or roots circling tightly with nowhere left to go.',
    'The root system anchors the plant and takes up water and dissolved minerals, which travel up through the stem to the leaves. In return, sugars made in the leaves move down to feed root growth, so roots and shoots constantly supply each other.'),
  'root-tip': S(
    'Root apex — root cap, meristem, and the elongation and root-hair zones just behind it.',
    'The pointed end of every growing root, primary and lateral alike.',
    'Cells divide in the meristem, elongate behind it, then differentiate; root hairs form in the maturation zone and are short-lived.',
    'Thinking the tip itself absorbs most water — absorption happens mainly through root hairs behind the tip, and the cap is protective, not absorptive.',
    'Find the pointed end of a young, pale root and look just behind the tip, where the surface turns fuzzy with tiny hairs. A growing tip feels firm and looks smooth and bright. Brown, soft, or shrivelled tips suggest that root has stopped extending or been damaged.',
    'The tip is where each root lengthens, pushing the absorbing hairs behind it into fresh medium. New lateral roots branch further back, and the water those hairs collect enters the conducting tissue that runs through the root toward the stem.'),
  'stem-vascular': S(
    'Stem with vascular bundles — xylem and phloem arranged in a ring, with cortex outside and pith in the centre.',
    'The main axis from root crown to shoot apex, and every branch; the conducting tissue runs inside it.',
    'The stem elongates at internodes and thickens by secondary growth, adding woody xylem as the plant matures.',
    'Calling the whole stalk “the trunk” on a young plant, or assuming a hollow centre means disease — older cannabis stems commonly hollow at the pith.',
    'Run your eye from the root crown up to the growing tip, noting where leaves attach and how the stem thickens toward the base. A healthy stem is firm and upright, with no soft, dark, or pinched sections. Gently squeeze: it should resist, not collapse or feel hollow and brittle.',
    'Inside the stem, xylem carries water from roots to leaves while phloem carries sugars from leaves to growing points, roots, and flowers. Nodes along the stem connect each leaf and branch into those same pathways, making the stem the plant’s main road.'),
  'nodes-branching': S(
    'Node — the level on a stem where a leaf (or leaf pair) attaches; the axil is the angle above the petiole.',
    'At each leaf attachment along stems and branches; axillary buds sit in the axils.',
    'Nodes are laid down by the shoot apex; opposite leaf arrangement early often shifts to alternate as flowering approaches.',
    'Counting a node where a branch merely crosses the stem in a photo, or confusing the node with the bud that sits in its axil.',
    'Find where a leaf stalk joins the stem: that level is a node, and the angle just above the stalk is the axil. Look in the axil for a small bud or young branch. Compare lower nodes, where leaves often sit opposite, with upper nodes as flowering approaches.',
    'Each node is a junction where a leaf, its axillary bud, and the stem’s conducting tissue meet. Branches and flower sites grow out of these junctions, so the pattern of nodes sets the shape of the whole canopy and where future growth can start.'),
  'apical-meristem': S(
    'Shoot apical meristem (shoot apex) — a dome of dividing cells producing leaf primordia.',
    'The very tip of the main stem and of each branch, sheltered by the youngest leaves.',
    'Active throughout vegetative growth; at flowering the apex transitions to producing inflorescence structures.',
    'Calling the whole top cola the “meristem”, or expecting topping to remove growth hormones rather than the auxin-producing apex itself.',
    'Look at the very top of the main stem, inside the cluster of youngest, smallest leaves. The true growing point is tiny and sheltered there, not the whole top cluster. Compare it with branch tips, which have the same structure on a smaller scale and take over if the main tip is removed.',
    'The apex produces new leaves and stem tissue and sends signals downward that hold back side buds, a balance called apical dominance. When flowering begins, this same tip switches to building flower structures, linking vegetative growth directly to the inflorescence.'),
  'leaf-module': S(
    'Compound palmate leaf — several leaflets radiating from one petiole; the large vegetative leaf is a fan leaf.',
    'Attached at nodes along stems and branches; the plant’s main photosynthetic surface.',
    'Leaflet number rises as the plant matures, then falls again on leaves within the inflorescence.',
    'Counting each leaflet as a separate leaf, or using leaflet count alone to declare a plant indica or sativa — it varies with age and position.',
    'Trace one leaf stalk from the stem to where the leaflets spread out like fingers from a hand: that whole unit is one leaf. Count leaflets on leaves at different heights, and check both surfaces for even colour, spots, or damage before judging the plant’s health from a single leaf.',
    'The fan leaf is the plant’s main solar panel, catching light and making sugars that feed roots, stems, and flowers. Its stalk connects it to the stem’s plumbing, and the bud in its axil can grow into a branch carrying leaves of its own.'),
  'petiole': S(
    'Petiole — the leaf stalk between stem and leaflet bases; its upper junction is where leaflets radiate.',
    'Between the node and the start of the leaflets; no blade tissue along its length.',
    'Elongates as the leaf expands, positioning the blade for light; it does not branch.',
    'Confusing petiole with a branch or stem, or reading purple petioles as a certain phosphorus deficiency — genetics, light and cold also colour them.',
    'Follow the bare stalk between the stem and the point where leaflets begin; there should be no blade tissue along it. Check whether it holds the leaf out flat to the light or droops, and note its colour without treating colour alone as a diagnosis of feeding problems.',
    'The petiole positions the blade for light and carries water in and sugars out through the same conducting strands that continue into each leaflet vein. It also lets the leaf angle shift as conditions change, linking the blade’s work to the rest of the plant.'),
  'leaf-venation': S(
    'Leaf venation — a midrib per leaflet with lateral veins; veins contain xylem and phloem in vascular bundles.',
    'Inside every leaflet, most visible on the underside and against the light.',
    'Vein pattern is set as the leaflet expands; finer veins finish forming after the main framework.',
    'Mistaking the pale midrib for damage or mildew, or expecting veins to show nutrient problems before the tissue between them does.',
    'Hold a leaflet up to the light or turn it over, where the midrib and side veins stand out clearly. Follow a side vein from the midrib toward the edge and notice how finer veins branch between them. Compare a young leaflet with a mature one to see the network fill in.',
    'Veins are the leaf’s plumbing and scaffolding in one: xylem brings water from the petiole into the blade, phloem carries sugars away, and the vein framework holds the thin blade flat so it can catch light across its whole surface.'),
  'flower-anatomy': S(
    'Inflorescence — a branched cluster of many small flowers; a dense terminal cluster is a cola. Female flowers are pistillate.',
    'At branch tips and upper nodes once flowering begins; built on the inflorescence axis.',
    'Forms after the photoperiod or autoflowering trigger; bracts stack and swell as flowering progresses.',
    'Calling the whole cola one “flower” or one “bud” anatomically, or assuming size alone means maturity — trichome and stigma state say more.',
    'Look at a branch tip in flowering and pick out the many small units packed together rather than one single flower. Notice bracts, emerging stigmas, sugar leaves, and the resin glands coating them. Compare a young cluster, still building, with an older one where bracts have swollen and stigmas darkened.',
    'The inflorescence sits at the end of a stem or branch, drawing water and sugars through the axis from the leaves below. Its bracts shelter the ovaries, its stigmas catch pollen, and its resin glands coat the surfaces most exposed to the air.'),
  'bract': S(
    'Bract — a modified leaf that encloses the ovary of a pistillate flower; the teardrop unit of a female cluster.',
    'Packed along the inflorescence axis; a pair of stigmas emerges from each bract tip.',
    'Initiated with each female flower and swelling through flowering, especially if pollinated.',
    'Calling bracts “calyxes” — the true calyx is a thin, fused layer inside the bract — or mistaking a swollen bract for a seed pod without checking for a seed.',
    'Find one teardrop-shaped unit in a female cluster and look for the pair of hair-like stigmas emerging from its tip. Gently part the cluster to see how bracts overlap along the axis. A swollen bract may or may not hold a seed, so shape alone does not settle that question.',
    'Each bract wraps and protects a single ovary, with the style and stigmas reaching out through its tip to catch pollen. Bracts stack along the inflorescence axis, carry many of the resin glands, and make up most of what growers handle as flower.'),
  'sugar-leaf': S(
    'Sugar leaf — a small, simple (often single-leaflet) leaf emerging from within the inflorescence.',
    'Among the bracts of a flower cluster, on a short stalk or none.',
    'Produced as the inflorescence grows; leaflet number drops toward the top of the cola.',
    'Confusing sugar leaves with bracts when judging density, or assuming their resin coating means the same potency as the bracts beneath.',
    'Look inside a flower cluster for small leaves poking out between the bracts, often with a single leaflet and a coating of resin glands. Compare them with the large fan leaves lower down: same basic leaf plan, far smaller, and growing from within the cluster rather than from a stem node.',
    'Sugar leaves photosynthesise right beside the flowers they sit among, supplying sugars over a very short distance. They also carry resin glands like the bracts around them, which is why they are usually kept separate from plain fan leaves after harvest.'),
  'reproductive-biology': S(
    'Dioecious reproduction — male (staminate) and female (pistillate) flowers usually on separate plants; intersex flowers can occur.',
    'Preflowers at nodes first; full inflorescences at tips and nodes in flowering.',
    'Sex expression is set genetically and revealed at maturity; stress can induce intersex flowers on female plants.',
    'Sexing a plant from leaf shape or vigour, or calling every intersex flower a “hermie” plant — a few late staminate flowers differ from a fully intersex plant.',
    'Check the upper nodes for the first signs of sex: female preflowers show a small bract with hair-like stigmas, while male preflowers form smooth sacs on short stalks. Look at several nodes rather than one, and keep checking through flowering, since intersex flowers can appear later on female plants.',
    'Sex expression decides whether a plant builds pollen sacs, pistillate flowers, or some of each, which shapes everything downstream: pollination, seed formation, and how the inflorescence develops. The flowers themselves grow from the same nodes and tips that carried leaves during vegetative growth.'),
  'stigma': S(
    'Stigma (plural stigmas) — the pollen-receptive hair-like strands; together with the style they form the pistil.',
    'Emerging in pairs from the tip of each pistillate bract.',
    'Emerge pale and receptive, then darken, wither and recede as the flower matures or after pollination.',
    'Calling the hairs “pistils” (the pistil is the whole female organ), or harvesting by stigma colour alone — it changes with handling and environment too.',
    'Look for pairs of slender, hair-like strands poking from the tips of bracts in a female cluster. Fresh stigmas are usually pale and upright; older or pollinated ones darken, wither, and pull back. Compare clusters at different heights, since they rarely all change at exactly the same pace.',
    'The stigmas are the receiving surface for pollen, joined through the style to the ovary hidden inside the bract. When pollen lands and germinates there, a tube grows down to the ovule, connecting the outside air to seed formation inside the flower.'),
  'trichomes-resin': S(
    'Glandular trichomes — resin-producing epidermal glands; capitate-stalked is the main type on female flowers.',
    'Densest on bracts and sugar leaves; also on stems and leaf surfaces in smaller types.',
    'Form during flowering and fill with resin as flowers mature; heads progress clear → cloudy → amber.',
    'Calling trichomes “crystals” or “pollen”, or treating amber percentage as an exact potency meter rather than one maturity clue.',
    'Look closely at bracts and sugar leaves in good light: the frosty coating is made of tiny stalked glands, best seen with a hand lens. Check whether heads look clear, cloudy, or amber, and compare bracts with sugar leaves, which do not always change at the same time.',
    'Trichomes sit on the surface of bracts and sugar leaves, where their resin forms a protective coating over the flowers beneath. They draw their raw materials from the tissue below, so their development tracks the maturity of the whole inflorescence around them.'),
  'root-crown': S(
    'Root crown (crown) — the transition zone between stem and root at the base of the plant.',
    'At medium level, where the stem meets the root system.',
    'Established at germination or rooting; it thickens as stem and primary root grow.',
    'Burying the crown deep to “support” a stretched seedling without regard to rot risk, or mistaking crown swelling for stem disease.',
    'Find the point at medium level where stem tissue gives way to root tissue; it is often slightly thickened. Check that it sits firm and dry rather than buried deep, soft, or darkened. On a young plant, compare its thickness with the stem above and the primary root below.',
    'The crown is the handover point between shoot and root: water and minerals pass up through it to the stem, sugars pass down to the roots, and the plant’s weight is anchored through it. Damage here affects everything above and below at once.'),
  'lateral-root': S(
    'Lateral root — a branch root arising from the pericycle inside a parent root, not from its surface.',
    'Branching from the primary root and from other laterals throughout the medium.',
    'Initiated internally and emerging through the parent root’s cortex; each has its own apex.',
    'Assuming laterals sprout from root hairs, or that pruning root tips stops growth — it usually stimulates branching behind the cut.',
    'Follow a thick root and look for thinner roots branching off its sides, each ending in its own pale tip. Notice how branching repeats, with smaller roots off smaller roots. In a pot, check drainage holes and the medium surface for roots that have run out of room.',
    'Lateral roots multiply the surface that explores the medium, feeding water and minerals back into the parent root and on to the stem. Each carries its own growing tip and hairs, so the whole network keeps extending into fresh medium as the plant grows.'),
  'fine-roots': S(
    'Fine roots and root hairs — thin, short-lived roots; root hairs are single-cell extensions of epidermal cells.',
    'At the growing edges of the root system, exploring new medium.',
    'Produced continuously and shed as they age; the absorbing frontier moves outward.',
    'Calling root hairs a fungus or mould on healthy white roots, or expecting the thick roots to do most absorbing.',
    'Look at the growing edge of the root system for thin, pale roots with a slightly fuzzy surface; that fuzz is root hairs, not mould. They are delicate and tear easily, so handle them gently. Thick older roots nearby will look smoother and do far less absorbing by comparison.',
    'Fine roots and their hairs are where most water and mineral uptake happens, passing what they collect into the thicker roots and up the xylem to the leaves. They are continually replaced, so the absorbing frontier keeps moving as older ones age and shed.'),
  'internode': S(
    'Internode — the stem segment between two successive nodes; its length sets plant spacing.',
    'Along every stem and branch, between leaf attachments.',
    'Elongates under the apex’s influence; stretch at flowering onset lengthens upper internodes fast.',
    'Blaming genetics alone for long internodes when low light, heat or crowding stretched the plant — or the reverse.',
    'Measure with your eye the bare stem between two leaf attachments, then compare lower and upper sections of the same plant. Long, stretched gaps with leaves far apart suggest the plant reached for light, while short gaps give a bushier shape. Check branches too, not only the main stem.',
    'Internodes set the spacing of leaves, buds, and future flower sites along the stem, so their length shapes how light reaches the canopy. The conducting tissue runs straight through them, linking each node to the roots below and the apex above.'),
  'axillary-bud': S(
    'Axillary bud — a dormant or growing shoot meristem in a leaf axil; it can become a branch or flower site.',
    'In the angle just above each petiole at a node.',
    'Formed with each leaf; released from apical dominance when the tip is removed or light improves.',
    'Confusing an axillary bud with a preflower — preflowers form at the node too, but show bract-and-stigma or pollen-sac structure.',
    'Look in the angle just above a leaf stalk where it meets the stem; a small pointed bud sits there. On an untouched plant many stay small, while buds below a removed tip or in better light swell and push out. Do not confuse the bud with a preflower forming nearby.',
    'Each axillary bud is a spare growing point held in check by signals from the main apex. Released, it becomes a branch with its own leaves, nodes, and eventually flowers, which is how one stem turns into a branched canopy over time.'),
  'xylem-pathway': S(
    'Xylem — dead, hollow conducting cells (vessels and tracheids) moving water and minerals root-to-leaf.',
    'Inside roots, stems and leaf veins, toward the centre of the vascular ring.',
    'Primary xylem forms with new growth; secondary (woody) xylem accumulates as stems thicken.',
    'Imagining xylem as a pump — flow is pulled mainly by transpiration from leaves, with root pressure a minor helper.',
    'You cannot see xylem directly on a living plant, but you can follow its route: from fine roots, through thicker roots and the stem, into leaf stalks and veins. Wilting leaves despite wet medium can hint that this pathway is blocked or damaged somewhere along that line.',
    'Xylem is the upward water road, pulled mainly by evaporation from the leaves rather than pumped from below. It delivers water and dissolved minerals to every leaf and flower, and its woody tissue also helps hold the stem upright as the plant matures.'),
  'phloem-pathway': S(
    'Phloem — living sieve elements with companion cells moving sugars from sources (leaves) to sinks (tips, roots, flowers).',
    'Just outside the xylem in the vascular ring, under the bark of the stem.',
    'Forms with each new organ; it can transport in either direction depending on source–sink demand.',
    'Assuming phloem only flows downward, or that girdling damage is harmless because “the wood” is intact — phloem is the vulnerable outer layer.',
    'Phloem sits just under the stem surface, so check there for damage: scrapes, ties cutting in, or chewing that rings the stem. Leaves above such damage may stay green while growth below starves, because the sugar road is the vulnerable outer layer, not the woody centre.',
    'Phloem moves sugars from where they are made, mainly mature leaves, to where they are needed: growing tips, roots, and developing flowers. It can run in either direction depending on demand, balancing supply across the whole plant as seasons and stages change.'),
  'leaflet': S(
    'Leaflet — one blade unit of the compound leaf, with its own midrib and serrated margin.',
    'Radiating from the top of the petiole; the central leaflet is usually longest.',
    'Leaflets initiate at the leaf primordium; count increases on successive leaves as the plant matures.',
    'Identifying the plant by a fixed leaflet count, or calling a single-leaflet sugar leaf a different species trait.',
    'Pick one fan leaf and count the blade units spreading from the top of its stalk; the middle one is usually longest. Look at the serrated edge and the midrib running down each leaflet. Compare young upper leaves with older lower ones, since leaflet number changes as the plant matures.',
    'Leaflets together make up the blade of the compound leaf, each with its own midrib connected back through the petiole to the stem. Spreading the blade into separate leaflets lets light filter between them to leaves lower in the canopy.'),
  'leaf-margin': S(
    'Serrated margin — the toothed edge of a leaflet, teeth angled toward the tip.',
    'Around the perimeter of every leaflet blade.',
    'Tooth pattern is set as the blade expands and is a stable recognition feature.',
    'Mistaking normal serration for pest chewing, or margin burn from feeding for the natural tooth shape — burn follows the edge uniformly.',
    'Run your eye along the edge of a leaflet and notice the regular teeth, all angled toward the tip. Compare that even pattern with real damage: chewing leaves irregular gaps, while feeding burn follows the edge uniformly. Check several leaflets before deciding which you are looking at.',
    'The margin is the outer boundary of the blade, where the vein network ends and the leaf meets the air. Its toothed shape is part of how the leaflet grows and sheds water, and changes along the edge are often the first visible sign of stress.'),
  'leaf-blade': S(
    'Leaf blade (lamina) — the flat photosynthetic part; in cannabis the blade is divided into leaflets.',
    'The green surface of each leaflet, upper side facing light, stomata mostly beneath.',
    'Expands after the petiole elongates; matures from base to tip of the plant’s canopy.',
    'Reading every blade colour change as one nutrient — pattern (between veins, edges, old vs new leaves) matters more than colour alone.',
    'Look at the flat green surface of a leaflet, upper side to the light, and read the pattern of any colour change: between veins, at edges, or on old leaves versus new. Turn it over to see the paler underside where most stomata sit and pests often hide.',
    'The blade is where photosynthesis happens, turning light, air, and water into sugars. Those sugars leave through the veins and petiole to feed the rest of the plant, while water arriving by the same route replaces what the blade loses to the air.'),
  'stomatal-surface': S(
    'Stomata — microscopic pores between paired guard cells controlling gas exchange and transpiration.',
    'Mainly on the underside of leaflets, in the epidermis.',
    'Form as the blade expands; guard cells open and close them daily with light, humidity and CO₂.',
    'Thinking leaves “breathe in” through the top surface, or that misting opens stomata — they respond to light and water status, not wetting.',
    'Stomata are too small to see unaided, so check their effects instead: leaves that wilt in dry air and recover when conditions ease are managing water loss through these pores. A hand lens on the leaflet underside may show the surface texture where they sit, among fine hairs.',
    'Stomata link the inside of the leaf to the outside air, letting carbon dioxide in for photosynthesis and water vapour out. That water loss is also the pull that draws water up the xylem from the roots, tying leaf, stem, and root together.'),
  'preflower-site': S(
    'Preflower — the first single flower at a node signalling sex before full flowering.',
    'At upper nodes, behind the stipule where petiole meets stem.',
    'Appears as the plant reaches sexual maturity in vegetative growth, before the flowering trigger completes.',
    'Mistaking a stipule or axillary bud for a preflower, or sexing from one ambiguous bump — wait for stigma hairs or a stalked sac.',
    'Check upper nodes, just behind where the leaf stalk meets the stem, for the first single flower. A female shows a small bract with hair-like stigmas; a male shows a smooth sac on a short stalk. Wait for those clear signs rather than sexing the plant from one ambiguous bump.',
    'The preflower is the plant’s first announcement of sex, appearing at a node while the rest of the plant is still growing vegetatively. The same node also holds an axillary bud, so flower sites and branch sites develop side by side as maturity arrives.'),
  'pistillate-flower': S(
    'Pistillate flower — a female flower: ovary enclosed by a bract, style and paired stigmas emerging.',
    'One unit within the inflorescence; thousands pack into a cola.',
    'Initiated along the inflorescence axis through flowering; swells as the ovary and bract grow.',
    'Calling a single pistillate flower a “bud”, or expecting each to contain a seed — seeds form only after pollination.',
    'Part a female cluster gently and find one unit: a teardrop bract with paired stigmas emerging from its tip. That single unit is one flower, even though hundreds pack together into a cola. Check whether stigmas are fresh and pale or darkened and receding to judge its stage.',
    'Each pistillate flower contains one ovary that can become one seed if pollinated, sheltered by its bract and coated in resin glands. Packed along the inflorescence axis, these individual flowers together build the dense cluster growers call a bud or cola.'),
  'ovary-ovule': S(
    'Ovary and ovule — the ovary wall surrounds a single ovule; fertilised, the ovule becomes the seed.',
    'Hidden inside each pistillate bract, at the base of the style.',
    'Present from flower initiation; after pollination the ovule develops into a seed over several weeks.',
    'Assuming a swollen bract always holds a seed, or that unpollinated plants cannot swell — bracts swell without fertilisation too.',
    'The ovary is hidden inside each bract, so look for indirect signs: a bract that swells and firms up may hold a developing seed, but unpollinated bracts swell too. Only opening a bract settles it, so judge the whole cluster rather than sacrificing flowers to check.',
    'Inside the bract, the ovary wall protects a single ovule at the base of the style. Pollen arriving on the stigma sends a tube down to that ovule, and fertilisation turns it into a seed while the surrounding bract keeps swelling around it.'),
  'inflorescence-axis': S(
    'Inflorescence axis (rachis) — the branched central stem bearing bracts and flowers in the cluster.',
    'Running through the centre of a cola, hidden by bracts on a living plant.',
    'Elongates and branches as the cluster builds; flower spacing along it sets cola density.',
    'Weighing axis (“stem”) as flower, or judging density from outside size — a loose axis can hide inside a big-looking cola.',
    'The axis is hidden inside a living cluster, but you can trace it by following the stem into the base of a cola and imagining the branched line the bracts attach to. A cluster that feels loose despite its size may have widely spaced flowers along that central stem.',
    'The axis is the flower cluster’s own stem, branching to carry bracts and flowers and delivering water and sugars from the main stem to each one. How closely flowers pack along it decides whether a cola grows dense and solid or open and airy.'),
  'capitate-stalked-trichome': S(
    'Capitate-stalked trichome — a stalked gland with a spherical secretory head; the main resin gland of female flowers.',
    'On bracts and sugar leaves, raised above the surface on its stalk.',
    'Develops during flowering; the head fills with resin and changes appearance as it matures.',
    'Confusing it with capitate-sessile or bulbous trichomes on leaves, which differ in size, stalk and resin content.',
    'With a hand lens, look on bracts and sugar leaves for tiny mushroom-shaped glands: a clear stalk topped by a round head. Compare them with the smaller, stalkless glands on fan leaves. Rough handling breaks stalks and knocks heads off, so look before you touch or squeeze the flower.',
    'This is the main resin gland of the female flower, raised on its stalk above the bract surface where the head can fill with resin. It draws raw materials from the tissue below, so its maturity follows the development of the flower carrying it.'),
  'trichome-gland-head': S(
    'Gland head — the secretory cell cluster and resin storage cavity atop the trichome stalk.',
    'At the top of each capitate-stalked trichome on bracts and sugar leaves.',
    'Fills through flowering; appearance shifts clear → cloudy → amber with maturity and oxidation.',
    'Reading head colour on sugar leaves as the whole plant’s state — check bracts, where heads mature on a different schedule.',
    'Use a hand lens or microscope on bracts, not only sugar leaves, and look at the round heads atop the stalks. Note whether they appear clear, cloudy, or amber across several flowers at different heights. One patch is not the whole plant, so sample widely before judging maturity.',
    'The head is where resin is made and stored, sitting at the top of the stalk away from the bract surface. Its changing appearance reflects the chemistry maturing inside, which is why growers watch heads alongside stigma state when judging a flower’s readiness.'),
  'trichome-stalk': S(
    'Trichome stalk — a column of cells lifting the gland head above the epidermis.',
    'Between the bract or leaf surface and the gland head.',
    'Elongates as the trichome matures, separating the head from the surface tissue.',
    'Mistaking broken stalks after rough handling for missing resin, or counting stalk height as a potency sign.',
    'Under magnification, follow one gland from the bract surface up its clear column of cells to the round head. On handled flowers you may see broken stalks with heads missing, a sign of rough treatment rather than poor resin. Compare untouched bracts inside the cluster with exposed outer ones.',
    'The stalk lifts the resin head clear of the bract surface, separating the stored resin from the living tissue below. It connects the head to the cells that supply it, so a broken stalk means that gland can no longer be fed or refilled.'),
});

export function structureScience(id) {
  return STRUCTURE_SCIENCE[id] ?? null;
}
