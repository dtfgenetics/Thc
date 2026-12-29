// Plain-words structure info for the Plant Atlas learning panel.
// No measurements or citations: this is a simple-words overview, not evidence.
// `whenYouSeeIt` says where to look on a real plant and, where relevant, that
// the 3D target is only a marker for a small or microscopic structure.

export const STRUCTURE_INFO = Object.freeze({
  'root-system': Object.freeze({
    title: 'Root system',
    summary: 'All of the roots together, under the soil or growing medium.',
    overview: 'The root system holds the plant in place and takes in water and mineral nutrients. It also stores some food and sends signals to the shoots above ground. A healthy root system keeps growing into new space to find water and air.',
    whenYouSeeIt: 'You mostly see it when you lift a plant from its pot or grow in clear water. White, branching roots are a common sign of active growth; brown, slimy, or bad-smelling roots can mean trouble.',
  }),
  'root-tip': Object.freeze({
    title: 'Root tips',
    summary: 'The growing end of a root.',
    overview: 'New root cells are made near the tip, and a protective cap covers the very end as it pushes through the medium. Just behind the tip, tiny root hairs grow out and do much of the absorbing.',
    whenYouSeeIt: 'Look for pale, pointed ends on young roots. In the 3D plant this is a marker for the right region — the growing cells and root hairs are too small to see clearly without magnification.',
  }),
  'stem-vascular': Object.freeze({
    title: 'Stem & vascular system',
    summary: 'The main stalk and the plumbing inside it.',
    overview: 'The stem holds the leaves and flowers up to the light. Inside it, two sets of tubes move things around: xylem carries water up from the roots, and phloem carries sugars made in the leaves to the rest of the plant.',
    whenYouSeeIt: 'You see the stem on any plant, from a soft green seedling stalk to a thick, woody trunk. The tubes inside are hidden — you would need a cut stem and magnification to see them.',
  }),
  'nodes-branching': Object.freeze({
    title: 'Nodes & branching',
    summary: 'The joints on the stem where leaves and branches grow out.',
    overview: 'A node is the point on a stem where a leaf stalk attaches. In the angle just above each leaf sits a bud that can grow into a new branch. The spacing and number of nodes shape how bushy or tall the plant becomes.',
    whenYouSeeIt: 'Follow the main stem and stop at each place a leaf pair or branch comes out — that is a node. New branches and, later, preflowers appear at these joints.',
  }),
  'apical-meristem': Object.freeze({
    title: 'Shoot apex',
    summary: 'The growing tip at the top of a stem or branch.',
    overview: 'The shoot apex is a small dome of cells that keep dividing to make new stem, leaves, and buds. While it is active, the tip tends to grow upward and can hold back side branches below it.',
    whenYouSeeIt: 'Look at the very top of the main stem or a branch, where the newest, smallest leaves are folded together. In the 3D plant this is a marker — the dividing cells themselves are microscopic.',
  }),
  'leaf-module': Object.freeze({
    title: 'Fan leaves',
    summary: 'The large leaves that catch light and make food for the plant.',
    overview: 'A fan leaf is made of several leaflets spreading from the end of one leaf stalk, like fingers from a palm. These leaves do most of the photosynthesis — turning light, water, and air into sugars the plant uses to grow.',
    whenYouSeeIt: 'You see fan leaves all over a growing plant, largest on the main stem and branches. They are the first leaves to show many feeding or watering problems.',
  }),
  'petiole': Object.freeze({
    title: 'Petiole',
    summary: 'The stalk that joins a leaf to the stem.',
    overview: 'The petiole holds the leaf blade out where it can catch light and lets the leaf angle change a little during the day. Water and sugars travel through tubes inside it, connecting the leaf to the stem.',
    whenYouSeeIt: 'Look between the stem and the start of the leaflets — that plain stalk is the petiole. In the 3D plant this is a marker on the leaf stalk rather than a separately modeled part.',
  }),
  'leaf-venation': Object.freeze({
    title: 'Leaf venation',
    summary: 'The pattern of veins running through a leaf.',
    overview: 'Veins are the leaf\u2019s plumbing and support frame. A main vein runs down the middle of each leaflet, with smaller veins branching out to carry water in and sugars out, and to keep the blade from flopping.',
    whenYouSeeIt: 'Hold a leaf up to the light and the vein pattern shows clearly, especially on the underside. In the 3D plant this is a marker on a leaf — fine veins are shown in the plate, not modeled one by one.',
  }),
  'flower-anatomy': Object.freeze({
    title: 'Flowers & inflorescences',
    summary: 'The flowering parts, grouped together in clusters.',
    overview: 'An inflorescence is a cluster of many small flowers on branching stems — what growers call a bud or cola. Female clusters are made of bracts, small sugar leaves, and hair-like stigmas; male plants instead make pollen sacs.',
    whenYouSeeIt: 'You see these clusters form at branch tips and nodes after the plant starts flowering. Early on they are small and loose; they fill in and stack as flowering goes on.',
  }),
  'bract': Object.freeze({
    title: 'Bracts',
    summary: 'Small, leaf-like scales that wrap each female flower.',
    overview: 'Each female flower sits inside a bract, a small pointed scale that protects the ovary inside. Bracts stack tightly together to form most of the bulk of a female flower cluster, and they carry many resin glands.',
    whenYouSeeIt: 'Look closely at a female flower cluster: the teardrop-shaped parts that stigmas poke out of are bracts. In the 3D plant this is a marker on the cluster — single bracts are best seen in the plate or up close.',
  }),
  'sugar-leaf': Object.freeze({
    title: 'Sugar leaves',
    summary: 'The small leaves that grow out of a flower cluster.',
    overview: 'Sugar leaves are small, simple leaves mixed in among the bracts of a flowering top. They still make some food from light, and they are often coated in resin glands, which is how they got their name.',
    whenYouSeeIt: 'Look for small leaves poking out of a bud rather than growing on long stalks from the stem. In the 3D plant this is a marker on the flower cluster.',
  }),
  'reproductive-biology': Object.freeze({
    title: 'Reproductive structures',
    summary: 'The parts a plant uses to make seeds and pass on its genes.',
    overview: 'Cannabis usually has separate male and female plants. Males release pollen; females catch pollen on their stigmas, and a fertilized ovule inside the ovary can grow into a seed. Without pollen, female flowers keep growing but make no seeds.',
    whenYouSeeIt: 'You see this at work in flowering: pollen sacs on males, and stigmas reaching out from female bracts. In the 3D plant this is a marker — the key parts are small and shown in the plates.',
  }),
  'stigma': Object.freeze({
    title: 'Stigmas',
    summary: 'The hair-like strands that catch pollen on a female flower.',
    overview: 'A pair of stigmas pokes out of each female bract. Their surface is made to catch pollen grains drifting in the air; if pollen lands there, it can grow down to fertilize the ovule inside. Growers often call these hairs \u201cpistils,\u201d but the hair itself is the stigma.',
    whenYouSeeIt: 'Look for thin white or pale hairs sticking out of young female flowers; they often darken and curl as the flower matures. In the 3D plant this is a marker on the cluster — real stigmas are fine hairs best seen up close.',
  }),
  'trichomes-resin': Object.freeze({
    title: 'Glandular trichomes',
    summary: 'Tiny resin glands, mostly on female flowers.',
    overview: 'Glandular trichomes are microscopic glands that make and store resin, which contains the plant\u2019s cannabinoids and aromatic terpenes. They crowd onto bracts and sugar leaves during flowering and give mature buds their frosty look.',
    whenYouSeeIt: 'With the naked eye you see only a frosty sparkle on the buds. The glands themselves are microscopic — in the 3D plant this is a location marker, and the plate shows what they look like under magnification.',
  }),
  'root-crown': Object.freeze({
    title: 'Root crown',
    summary: 'The junction where the stem meets the roots.',
    overview: 'The root crown is the short zone at the base of the plant where stem tissue changes into root tissue. Water, sugars, and signals all pass through it, so damage or rot here can cut the whole plant off from its roots.',
    whenYouSeeIt: 'Look right at soil level, where the trunk goes into the medium. A firm, healthy crown there is a good sign; softness or dark discoloration at the base is a warning sign.',
  }),
  'lateral-root': Object.freeze({
    title: 'Lateral roots',
    summary: 'Side roots that branch off a larger root.',
    overview: 'Lateral roots grow out from inside a main root and branch again and again, spreading the root system through the medium. Each one has its own growing tip and can become a thick root in its own right.',
    whenYouSeeIt: 'You see them as the branching network when roots are exposed, for example at a transplant. More branching generally means more root surface to take in water and nutrients.',
  }),
  'fine-roots': Object.freeze({
    title: 'Fine absorbing roots',
    summary: 'The thinnest roots, where most water and nutrients enter.',
    overview: 'Fine roots and their microscopic root hairs give the plant a huge surface area for absorbing water and mineral nutrients. They are short-lived and keep being replaced as the root system explores new medium.',
    whenYouSeeIt: 'Look for the fuzzy, hair-like roots at the edges of a root ball. In the 3D plant this is a marker — the finest roots and root hairs are too small to model or see without magnification.',
  }),
  'internode': Object.freeze({
    title: 'Internodes',
    summary: 'The stretches of stem between one node and the next.',
    overview: 'Internode length decides how spaced-out or compact a plant looks. Short internodes stack leaves and later flower sites close together; long internodes make a taller, more open plant. Light, genetics, and growth stage all affect the spacing.',
    whenYouSeeIt: 'Measure with your eye the bare stem between two leaf joints — that gap is an internode. Notice how the gaps change when a plant stretches at the start of flowering.',
  }),
  'axillary-bud': Object.freeze({
    title: 'Axillary buds',
    summary: 'Small buds sitting in the angle above each leaf stalk.',
    overview: 'An axillary bud is a resting growing point tucked where a leaf stalk meets the stem. It can stay dormant or wake up and grow into a new branch, which is what happens when the main tip is cut or trained.',
    whenYouSeeIt: 'Look in the \u201carmpit\u201d above a leaf stalk at a node for a tiny pointed bud. In the 3D plant this is a marker at the node — young buds are small and best seen up close.',
  }),
  'xylem-pathway': Object.freeze({
    title: 'Xylem pathway',
    summary: 'The tubes that carry water and minerals up from the roots.',
    overview: 'Xylem is made of hollow, dead cells joined into pipes running from roots to leaves. Water evaporating from the leaves pulls more water up through these pipes, bringing dissolved mineral nutrients with it.',
    whenYouSeeIt: 'You cannot see xylem from outside a living plant; it is inside roots, stems, and leaf veins. In the 3D plant this is a marker showing where the pathway runs, and the plate shows the tissue under magnification.',
  }),
  'phloem-pathway': Object.freeze({
    title: 'Phloem pathway',
    summary: 'The tubes that carry sugars from the leaves to the rest of the plant.',
    overview: 'Phloem is living tissue that moves sugars made in the leaves to wherever they are needed — growing tips, roots, and developing flowers. Unlike xylem, it can carry food in either direction depending on need.',
    whenYouSeeIt: 'Like xylem, phloem is hidden inside the stem, usually just under the bark. In the 3D plant this is a marker showing where the pathway runs, and the plate shows the tissue under magnification.',
  }),
  'leaflet': Object.freeze({
    title: 'Leaflets',
    summary: 'The finger-like parts that make up one fan leaf.',
    overview: 'What looks like one big leaf is really a compound leaf: several leaflets radiating from the end of a single stalk. Young leaves start with fewer leaflets, and mature leaves carry more, with the middle leaflet usually the longest.',
    whenYouSeeIt: 'Count the pointed \u201cfingers\u201d on a fan leaf — each one is a leaflet. All of them join at one point at the top of the petiole.',
  }),
  'leaf-margin': Object.freeze({
    title: 'Serrated leaf margin',
    summary: 'The toothed edge of a leaflet.',
    overview: 'Cannabis leaflets have a saw-tooth edge, with pointed teeth angled toward the leaflet tip. The margin is part of how you recognize the plant, and its shape can differ a little between varieties.',
    whenYouSeeIt: 'Run your eye along the edge of any leaflet and you will see the regular teeth. In the 3D plant this is a marker on a leaflet edge.',
  }),
  'leaf-blade': Object.freeze({
    title: 'Leaf blade',
    summary: 'The flat, green part of a leaf that catches light.',
    overview: 'The blade is the broad, thin part of the leaf where photosynthesis happens. Its flat shape exposes a large surface to light while keeping the inside close to air and water supplies through the veins.',
    whenYouSeeIt: 'The blade is the part you see most — the green surface of every leaflet. Its color and posture are quick clues to how the plant is doing.',
  }),
  'stomatal-surface': Object.freeze({
    title: 'Stomatal surface',
    summary: 'The leaf skin, dotted with tiny pores called stomata.',
    overview: 'Stomata are microscopic pores, each flanked by two guard cells that open and close it. Through them the leaf takes in carbon dioxide for photosynthesis and releases water vapor and oxygen. Opening and closing them balances feeding against drying out.',
    whenYouSeeIt: 'You cannot see stomata with the naked eye. In the 3D plant this is a location marker on a leaf surface — the plate shows the pores under magnification.',
  }),
  'preflower-site': Object.freeze({
    title: 'Preflower site',
    summary: 'The spot at a node where the first signs of sex appear.',
    overview: 'As a plant matures, small preflowers form at the nodes before full flowering begins. A female preflower shows a tiny bract with stigmas poking out; a male preflower is a small round pollen sac on a short stalk.',
    whenYouSeeIt: 'Check the nodes on the upper main stem, just behind the leaf stalk, once the plant is a few weeks into growth. In the 3D plant this is a marker at the node — preflowers are small and easy to miss without a close look.',
  }),
  'pistillate-flower': Object.freeze({
    title: 'Pistillate flower',
    summary: 'A single female flower.',
    overview: 'A pistillate (female) flower is simple: an ovary wrapped in a bract, with a pair of stigmas reaching out to catch pollen. Thousands of these small flowers packed together make up a female bud or cola.',
    whenYouSeeIt: 'Look for one teardrop bract with hairs coming out of its tip — that is one pistillate flower. In the 3D plant this is a marker on the flower cluster, since single flowers are small.',
  }),
  'ovary-ovule': Object.freeze({
    title: 'Ovary & ovule',
    summary: 'The part inside a female flower that can become a seed.',
    overview: 'Inside each bract sits the ovary, and inside the ovary is a single ovule. If pollen fertilizes the ovule, it develops into a seed and the ovary wall becomes the seed coat\u2019s outer covering. Unfertilized, no seed forms.',
    whenYouSeeIt: 'You cannot see the ovary or ovule from outside — they are hidden inside the bract. In the 3D plant this is a location marker, and the plate shows the inside under magnification.',
  }),
  'inflorescence-axis': Object.freeze({
    title: 'Inflorescence axis',
    summary: 'The central stem that a flower cluster is built on.',
    overview: 'The inflorescence axis is the main stalk running through a bud or cola, with short side branches that carry the bracts and flowers. How closely flowers stack along this axis decides whether a cola is dense or loose and open.',
    whenYouSeeIt: 'You see it clearly in a dried bud when you pull the flowers apart, or as the backbone of a growing cola. On a living plant most of it is hidden inside the cluster.',
  }),
  'capitate-stalked-trichome': Object.freeze({
    title: 'Capitate-stalked trichomes',
    summary: 'Resin glands on little stalks, like tiny mushrooms.',
    overview: 'This is the main resin gland type on female flowers: a stalk topped by a round head where resin is made and stored. As flowers mature, the heads fill and their appearance changes, which growers watch as one sign of ripeness.',
    whenYouSeeIt: 'You need magnification to see the stalk-and-head shape; unaided, they just look like frost. In the 3D plant this is a location marker on the flower, and the plate shows them enlarged.',
  }),
  'trichome-gland-head': Object.freeze({
    title: 'Trichome gland head',
    summary: 'The round head on top of a resin gland, where resin collects.',
    overview: 'The gland head is a ball of cells with a storage space where resin builds up. The resin holds the plant\u2019s cannabinoids and terpenes. Heads start clear, often turn cloudy as the flower matures, and can turn amber later.',
    whenYouSeeIt: 'Only visible as separate balls under magnification, such as a loupe or microscope. In the 3D plant this is a location marker, and the plate shows the heads enlarged.',
  }),
  'trichome-stalk': Object.freeze({
    title: 'Trichome stalk',
    summary: 'The little stem that lifts a resin gland head off the surface.',
    overview: 'The stalk raises the gland head above the bract or leaf surface. It is made of a column of cells and connects the head to the tissue below, which supplies it as resin is produced.',
    whenYouSeeIt: 'Only visible under magnification, as the stem under each resin ball. In the 3D plant this is a location marker, and the plate shows the stalk enlarged.',
  }),
});

export function structureInfo(id) {
  return STRUCTURE_INFO[id] ?? null;
}
