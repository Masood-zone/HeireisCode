---
name: frontend-design
description: Use when building, restyling or reviewing any web page, landing page, dashboard or UI component (HTML/CSS, React, Vue, Tailwind). Gives a design process and a quality checklist so pages look intentional, not generic.
---

# Frontend design

## 1. Decide before you code
- Who is the page for and what is the ONE action it should lead to? Put that action above the fold.
- Pick a direction in one sentence (e.g. "calm, editorial, lots of white space" or "dense, technical, dark"). Every later choice should follow it.
- Choose a type pair: one display face for headings, one readable face for body (system stack is fine: `ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`).
- Choose a palette: 1 brand colour, 1 accent, neutrals (5-7 steps from near-white to near-black). Define them once as CSS variables.
  If the user gave no colours, read `palettes.md` in this skill's folder and start from the closest one.

## 2. Layout rules
- Use a spacing scale (4, 8, 12, 16, 24, 32, 48, 64, 96 px) and nothing else.
- Max content width 1100-1280px; body text 60-75 characters per line.
- Use CSS grid / flexbox; no fixed pixel heights on text containers.
- Mobile first: design at 375px wide, then add `@media (min-width: 768px)` and `(min-width: 1024px)`.
- Visual hierarchy: one H1 per page; heading sizes on a ratio (e.g. 1.25×); body 16-18px, line-height 1.5-1.7.

## 3. Components
- Buttons: clear primary vs secondary styles, min 44×44px touch target, visible `:hover`, `:focus-visible`, `:active`, `:disabled` states.
- Forms: every input has a `<label>`; show errors next to the field in text, not colour alone.
- Images: always `alt`, `width`/`height` (prevents layout shift), `loading="lazy"` below the fold.
- Cards: consistent padding, radius and shadow across the page.

## 4. Accessibility (must pass)
- Text contrast ≥ 4.5:1 (≥ 3:1 for large text). Check brand colours on their backgrounds.
- Semantic HTML: `header`, `nav`, `main`, `section`, `footer`, real `<button>` for actions, `<a>` for navigation.
- Keyboard: everything reachable with Tab in a sensible order; focus is visible.
- Respect `prefers-reduced-motion` for animations.

## 5. Polish
- Subtle transitions (150-250ms, ease-out) on interactive elements only.
- Consistent icon set and stroke width.
- Real-looking copy instead of lorem ipsum when you can infer the content.
- Favicon and `<title>`/`<meta name="description">` set.

## Checklist before finishing
- [ ] Every file referenced (CSS, JS, images) exists.
- [ ] Looks right at 375px, 768px and 1280px widths (reason through the CSS if you can't view it).
- [ ] No horizontal scroll on mobile.
- [ ] Contrast, labels, alt text and focus states done.
- [ ] Colours, spacing and fonts come from the variables, not one-off values.
