---
name: HieriesChat Code
colors:
  surface: '#fbf9f4'
  surface-dim: '#dbdad5'
  surface-bright: '#fbf9f4'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#f5f3ee'
  surface-container: '#f0eee9'
  surface-container-high: '#eae8e3'
  surface-container-highest: '#e4e2dd'
  on-surface: '#1b1c19'
  on-surface-variant: '#45464d'
  inverse-surface: '#30312e'
  inverse-on-surface: '#f2f1ec'
  outline: '#75777e'
  outline-variant: '#c5c6ce'
  surface-tint: '#525e7d'
  primary: '#000a24'
  on-primary: '#ffffff'
  primary-container: '#14213d'
  on-primary-container: '#7c89aa'
  inverse-primary: '#b9c6ea'
  secondary: '#765a00'
  on-secondary: '#ffffff'
  secondary-container: '#fdd676'
  on-secondary-container: '#775b00'
  tertiary: '#000e0e'
  on-tertiary: '#ffffff'
  tertiary-container: '#002727'
  on-tertiary-container: '#4b9595'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#d9e2ff'
  primary-fixed-dim: '#b9c6ea'
  on-primary-fixed: '#0d1b36'
  on-primary-fixed-variant: '#3a4664'
  secondary-fixed: '#ffdf96'
  secondary-fixed-dim: '#e8c265'
  on-secondary-fixed: '#251a00'
  on-secondary-fixed-variant: '#594400'
  tertiary-fixed: '#a6efef'
  tertiary-fixed-dim: '#8ad3d2'
  on-tertiary-fixed: '#002020'
  on-tertiary-fixed-variant: '#004f50'
  background: '#fbf9f4'
  on-background: '#1b1c19'
  surface-variant: '#e4e2dd'
typography:
  headline-lg:
    fontFamily: Space Grotesk
    fontSize: 28px
    fontWeight: '700'
    lineHeight: 36px
    letterSpacing: -0.02em
  headline-lg-mobile:
    fontFamily: Space Grotesk
    fontSize: 24px
    fontWeight: '700'
    lineHeight: 32px
    letterSpacing: -0.02em
  headline-md:
    fontFamily: Space Grotesk
    fontSize: 20px
    fontWeight: '700'
    lineHeight: 28px
    letterSpacing: -0.015em
  headline-sm:
    fontFamily: Space Grotesk
    fontSize: 16px
    fontWeight: '600'
    lineHeight: 24px
    letterSpacing: -0.01em
  body-lg:
    fontFamily: Inter
    fontSize: 15px
    fontWeight: '400'
    lineHeight: 24px
  body-md:
    fontFamily: Inter
    fontSize: 14px
    fontWeight: '400'
    lineHeight: 22px
  body-sm:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 20px
  label-lg:
    fontFamily: Inter
    fontSize: 13px
    fontWeight: '500'
    lineHeight: 18px
  label-md:
    fontFamily: Inter
    fontSize: 12px
    fontWeight: '500'
    lineHeight: 16px
  label-sm:
    fontFamily: Inter
    fontSize: 11px
    fontWeight: '500'
    lineHeight: 14px
    letterSpacing: 0.02em
  code-md:
    fontFamily: JetBrains Mono
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 20px
rounded:
  sm: 0.25rem
  DEFAULT: 0.5rem
  md: 0.75rem
  lg: 1rem
  xl: 1.5rem
  full: 9999px
spacing:
  gutter: 1rem
  margin: 1.5rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 1rem
  space-lg: 1.5rem
  space-xl: 2rem
---

## Brand & Style

HieriesChat Code is a calm, focused desktop-style web application for an AI coding agent. Designed for software engineers and technical builders who spend hours in deep focus, the interface evokes the warmth and clarity of fine stationery—bright, tactile, and unhurried—rather than the harsh, high-contrast fatigue of a traditional dark terminal.

This design system blends **Minimalism** with **Editorial / Paper-inspired** precision. Generous whitespace, hairline borders, and a restrained palette of warm ivory, deep navy, and muted gold create an environment that feels trustworthy, deliberate, and quietly authoritative. Every surface is engineered to reduce cognitive load, keeping the user's attention on code diffs, architectural plans, and agent conversations.

## Colors

The palette is anchored in a warm, light-mode paper aesthetic with high-legibility Deep Navy ink and Muted Gold accents.

- **Surfaces & Backgrounds:**
  - App background: `#FBF9F4` (warm off-white)
  - Sidebar background: `#F5F1E6` (ivory)
  - Elevated surfaces & cards: `#FFFFFF`
  - Code block background: `#F7F4EC`
  - Hairline borders: `#E6E0D0`
- **Typography & Ink:**
  - Primary text: `#14213D` (Deep Navy)
  - Muted text: `#5B6478`
  - Faint text / placeholders: `#8A93A8`
  - Readable gold text on white: `#8A6C22`
- **Brand & Interactive Accents:**
  - Brand Gold (logo, active icons, focus rings, highlights): `#B8963E`
  - Gold tint (selected rows, highlighted chips): `#FBF3DC`
  - Primary button: `#14213D` background with `#F5F1E6` text
