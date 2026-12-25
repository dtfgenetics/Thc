# Genetic Wars TCG
Independent game, not Strain Showdown. Do not modify the existing Strain Showdown engine for this project.

Canonical provisional card data: [Genesis roster](../../docs/genetic-wars/card-roster.json).
The core validates identity, environment types, exact asset paths and bonus arithmetic, and exposes a pure calculation and card emblem layout contract. It does not implement a complete duel, Magic or Trap resolution, or a public route. All card assignments and balance values retain their recorded approval status.

Run: `node --test games/genetic-wars/test/*.test.mjs` from repository root.
The seven original PNGs must be imported without modification under games/genetic-wars/assets/environment/ and checked against the registered SHA-256 values before artwork or deployment approval. No substitution.

Next: recover newer executable Genesis engine, integrate verified rules and test suites, implement Magic/Trap effects and full renderer, add browser acceptance and independent route.

To qualify exact artwork without publishing it, run
`node games/genetic-wars/content/verify-emblems.mjs --bundle /path/to/recovered/source`.
After a reviewed import, omit the arguments to verify the game assets at their canonical paths.
The check is read-only and fails closed for missing or changed bytes. It does not qualify artwork composition, card assignments, or gameplay.
