---
name: Gestão Escolar
description: School management back office, a calm light interface where the data does the talking.
colors:
  action-navy: "#1e3a5f"
  action-navy-deep: "#172d4a"
  focus-navy: "#3c5f8f"
  selection-navy: "#eef2f8"
  ink: "#111827"
  ink-soft: "#374151"
  ink-muted: "#6b7280"
  paper: "#f9fafb"
  panel: "#ffffff"
  hover-gray: "#f3f4f6"
  hairline: "#e5e7eb"
  field-border: "#d1d5db"
  alert-red: "#e02424"
  alert-red-deep: "#c81e1e"
  alert-red-wash: "#fdf2f2"
  ok-green: "#046c4e"
  ok-green-wash: "#def7ec"
  caution-brown: "#723b13"
typography:
  headline:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: 1.333
  title:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.556
  body:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.429
  label:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 700
    lineHeight: 1.333
  caption:
    fontFamily: "Geist, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 400
    lineHeight: 1.333
rounded:
  sm: "4px"
  md: "6px"
  lg: "8px"
spacing:
  xs: "4px"
  sm: "8px"
  cell: "10px"
  md: "16px"
  lg: "32px"
components:
  button-primary:
    backgroundColor: "{colors.action-navy}"
    textColor: "{colors.panel}"
    rounded: "{rounded.lg}"
    padding: "0 20px"
    height: "40px"
    typography: "{typography.body}"
  button-primary-hover:
    backgroundColor: "{colors.action-navy-deep}"
  button-alternative:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "0 8px"
    height: "32px"
  button-alternative-hover:
    backgroundColor: "{colors.hover-gray}"
    textColor: "{colors.ink}"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "10px"
    typography: "{typography.body}"
  table-header-cell:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink-soft}"
    padding: "12px 10px"
    typography: "{typography.label}"
  table-cell:
    textColor: "{colors.ink}"
    padding: "10px"
    typography: "{typography.body}"
  badge-success:
    backgroundColor: "{colors.ok-green-wash}"
    textColor: "{colors.ok-green}"
    rounded: "{rounded.sm}"
    padding: "2px 8px"
  nav-item-active:
    backgroundColor: "{colors.hover-gray}"
    textColor: "{colors.ink}"
    rounded: "{rounded.lg}"
    padding: "8px 8px 8px 32px"
---

# Design System: Gestão Escolar

<!-- impeccable:design-map -->

Name: Gestão Escolar
Colors: primary: action-navy #1e3a5f; neutral: ink #111827; state: alert-red #e02424; primary: action-navy-deep #172d4a; primary: focus-navy #3c5f8f; primary: selection-navy #eef2f8 (+12 more in the sidecar)
Fonts: Geist (headline, title, body, label, caption)
Spacing: xs 4px, sm 8px, cell 10px, md 16px, lg 32px
Radius: sm 4px, md 6px, lg 8px
North Star: "The Quiet Office"
Rules:

- The One Navy Rule. Navy means "you can act here" (buttons, focus, the caret, the row being edited).
- The Tenant Color Rule. The school's brand colors (Único's red logo) appear only in the school's own logo and letterhead, never in buttons, nav or highlights.
- The State Earns Color Rule. Green, red and amber are reserved for the state of a record.
- The Tabular Numbers Rule. Any column or input of grades, money, dates or CPF uses `tabular-nums` so digits line up.
- The Reading Page Rule. A page people open to read a record (a profile, not a list or a form) reads at 16px: values 16px/500, labels 14px, section Titles 18px.
- The pt-BR Rule. Everything shown is Brazilian Portuguese: comma decimals (2,50), R$ with a thousands dot, dd/mm/aaaa dates, formatted CPF/CEP.
- The Soft Panel Rule. Data lives on a white panel with the panel-lift shadow, never on a bordered box or a nested card.
  Elevation:
- Panel lift: filter: drop-shadow(0 3px 3px rgba(0,0,0,0.12))
- Overlay: 0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -4px rgba(0,0,0,0.1)
  Don't:
- Don't bring the school's logo colors (Único red) into buttons, nav, or highlights.
- Don't add a second accent color, gradients, or decorative illustrations.
- Don't wrap data in bordered boxes or nested cards; use the soft panel.
- Don't add dark-mode-only styling expecting it to show: the app is light only.
- Don't use red, green or amber for emphasis unrelated to a record's state.
  Do:
- Do keep one primary (navy) button per view; everything else uses the alternative button.
- Do put data in the white panel with the panel-lift shadow, using `<ListPage>` / `<ListRow>` for lists.
- Do use `tabular-nums` and right alignment for grades, money and counts.
- Do use state color only for record state (paid, overdue, below passing, recovery).
- (+2 more)
  Map: src/app/(print)/
  Map: src/app/layout.tsx
  Full: .impeccable/design-full.md (read a section when you need its detail)
