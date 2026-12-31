---
name: poe2-currency-dash
description: A self-hosted Path of Exile 2 currency dashboard laid out as a collector's specimen cabinet.
colors:
  brass: "#d0a855"
  brass-ink: "#835c29"
  brass-rule: "#c39340"
  verdigris-rise: "#5db59a"
  verdigris-rise-ink: "#2f7d68"
  cinnabar-fall: "#e5765a"
  cinnabar-fall-ink: "#b23e21"
  lacquer: "#100d0b"
  lacquer-light-mode: "#17130f"
  drawer-lining: "#2b221a"
  cabinet-ground: "#14110f"
  cabinet-muted: "#1a1613"
  cabinet-panel: "#1e1915"
  cabinet-accented: "#2a231d"
  cabinet-border: "#3a322a"
  cabinet-border-accented: "#4d4234"
  label-cream: "#e2d9c6"
  label-cream-bright: "#f4eddf"
  label-cream-toned: "#cdc2ad"
  label-cream-muted: "#ada18d"
  label-cream-dimmed: "#908470"
  limestone-ground: "#efebe3"
  limestone-muted: "#e7e2d8"
  limestone-panel: "#f8f6f1"
  limestone-accented: "#ddd6c8"
  limestone-border: "#cfc6b5"
  limestone-border-accented: "#b9ad98"
  ink: "#28231d"
  ink-bright: "#17130f"
  ink-toned: "#3f382f"
  ink-muted: "#584f42"
  ink-dimmed: "#6b6152"
typography:
  display:
    fontFamily: "Archivo Narrow, Archivo, ui-sans-serif, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.025em"
  headline:
    fontFamily: "Archivo Narrow, Archivo, ui-sans-serif, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: 1.5
    letterSpacing: "0.08em"
  title:
    fontFamily: "Archivo Narrow, Archivo, ui-sans-serif, sans-serif"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.06em"
  numeral:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: 1
    letterSpacing: "-0.025em"
    fontFeature: "\"tnum\" 1"
  body:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
    fontFeature: "\"tnum\" 1"
  note:
    fontFamily: "Archivo, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.33
  label:
    fontFamily: "Archivo Narrow, Archivo, ui-sans-serif, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    lineHeight: 1.4
    letterSpacing: "0.14em"
  catalogue:
    fontFamily: "JetBrains Mono, ui-monospace, monospace"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.4
rounded:
  none: "0px"
  xs: "2px"
spacing:
  xs: "6px"
  sm: "12px"
  md: "16px"
  lg: "20px"
  xl: "24px"
  2xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.ink-bright}"
    typography: "{typography.body}"
    rounded: "{rounded.xs}"
    padding: "6px 10px"
  button-outline-primary:
    backgroundColor: "transparent"
    textColor: "{colors.brass}"
    rounded: "{rounded.xs}"
    padding: "6px 10px"
  drawer-tab:
    backgroundColor: "{colors.cabinet-ground}"
    textColor: "{colors.label-cream-toned}"
    typography: "{typography.body}"
    rounded: "{rounded.none}"
    padding: "0 14px"
    height: "32px"
  drawer-tab-active:
    backgroundColor: "{colors.brass}"
    textColor: "{colors.ink-bright}"
    rounded: "{rounded.none}"
    padding: "0 14px"
    height: "32px"
  range-segment:
    backgroundColor: "{colors.cabinet-ground}"
    textColor: "{colors.label-cream-toned}"
    rounded: "{rounded.none}"
    padding: "0 10px"
    height: "32px"
    width: "44px"
  range-segment-active:
    backgroundColor: "{colors.label-cream-bright}"
    textColor: "{colors.ink-bright}"
    rounded: "{rounded.none}"
    height: "32px"
  specimen-card:
    backgroundColor: "{colors.cabinet-panel}"
    textColor: "{colors.label-cream}"
    rounded: "{rounded.none}"
    padding: "16px"
    height: "144px"
  panel:
    backgroundColor: "{colors.cabinet-panel}"
    textColor: "{colors.label-cream}"
    rounded: "{rounded.none}"
    padding: "12px 20px"
  field-label:
    textColor: "{colors.brass}"
    typography: "{typography.label}"
  input:
    backgroundColor: "{colors.cabinet-ground}"
    textColor: "{colors.label-cream}"
    rounded: "{rounded.xs}"
    padding: "6px 10px"
  chart-tooltip:
    backgroundColor: "{colors.lacquer}"
    textColor: "{colors.label-cream}"
    rounded: "{rounded.xs}"
    padding: "10px"
  header:
    backgroundColor: "{colors.lacquer}"
    textColor: "{colors.label-cream}"
    height: "52px"
  drawer-band:
    backgroundColor: "{colors.drawer-lining}"
    textColor: "{colors.label-cream}"
    padding: "16px 0"