- **Semantic & Mode States:**
  - Success / Diff added row: `#3E7A2A` with `#E8F3E1` tint
  - Danger / Diff removed row: `#B03030` with `#F8E3E1` tint
  - Plan mode (Plan teal): `#1F6F6F` with `#E3F1F0` tint

## Typography

The typographic hierarchy pairs geometric character with effortless screen legibility:

- **Headings & Wordmark (`Space Grotesk`):** Used in bold weights for the application wordmark, modal headers, and major section titles. Session titles in the main header use `16px` semibold.
- **UI & Conversational Body (`Inter`):** All conversational prose, explanations, and interface controls use `Inter`—never monospace. Standard body copy is set at `14px` with a generous `22px` line height for comfortable reading. Labels and metadata range from `12px` to `13px`.
- **Code, File Paths & Commands (`JetBrains Mono`):** Strictly reserved for inline code, code blocks, diff views, file paths, and terminal commands at `13px` (`20px` line height).

## Layout & Spacing

The application uses a **fluid desktop workspace grid** anchored by a fixed-width collapsible sidebar (`#F5F1E6`) and a centered, readable conversation column (`max-width: 760px` to `840px`) over the `#FBF9F4` canvas.

All spacing adheres to an **8px (`0.5rem`) base grid**, with `4px` (`0.25rem`) reserved for tight micro-adjustments such as icon-to-label gaps or compact badge padding.

- **Desktop (`>= 1024px`):** Persistent left sidebar (`260px`–`280px`) with `16px` (`1rem`) internal padding. Main workspace uses `24px` (`1.5rem`) outer margins and `16px` (`1rem`) gutters between split panes (e.g., conversation and diff/plan inspector).
- **Tablet (`768px`–`1023px`):** Sidebar collapses into a slide-over drawer; main canvas maintains `24px` margins.
- **Mobile (`< 768px`):** Single-column layout with `16px` (`1rem`) outer margins, full-width composer, and bottom-sheet or drawer navigation.

## Elevation & Depth

Visual hierarchy is achieved through **low-contrast hairline outlines** and **subtle tonal layering** rather than heavy drop shadows:

- **Tonal Layers:** The `#F5F1E6` sidebar, `#FBF9F4` main canvas, `#F7F4EC` code blocks, and `#FFFFFF` cards create natural, paper-like separation without visual noise.
- **Hairline Borders:** Structural containers, cards, inputs, and dividers rely on crisp `1px solid #E6E0D0` borders.
- **Composer Shadow:** Only the floating prompt composer carries a soft ambient shadow (`0 4px 24px rgba(20, 33, 61, 0.06)`) to anchor it above the scrolling conversation stream.

## Shapes

Corners are softly rounded to reinforce the approachable, refined stationery feel:

- **Controls & Buttons:** `8px` (`0.5rem`) radius for buttons, inputs, and sidebar navigation items.
- **Cards & Code Blocks:** `12px` (`0.75rem`) radius for message cards, diff containers, and tool-call blocks.
- **Composer:** `16px` (`1rem`) radius for the primary prompt composer.
- **Pills & Badges:** Fully rounded (`9999px`) for status chips, mode indicators, and keyboard shortcut badges.

## Components

All interactive icons use **Lucide-style outline icons** with a `1.5px` stroke width, sized at `16px`–`18px` in `#5B6478` (shifting to `#B8963E` or `#14213D` when active).

- **Buttons:**
  - *Primary:* `#14213D` background, `#F5F1E6` text, `8px` radius, `13px`–`14px` medium weight.
  - *Secondary / Ghost:* Transparent or `#FFFFFF` background with `1px solid #E6E0D0` border and `#14213D` text; hover shifts to `#F5F1E6`.
  - *Danger:* `#B03030` text on `#F8E3E1` tint for destructive confirmations.
- **Chips & Mode Pills:** Fully rounded (`9999px`) with `12px` medium text. Selected or highlighted chips use `#FBF3DC` background with `#8A6C22` text. Plan mode indicators use `#E3F1F0` background with `#1F6F6F` text.
- **Lists & Sidebar Rows:** `8px` radius, `8px` vertical padding. Active or selected rows use `#FBF3DC` (Gold tint) with `#14213D` text and a `#B8963E` leading icon.
- **Checkboxes & Radio Buttons:** `1.5px` border in `#8A93A8`, `4px` radius for checkboxes; checked state fills with `#14213D` or `#B8963E` with a crisp `#FFFFFF` indicator.
- **Input Fields & Composer:** `#FFFFFF` surface, `1px solid #E6E0D0` border, `8px` radius (`16px` for the main composer). Focus state applies a `2px` `#B8963E` focus ring.
- **Cards & Diff Blocks:** `#FFFFFF` surface (or `#F7F4EC` for code blocks) with `1px solid #E6E0D0` border and `12px` radius. Diff rows highlight additions in `#E8F3E1` (`#3E7A2A` text/marker) and removals in `#F8E3E1` (`#B03030` text/marker).