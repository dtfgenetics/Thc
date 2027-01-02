# THC Lab Design System

Status: shared foundation for extending the approved THC Lab look across dtfseeds.com.
Reference implementation: `site/wordpress/pages/home.html` on the PR #3000 branch (`data-dtf-home-design="thc-lab-v1"`).
Visual references: the owner-approved THC Lab mockups (mobile hub with bottom tab bar, desktop top navigation, desktop hub with sidebar).

This document is the contract page-family workers use when restyling a route. It does not change the shared header or footer markup. The header contract lives in `docs/design/APPROVED_SITEWIDE_HEADER_REFERENCE.md` (nine destinations: Home, THC Lab, Encyclopedia, Academy, Tools, Atlases, Games, Genetics, Community).

## Files

| File | Role |
| --- | --- |
| `site/wordpress/assets/thc-lab-design-system.css` | Editable source of the component layer. |
| `site/wordpress/assets/sitewide-ux-polish-v1.css` | Sitewide host. The design system is embedded at the end between `BEGIN/END THC LAB DESIGN SYSTEM v1` markers. |
| `scripts/sync-thc-lab-design-system.mjs` | Copies the source into the host (`--check` fails if they differ). |
| `scripts/validate-thc-lab-design-system.mjs` | Checks sync, sitewide delivery, required tokens/components, opt-in scoping, palette parity with the homepage, and WCAG AA contrast. |
| `npm run verify:thc-lab-design-system` | Runs the sync check and the validator. |

### Why it is embedded

The shared shell already inlines `sitewide-ux-polish-v1.css` into every public route as `<style id="dtf-sitewide-ux-polish-v1">` (`scripts/apply-sitewide-header.mjs`, `scripts/rebuild-wordpress-shared-shell-v3.mjs`, `scripts/normalize-public-suite-hub-shells.mjs`). Embedding keeps one delivery path and avoids editing header templates. `@import` cannot be used because the CSS is inlined, so relative URLs would resolve against each page.

Edit the source file, then run `node scripts/sync-thc-lab-design-system.mjs`.

## Opt-in rule

All component rules are scoped. A page opts in by adding `data-dtf-theme="botanical"` to `<body>` or to its page wrapper. Pages that do not opt in are not recolored. The approved botanical tokens (`--dtf-brand-*`) were already declared on `:root` in the UX polish layer; this system extends them and does not redefine them.

Do not add a second header, a second navigation row, or route-local copies of these components.

## Tokens

Core palette (existing, approved):

| Token | Value | Use |
| --- | --- | --- |
| `--dtf-brand-bg` | `#061008` | Page background |
| `--dtf-brand-panel` | `#0b1b0f` | Panels, cards |
| `--dtf-brand-elevated` | `rgba(14,31,18,.85)` | Raised chips |
| `--dtf-brand-text` | `#f4f8f4` | Primary text |
| `--dtf-brand-muted` | `#a3b8a6` | Secondary text |
| `--dtf-brand-accent` | `#7ee02c` | Links, active states, accent words |
| `--dtf-brand-action` | `#68c130` | Action green |
| `--dtf-brand-gold` | `#e2d19a` | Eyebrows, section titles, gold edges |
| `--dtf-brand-border` | `rgba(126,217,87,.22)` | Green hairline borders |
| `--dtf-brand-radius` | `12px` | Default radius |
| `--dtf-brand-gutter` | `clamp(14px,3vw,40px)` | Page gutter |
| `--dtf-brand-max` | `1440px` | Content max width |

Added by this system:

| Token | Value | Use |
| --- | --- | --- |
| `--dtf-brand-bg-deep` | `#030a05` | Footer band, code blocks |
| `--dtf-brand-panel-2` | `#0d2011` | Inline code, card top |
| `--dtf-brand-silver` / `--dtf-brand-silver-hi` | `#e6e1d6` / `#f6f1e4` | Silver wordmark-style titles (use `.tl-silver` for the gradient) |
| `--dtf-brand-gold-line` / `-strong` | `rgba(226,209,154,.42)` / `.62` | Gold card borders, search outline |
| `--dtf-brand-action-hi` / `-lo` | `#8bea3a` / `#4f9d22` | Green CTA gradient |
| `--dtf-brand-on-action` | `#061008` | Text on green CTAs |
| `--dtf-brand-radius-card` / `-panel` / `-pill` | `14px` / `16px` / `999px` | Cards, panels, chips and search |
| `--dtf-brand-shadow` / `-hover` | dark soft shadows | Cards |
| `--dtf-brand-display`, `--dtf-brand-h1`, `--dtf-brand-h2` | fluid `clamp()` sizes | Type scale |
| `--dtf-brand-tabbar-h` | `68px` | Mobile tab bar height |

Layout tokens stay the shared ones: `--dtf-layout-max`, `--dtf-reading-max`, `--dtf-layout-gutter`, `--dtf-layout-gap`, `--dtf-layout-touch` (44px), `--dtf-global-header-height`.

Type: system UI sans stack, as on the homepage. Display titles are heavy (800), slightly tracked. Eyebrows and sub-lines are uppercase gold with wide tracking (`.18em`–`.24em`).

Spacing and breakpoints follow `docs/RESPONSIVE_LAYOUT_STANDARD.md`: phone at 700px and below, small phone at 420px and below, tablet 701–1120px, desktop from 1121px. Card grids: 2 columns on phones (the mobile mockup is a 3-up grid of small cards; use 2 columns when card text would drop below readable size, 3 only for short labels), 3 on tablet, up to 6 on desktop via `--tl-cols`.