---

# Design System: poe2-currency-dash

## Overview

**Creative North Star: "The Curio Cabinet"**

Every orb is a catalogued specimen in a collector's cabinet: a typed label with a catalogue number, a measured value and the trace of its movement. The interface is a warm lacquer-black cabinet (dark is the primary scene, for a second monitor at night) with drawer-lining brown panels, label-stock cream type and a single brass accent. Light mode is the same cabinet in daylight: a pale limestone ground with ink text, while the header and drawer band stay dark in both modes.

Density is high but calm. Readings sit in tight 1px-ruled panels with 2px corners at most; depth comes from tonal steps and rules, not shadows or glows. Rising values are verdigris, falling values cinnabar, and nothing else in the cabinet is allowed to be green, red or brass, so the market direction always reads first. Archivo carries everything; its narrow cut is the label stock, JetBrains Mono is reserved for catalogue numbers and ids, and every figure is tabular.

The world refuses the navy-and-neon fintech dashboard and parchment fantasy game cosplay. It may borrow the materials of Path of Exile (brass, lacquer, patina) but never its UI assets; item and currency icons come from the data providers.

**Key Characteristics:**
- A dark lacquer header plus a brass-ruled drawer band own the top of every page, in both colour modes.
- Brass is the one accent: selection, focus, active drawer, field labels, catalogue numbers, specimen top edges.
- Verdigris rises, cinnabar falls; series colours steer clear of both and of brass.
- Square segmented controls, 1px rules, 2px corners, brass bracket focus.
- Hovering one currency lifts it across cards, chart, volume, picker and table and dims the rest.
- Tabular figures everywhere, at most one decimal.

## Colors

A warm umber neutral family with one brass accent and two patina signal colours, mapped onto Nuxt UI roles (`primary: brass`, `success: verdigris`, `error: cinnabar`, `neutral: umber`) with full 50-950 scales in `app/assets/css/main.css`.

### Primary
- **Cabinet Brass** (brass-400): the accent in dark mode and in every dark-scoped region (header, drawer band, detail and page bands). Active category drawer fill, active nav underline, field labels, catalogue numbers, focus brackets, quick-pick selection border, specimen top edge.
- **Brass Ink** (brass-700): the same role on the light limestone ground, where brass-400 would fail contrast.
- **Brass Rule** (brass-500): the 1px line under every drawer band (`--cabinet-rule`) and the chart tooltip border. A rule colour, never text.

### Secondary
- **Verdigris Rise** (verdigris-400 dark, verdigris-600 light): positive change, rising sparklines, bullish candles, the "live" status dot.

### Tertiary
- **Cinnabar Fall** (cinnabar-400 dark, cinnabar-600 light): negative change, falling sparklines, bearish candles, error status dots and feed-unavailable states.

### Neutral
- **Lacquer** (dark `--cabinet-lacquer`): the sticky header and every chart tooltip. In light mode the tooltip uses the slightly lifted Lacquer (light-mode value) so it still reads as a dark plaque.
- **Drawer Lining** (`--cabinet-lining`): the filter drawer band on the dashboard and the title band on detail, item search and server info pages.
- **Cabinet Ground / Muted / Panel / Accented** (dark `--ui-bg`, `--ui-bg-muted`, `--ui-bg-elevated`, `--ui-bg-accented`): page ground, row hover, panels and cards, pressed surfaces.
- **Cabinet Border / Border Accented**: 1px panel rules and segment borders; the accented step also colours scrollbars and the unchecked switch track.
- **Label Cream** family (text, bright, toned, muted, dimmed): body, highlighted values, card labels, secondary text, tertiary notes.
- **Limestone** family and **Ink** family: the light-mode counterparts of ground, panel, border and text.

