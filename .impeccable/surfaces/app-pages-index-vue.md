---
version: 1
slug: "app-pages-index-vue"
primary_target: "app/pages/index.vue"
related_targets: ["app/pages/currency/[id].vue","app/pages/price-check.vue","app/pages/server-info.vue","app/app.vue"]
---

# Surface: whole app (market overview, currency detail, item search, server info)

Mode: Operate. Scope: full visual replacement of the prototype UI; every function, control, route, query param, persisted setting and i18n string stays.

Audience/task: PoE2 players from the public community; quick glance on a second monitor while playing (rate + direction), deliberate desk analysis (chart, history, table). Dark is the primary scene (night, gaming room, second monitor); light mode stays supported.

User additions (confirmed): keep the playful stat cards of the prototype: the currency/item icon and the sparkline lie transparently in the background of each card.

## Direction contract

THESIS: Every orb is a catalogued specimen in a collector's cabinet: a typed label with catalogue number, measured value and its trace. Refuses the navy-neon fintech dashboard and parchment fantasy game cosplay.

OWN-WORLD: Warm lacquer-black ground, drawer-lining brown panels, brass as the one accent (selection, focus, active drawer), verdigris for rising and cinnabar for falling values, label-stock cream for text. Light mode: pale limestone ground, ink text, same brass/verdigris/cinnabar. Archivo (width axis: condensed labels, normal body), JetBrains Mono for catalogue numbers/ids; tabular figures everywhere. 1px rules, 2px corners, focus as a brass bracket outline, no glows.

STORY: The player sees the current rates of their chosen specimens and which way they move, picks a drawer (category) and a valuation currency, then reads history in the chart and the full ledger in the table; any specimen opens its own detail page.

FIRST VIEWPORT: Slim top bar (wordmark, Market / Item search / Server nav, source + freshness readout, locale, colour mode). Directly under it the brass-edged drawer band: league select, category drawers as tabs, "valued in" select with invert switch, range segmented control. Below: row of specimen labels (stat cards) with catalogue number, name, value, change, faint icon and trace behind; the trend recommendation as a slim label strip; then chart (2/3) beside the selection panel (1/3); ledger table below.

FORM: Curio Cabinet, natural-history specimen cabinet, candidate 6 of 7 on the grounded list; seed: d2d0f9343ada5dd7. Raises: one tabular numeric face (from Datamatics); 1px rules, 2px corners, bracket focus (from Centre-rail); hover lifts one currency and dims the rest across chart and table (from Title Card Wall); one committed colour field owns the top of every page, the drawer band (from Guide Map).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
