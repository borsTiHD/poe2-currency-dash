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

<!-- impeccable:design-map -->
Name: poe2-currency-dash
Colors: primary: brass #d0a855; secondary: verdigris-rise #5db59a; tertiary: cinnabar-fall #e5765a; neutral: lacquer #100d0b; primary: brass-ink #835c29; primary: brass-rule #c39340 (+26 more in the sidecar)
Fonts: Archivo Narrow (display, headline, title, label); Archivo (numeral, body, note); JetBrains Mono (catalogue)
Type sizes: display 2.25rem, headline 1rem, title 13px, numeral 1.75rem, body 0.875rem, note 0.75rem, label 11px, catalogue 11px
Spacing: xs 6px, sm 12px, md 16px, lg 20px, xl 24px, 2xl 32px
Radius: none 0px, xs 2px
North Star: "The Curio Cabinet"
Rules:
- The One Brass Rule. Brass marks the one thing that is selected, focused or active, plus the cabinet's labelling (field labels, catalogue numbers, specimen edges).
- The Market Colour Rule. Verdigris means rising and cinnabar means falling, nothing else.
- The Dark Drawer Rule. The header and the drawer band are dark in both colour modes.
- The Tabular Figures Rule. `tnum` is on for the whole body.
- The One Decimal Rule. Displayed rates have at most one decimal.
- The Flat Cabinet Rule. Surfaces are flat at rest.
- The Bracket Focus Rule. Keyboard focus is shown with brass corner brackets, never with a glow, ring blur or filled halo.
Elevation:
- Specimen lift: 0 10px 24px -12px rgb(0 0 0 / 0.45)
Don't:
- Don't use glows, neon, gradients on surfaces, or shadows other than the specimen card's hover lift.
- Don't round corners beyond 2px; only status dots are circular.
- Don't use green, red or brass as a series identity colour.
- Don't write a literal `dark` class in templates; bind the `darkScope` constant.
- Don't build a panel frame or headline by hand; use `LayoutPanel` and `LayoutPanelTitle`.
- Don't copy Path of Exile UI assets or frame art; icons come from the data providers.
- Don't set functional text below 11px.
Do:
- Do keep brass for the selected, focused or active thing and for cabinet labelling; use brass-700 on light grounds and brass-400 in dark scope.
- Do colour direction only with verdigris (rising) and cinnabar (falling), and pick new series colours from `seriesColors.ts`.
- Do open every page with the lacquer header and a dark lining band with a 1px brass rule, applied through the `darkScope` class binding.
- (+5 more)
Components (16): Buttons, Specimen cards (signature), Panels, Navigation, Ledger table, Charts and tooltips, Hover-lift highlight (signature), Primary Button, Outline Primary Button, Drawer Tabs, Range Segments, Specimen Card, Panel, Labelled Select, Header Navigation, Chart Tooltip
Map: app/assets/css/main.css
Map: app/utils/seriesColors.ts
Map: nuxt.config.ts
Map: app/app.config.ts
Map: i18n/locales/en.json
Map: i18n/locales/de.json
Full: .impeccable/design-full.md (read a section when you need its detail)