### Series palettes
Chart lines, bands and volume bars draw from two twelve-colour palettes in `app/utils/seriesColors.ts` (dark: pale blues, violets, cyans, pinks, olive and steel; light: their deeper counterparts). They contain no green, red or brass.

### Named Rules
**The One Brass Rule.** Brass marks the one thing that is selected, focused or active, plus the cabinet's labelling (field labels, catalogue numbers, specimen edges). It is never a data series colour or a decorative fill.

**The Market Colour Rule.** Verdigris means rising and cinnabar means falling, nothing else. Any new series, chart or badge palette must avoid green, red and brass hues so direction is never confused with identity.

**The Dark Drawer Rule.** The header and the drawer band are dark in both colour modes. They opt into the dark tokens through a `darkScope` constant bound with `:class`, because the Nuxt UI ESLint rules forbid a literal `dark` class in templates.

## Typography

**Display Font:** Archivo Narrow (with Archivo, ui-sans-serif)
**Body Font:** Archivo (with ui-sans-serif, system-ui)
**Label/Mono Font:** JetBrains Mono (with ui-monospace), for catalogue numbers, ids, provider names, version and formula strings

**Character:** Archivo Narrow, uppercase and tracked, is the typed label on a specimen drawer. Normal-width Archivo carries readings and prose, and the mono face appears only where a string is an identifier. Fonts load in weights 400-700, Latin and Latin Extended (`nuxt.config.ts`).

### Hierarchy
- **Display** (600, 1.875rem rising to 2.25rem from `sm`, tight tracking, narrow): page and specimen names in the dark title bands (currency detail, item search, server info). Not uppercase.
- **Headline** (600, 1rem, 0.08em, uppercase, narrow): panel and section titles (market cards, chart, table, picker, recommendation). A volume sub-title steps down to 0.875rem.
- **Title** (600, 13px, 0.06em, uppercase, narrow): the name on a specimen card.
- **Numeral** (600, 1.75rem, line-height 1, tight): the measured value on a specimen card; detail metrics go up to 1.875rem, the recommendation rate and change use 1.125rem.
- **Body** (400-500, 0.875rem): table cells, picker rows, form values.
- **Note** (400, 0.75rem): panel subtitles, status lines, hints, the reciprocal line under small values.
- **Label** (600, 11px, 0.14em, uppercase, narrow): field labels above controls, brass on dark bands and on the item search form; muted inside the trade search panel. Table column heads use the same face at 0.12em in muted cream.
- **Catalogue** (400, 11px, mono): "No. divine" style catalogue numbers in brass, ids under item names, the provider name.

### Named Rules
**The Tabular Figures Rule.** `tnum` is on for the whole body. Values never jitter when they update, and columns of numbers align without extra work.

**The One Decimal Rule.** Displayed rates have at most one decimal. A positive value that would round to zero shows `<0.1`, and a stat card showing `<0.1` adds a reciprocal line beneath it ("1 Divine Orb = 249 Exalted Orb") so the reading stays meaningful. Chart axes and tooltips are the one exception: values below 0.05 show two significant digits so a curve near zero is still legible.

**The Eleven Pixel Floor.** Functional text is never smaller than 11px.

## Layout

Content sits in a centred container of 96rem with Nuxt UI's container gutters. Every page opens with the sticky lacquer header (52px), then a full-bleed dark band: the filter drawer on the market overview, a title band with icon, name and controls on the other pages. The band ends in a 1px brass rule.

