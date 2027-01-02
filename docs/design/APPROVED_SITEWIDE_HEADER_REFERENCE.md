# Approved Sitewide Header Reference — v3

Status: APPROVED VISUAL + INFORMATION-ARCHITECTURE REFERENCE

Canonical visual reference asset: `site/wordpress/assets/design-references/dtf-course-header-approved-reference-v1.jpg`

## Canonical top-level navigation

Owner approval: on **2027-01-01** the owner approved the THC Lab desktop top navigation as the single shared sitewide header ("lets use what you have created"). It replaces the earlier Home, Seeds, Learn, Courses, Tools, Games, Community, Shop menu.

The shared header uses exactly these nine primary destinations, in this order: **Home, THC Lab, Encyclopedia, Academy, Tools, Atlases, Games, Genetics, Community**.

1. Home → `/`
2. THC Lab → `/learn/` (menu: Start here, Visual library, Search learning resources)
3. Encyclopedia → `/learn/encyclopedia/`
4. Academy → `/courses/` (menu: Cultivation Technician I, Cultivation Technician II, Credentials)
5. Tools → `/tools/` (menu: Find a tool, Measurement tools, Diagnostic tools, Learning tools)
6. Atlases → `/atlas/` (menu: Plant Atlas, Terpene Atlas)
7. Games → `/games/`
8. Genetics → `/seeds/` (menu: Seeds, Breeding & Pedigree Builder, Genetics & Breeding Education)
9. Community → `/community/` (menu: Photo gallery, Contact us)

Seeds stays reachable as the first item in the Genetics menu and as the Genetics destination itself (`/seeds/`). Shop, Cart, Account, and checkout stay out of the header while seed sales are on hold; no purchase controls are added. Gallery, About, Contact, and Search stay outside the primary row (Search remains a header utility; Gallery and Contact are in the Community menu).

The single source is `scripts/lib/sitewide-header-template-v6.mjs`. Pages must not add a second navigation row.

## Responsive behavior

Desktop (1260 px and wider) keeps the nine destinations in one row. From 701 px to 1259 px, which includes tablet at 768 px and compact desktop, the header collapses the same nine destinations into the Menu button before the row becomes cramped; opening Menu lists them in the same order with their section menus. The collapse point moved from 1120 px to 1259 px because nine destinations with section menus no longer fit cleanly between 1121 px and 1259 px. Mobile (700 px and below) keeps the DTF Genetics brand and utility access, shows all nine destinations in the same order when Menu opens, uses 14–16px page gutters, and keeps touch targets at least 44px. On the homepage, phones also get the THC Lab bottom tab bar. The shared Mobile Polish layer must load after the responsive-layout and UX-polish layers.

## Fidelity rule

The approved image remains the visual reference for dark evergreen palette, spacing rhythm, active-state treatment, and brand hierarchy. The nine-item row above, approved by the owner on 2027-01-01, is the information-architecture source of truth.
