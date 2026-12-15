# Starter palettes and type pairs

Copy one into `:root` and adjust. Each has passing text contrast on its background.

## Calm / editorial (light)
```css
:root {
  --bg: #FAFAF7; --surface: #FFFFFF; --text: #1C1B19; --muted: #5F5B55; --border: #E6E3DD;
  --brand: #2F5D50; --brand-contrast: #FFFFFF; --accent: #C8693A;
  --font-display: "Georgia", "Times New Roman", serif; --font-body: ui-sans-serif, system-ui, sans-serif;
}
```

## Technical / dark
```css
:root {
  --bg: #0E1116; --surface: #161B22; --text: #E6EDF3; --muted: #9DA7B3; --border: #2A313C;
  --brand: #4FA3D9; --brand-contrast: #0E1116; --accent: #F2C14E;
  --font-display: ui-sans-serif, system-ui, sans-serif; --font-body: ui-sans-serif, system-ui, sans-serif;
  --font-mono: ui-monospace, "Cascadia Code", "SF Mono", Consolas, monospace;
}
```

## Friendly / product (light)
```css
:root {
  --bg: #FFFFFF; --surface: #F6F7FB; --text: #171A2C; --muted: #5B6078; --border: #E3E6EF;
  --brand: #5B4BDB; --brand-contrast: #FFFFFF; --accent: #FF7A59;
  --font-display: ui-rounded, "Segoe UI", system-ui, sans-serif; --font-body: ui-sans-serif, system-ui, sans-serif;
}
```

## Type scale (1.25 ratio, 16px base)
`--step--1: .8rem; --step-0: 1rem; --step-1: 1.25rem; --step-2: 1.563rem; --step-3: 1.953rem; --step-4: 2.441rem; --step-5: 3.052rem;`