Below the band, page sections stack with 24px gaps (32px from `lg`) and 24-32px vertical padding. The market overview runs: section title row, a fluid grid of specimen cards (`auto-fit`, minimum 13.5rem, 12px gaps, equal row heights), the one-row trend strip, then chart and selection panel side by side from `xl` (fluid chart beside a 22rem picker), with the ledger table full width beneath. Item search uses a fluid form beside a 26rem result column from `xl`.

The drawer band is a four-column grid from `xl` (league up to 15rem, categories fluid, "valued in" up to 16rem, range auto), two columns from `md`, one column on mobile, with a status line under a 1px rule. Panels use 12px vertical by 16px horizontal header padding (20px from `sm`) and 16px body padding. Spacing steps are 6, 12, 16, 20, 24 and 32px.

## Elevation & Depth

The cabinet is flat. Depth comes from tonal layering (ground, muted, panel, accented), 1px rules and the dark bands at the top of the page. There are no glows anywhere.

### Shadow Vocabulary
- **Specimen lift** (`box-shadow: 0 10px 24px -12px rgb(0 0 0 / 0.45)` with a 2px upward translate): the only shadow in the system, shown while a specimen card is hovered.

### Named Rules
**The Flat Cabinet Rule.** Surfaces are flat at rest. The one shadow belongs to the specimen card's hover state; panels, controls, tooltips and popovers stay flat and rely on rules and tone.

## Shapes

Corners are 2px everywhere Nuxt UI draws them (`--ui-radius: 0.125rem`, with `rounded-xs` forced on cards, buttons, badges, alerts and tooltips). Hand-built segmented controls, specimen cards and panels are fully square. Status indicators are the only round forms: small dots for live, cached, warning and error states.

Rules are 1px. Specimen labels take a 2px brass top edge. Segmented controls butt their 1px borders together with a -1px overlap so a group reads as one ruled strip.

Focus is a brass bracket: four 7px corner marks drawn 4px outside buttons, radios, switches and header links (`::after` in `main.css`). Other elements fall back to a 1px brass outline offset by 2px. The detail-page icon sits in a square frame with a brass rule.

### Named Rules
**The Bracket Focus Rule.** Keyboard focus is shown with brass corner brackets, never with a glow, ring blur or filled halo.

## Components

Components are styled with Tailwind classes inside each component file, on top of the Nuxt UI defaults set in `app/app.config.ts`. Parts that repeat are shared components: panels are `LayoutPanel` with `LayoutPanelTitle`, page heads `LayoutPageHeader`, filter fields `FilterField`. New UI strings go into both `i18n/locales/en.json` and `i18n/locales/de.json`.

### Buttons
- **Shape:** gently squared (2px), small size by default, pointer cursor.
- **Primary:** Nuxt UI solid primary, used for the trade search submit.
- **Outline primary:** brass border and text, used for the "open this specimen" action on the trend strip.
- **Neutral ghost:** icon-only actions (hide card, info popover, picker presets).
- **Hover / Focus:** colour transitions only; focus uses the bracket.

### Segmented controls (drawers and range)
- **Drawer tabs** (category): square 32px segments in narrow 0.875rem, 14px side padding, butted 1px borders. The active drawer is filled with brass and has inverted text; inactive segments sit on the ground with toned text and lift to the panel tone on hover. The overflow category select gets a brass ring when one of its options is active.
- **Range segments:** same build, minimum 44px wide. The active range fills with bright ink or cream (the text-highlighted tone) instead of brass, which keeps brass for the drawer choice. Ranges without history are disabled, dimmed and struck through, with a tooltip.
- **Line/Candles toggle:** a 28px version with brass fill on the active mode.

### Specimen cards (signature)
- **Corner Style:** square, 1px rule with a 2px brass top edge, panel tone, minimum height 144px, 16px padding.
- **Content:** uppercase narrow name with the brass mono catalogue number at the right, the numeral value with its unit, an optional reciprocal line, then change (arrow icon plus percent in verdigris or cinnabar) and hint at the foot.
- **Background:** the provider icon lies large and faint in the bottom-right corner (13% opacity, 16% in dark), and the sparkline fills the lower 60% at 30% opacity. On hover the icon scales up, tilts and brightens, the sparkline strengthens to 60%, the card lifts 2px with the specimen shadow, and the catalogue number gives way to a ghost "hide" button.
- **Linking:** the whole card is a link to the currency detail page.