## Components

| Component | Class | Notes |
| --- | --- | --- |
| Page container | `.tl-wrap` | Max 1440px, fluid gutter. |
| Eyebrow | `.tl-eyebrow` | Uppercase gold label. |
| Page hero | `.tl-hero`, `.tl-hero--center`, `.tl-hero--compact`, `.tl-hero__title`, `.tl-hero__sub`, `.tl-hero__lead`, `.tl-hero__actions` | Photographic background via `--tl-hero-image:url(...)` with a dark gradient overlay. Inner pages use `--compact`. |
| Search bar | `.tl-search` | Pill, gold outline, green submit segment. Needs a visible `<label>` or `aria-label` on the input. |
| Chips | `.tl-chips`, `.tl-chips__label`, `.tl-chip` | Pill links or toggle buttons (44px). Use `aria-pressed` for toggles. |
| Buttons | `.tl-btn` + `.tl-btn--primary`, `.tl-btn--secondary`, `.tl-btn--ghost`, `.tl-btn--pill`, `.tl-btn--block-mobile` | Primary is the green gradient with dark text. |
| Section header | `.tl-section-head`, `.tl-section-head__more` | Gold heading left, green "view all" link right. |
| Image card | `.tl-card`, `.tl-card__media`, `.tl-card__body`, `.tl-card__title`, `.tl-card__text`, `.tl-card--overlay` | Gold border, image on top, uppercase title. Overlay variant puts the title on the image. |
| Card grid | `.tl-grid--cards`, `.tl-grid--2/3/4` | Responsive columns. |
| Tool card | `.tl-tool-grid`, `.tl-tool`, `.tl-tool__icon`, `.tl-tool__title`, `.tl-tool__text` | Icon + title + one line, as in Recommended Tools. |
| Panel and list rows | `.tl-panel`, `.tl-panel-grid--split`, `.tl-list`, `.tl-list__row` | Grouped panels such as Featured Encyclopedia. |
| Breadcrumbs | `.tl-crumbs` | `<nav aria-label="Breadcrumb"><ol>`; current page gets `aria-current="page"`. |
| Prose | `.tl-prose` | Reading width, gold H2, silver H3, green links, styled quotes and code. |
| Tables | `.tl-table-wrap` around `<table>` | Local horizontal scroll on narrow screens; never page-level overflow. |
| Footer | automatic inside opt-in pages | Tints the shared footer dark. Footer markup and links are not changed here. |
| Mobile tab bar | `.tl-tabbar` | Fixed bottom bar, six items, visible at 700px and below, safe-area padding. Only add it where the route owner wants the homepage tab bar repeated; it must not duplicate an existing page tab bar. |

## Migrated pages

About, Blog, Community, Contact, Gallery, Journal, Learn, Seeds and Shop sources opt in on their page wrapper, and the Game Hub opts in on its body. The "Existing canonical page families" block at the end of the source recolors their established `.dtf-v1` / `.dtf-blog` components, so no copy, link or layout markup was rewritten. Seeds and Shop are also written by delegated production publishers, which need the same opt-in before their live output changes. Tools is mirrored from `dtfgenetics/Tools` and must be changed there.

## Minimal page skeleton

```html
<body data-dtf-theme="botanical">
  <nav class="tl-crumbs" aria-label="Breadcrumb"><ol>…</ol></nav>
  <section class="tl-hero tl-hero--compact">
    <div class="tl-hero__inner">
      <p class="tl-eyebrow">…existing eyebrow text…</p>
      <h1>…existing page title…</h1>
      <p class="tl-hero__lead">…existing lead…</p>
    </div>
  </section>
  <div class="tl-wrap">
    <section class="tl-section">
      <div class="tl-section-head"><h2>…</h2><a class="tl-section-head__more" href="…">…</a></div>
      <ul class="tl-grid tl-grid--cards">
        <li><a class="tl-card" href="…"><img class="tl-card__media" src="…" alt="" width="640" height="360"><span class="tl-card__body"><span class="tl-card__title">…</span><span class="tl-card__text">…</span></span></a></li>
      </ul>
    </section>
    <article class="tl-prose">…existing content…</article>
  </div>
</body>
```

Use only existing text, links and images. Do not invent counts, stats, lessons or product claims. Do not add seed listings, prices, cart or purchase controls while seed sales are on hold.

## Acceptance for each restyled route

- Screenshot comparison against the mockups at 320, 390, 768 and 1280 px.
- No horizontal page overflow; tables and chip rows scroll locally.
- Keyboard reachable controls with visible focus; touch targets at least 44px.
- Text contrast at least 4.5:1 (the token pairs in the validator are all above that).
- Exactly one shared header; no second navigation row.
- Content, links and disclosures unchanged apart from presentation.
- `npm run verify:thc-lab-design-system`, `npm run verify:shared-ui-standard`, `npm run verify:responsive` pass.

## Known cascade notes

- The shared visual repair layer sets `.v3,.dtf-page` to a cream gradient with `!important`, and the UX polish layer sets `.v3` to cream with `!important`. The design system overrides those only inside opted-in pages (`body[data-dtf-theme="botanical"] .v3` and similar) with `!important`. Page-local styles that set light backgrounds with `!important` still win if they are more specific; restyle workers should remove or scope those page-local rules rather than add stronger overrides.
- The design system block sits at the end of the UX polish layer, before the mobile polish layer. Mobile polish does not set page backgrounds.