### Panels
- Square, 1px rule, panel tone. A header row with an uppercase headline, optional brass source tag in narrow 0.75rem uppercase on the same baseline, and a note-size subtitle, separated from the body by a 1px rule. Footers carry 11px dimmed notes.
- The trend strip, the detail metric grid and the trade search result take the 2px brass top edge, because they present a specimen's reading. Plain tool panels (chart, picker, table, server info) do not.

### Inputs / Fields
- Nuxt UI inputs and select menus at medium size with 2px corners, on the ground tone. Field labels sit 6px above in the Label style.
- Switches are extra-small with a 1px accented ring and an accented unchecked track so they stay visible on the drawer lining.
- The caret is brass.

### Navigation
- Lacquer header, 52px, sticky. Wordmark in narrow 15px uppercase tracked 0.08em, beside a line-drawn cabinet glyph in brass.
- Nav items are icon plus label (label hidden below `md`), muted until hover. The active item is bright with a brass icon and a 2px brass underline sitting on the header's bottom rule.
- Right side: a cached status readout in narrow uppercase with a verdigris dot, a ghost locale select and the colour-mode button.

### Ledger table
- 11px narrow uppercase column heads in muted cream, sortable heads with a brass sort icon when active. Rows are 1px muted-ruled, 10px vertical padding, and change to the muted tone on hover. The row of the highlighted currency takes an 8% brass wash. Item rows carry the provider icon, the name as a link that covers the whole row, and the id in mono or the base type beneath.

### Charts and tooltips
- Chart.js uses Archivo. Grid lines are cream or ink at 7-8% alpha, ticks use the muted text tone, legends use 10px boxes and 11px text.
- Tooltips are always a dark lacquer plaque with a 1px brass border, 2px corners, 10px padding and cream text, sorted by value descending.
- Missing-data spans are shaded at 4-5% with an 11px "no data" label. Drag-to-zoom selection is a 14% brass wash with a 70% brass border.
- Candles use verdigris and cinnabar. Min/max bands use the series colour at 12-16%.

### Hover-lift highlight (signature)
- One shared highlight state (`useHighlightedCurrency`). Hovering or focusing a currency in a card, legend, picker row or table row lifts it everywhere: its chart line thickens to 3px while others fade to 20-25% alpha at 1.5px, its volume bars go to 90% while others drop to 18%, other picker rows drop to 55% opacity, other specimen cards to 70%, and its table row takes the brass wash.

## Do's and Don'ts

### Do:
- **Do** keep brass for the selected, focused or active thing and for cabinet labelling; use brass-700 on light grounds and brass-400 in dark scope.
- **Do** colour direction only with verdigris (rising) and cinnabar (falling), and pick new series colours from `seriesColors.ts`.
- **Do** open every page with the lacquer header and a dark lining band with a 1px brass rule, applied through the `darkScope` class binding.
- **Do** use Archivo Narrow uppercase for labels and titles, Archivo for readings, and JetBrains Mono only for catalogue numbers and identifiers.
- **Do** keep rates to one decimal, show `<0.1` for tiny positives and add the reciprocal line on specimen cards.
- **Do** build selection groups as square, butted 1px segments, and show focus with the brass bracket.
- **Do** wire any new per-currency view into the shared hover-lift highlight.
- **Do** style components with per-component Tailwind classes and add every new string to both locale files.

### Don't:
- **Don't** use glows, neon, gradients on surfaces, or shadows other than the specimen card's hover lift.
- **Don't** round corners beyond 2px; only status dots are circular.
- **Don't** use green, red or brass as a series identity colour.
- **Don't** write a literal `dark` class in templates; bind the `darkScope` constant.
- **Don't** build a panel frame or headline by hand; use `LayoutPanel` and `LayoutPanelTitle`.
- **Don't** copy Path of Exile UI assets or frame art; icons come from the data providers.
- **Don't** set functional text below 11px.
