# HeireisChat CLI — logo brief and generation prompt

## What we can learn from Claude's mark (principles, not a look to copy)

Claude's logo is a single warm terracotta "spark": a burst of rays radiating from a center, drawn
slightly irregular so it feels hand-made and human rather than machine-perfect. What makes it work:

1. **One idea, one shape.** It is a spark of thought. No letters, no gradients, no detail that
   needs explaining.
2. **Warm, not techy.** A clay/terracotta color instead of the usual AI blue/purple neon. It
   reads as approachable and calm.
3. **Small-size first.** It survives at 16 px (favicon, dock, tab) because it is a solid
   silhouette with generous gaps.
4. **Flat and single-color.** It works in one ink on light, dark, or a colored tile, which makes
   it easy to use everywhere.
5. **Mark and wordmark are separate.** The symbol stands alone; the name is set in a calm,
   well-made typeface beside it.

We keep the principles. We do **not** borrow the spark/starburst shape or terracotta color: our
mark must look clearly different.

## Our current mark (what to improve)

`assets/icon.svg`: a navy rounded tile, a gold halo ellipse, three swept "wing" strokes each side,
and a cream H. Problems: too many parts (halo + 6 wing strokes + H) so it turns to mush below
32 px; the wings read as a sports/insurance crest; the thin strokes disappear on small screens.

The terminal mascot in `src/ui.js` is the halo H in box characters:

```
 ╭─✧─╮
 █▌═══▐█
 █▌   ▐█
```

The new logo should still reduce to something this simple.

---

## Prompt to paste into the image AI

> Design a logo mark for **HeireisChat**, a calm, trustworthy AI coding assistant that runs in
> the terminal (command `h-chat`). Developers will see it in a README, on npm, as a favicon and
> as a desktop app icon.
>
> **Concept:** a capital letter **H** with a small **halo** above it. The H is two upright
> strokes joined by a crossbar; the halo is a thin flat ellipse or open arc floating just above,
> optionally with a tiny four-point sparkle (✧) at its top. The halo suggests a guardian or
> helper; the H is the brand. Nothing else: no wings, no circuit lines, no robot, no chat bubble,
> no brain, no starburst.
>
> **Style:** flat vector, solid fills, geometric but with slightly softened, human corners
> (as if cut from paper). Bold enough to stay legible at 16×16 px. Generous negative space. No
> gradients, no glow, no 3D, no drop shadow, no text inside the mark.
>
> **Color:** primary deep navy `#14213D` and warm gold `#E8C468`, with cream `#F5F1E6` as
> the light ground. Also show a one-color version (navy on cream, and cream on navy).
>
> **Deliver on one sheet:**
> 1. The mark alone on a cream background, large and centered.
> 2. The mark as an app icon inside a navy rounded square (iOS-style squircle).
> 3. The mark at 16, 32 and 64 px to prove it holds up small.
> 4. A horizontal lockup: mark on the left, the word "HeireisChat" on the right in a clean
>    modern sans-serif (like Inter or Geist), medium weight, the "Chat" part slightly lighter.
> 5. A monochrome version.
>
> Produce **6 distinct variations** of the H + halo idea (e.g. halo as a full ring vs open arc;
> crossbar straight vs slightly lifted; uprights square vs rounded; sparkle on vs off) so I can
> pick one. Keep every variation simple enough to redraw with three or four shapes.
> Mood: calm, competent, friendly; closer to a well-designed developer tool than a startup
> mascot. It must not resemble the logos of Anthropic/Claude, OpenAI, GitHub Copilot or Cursor.

### Follow-up prompts once you pick one

- "Take variation N and give me a clean SVG with no more than 5 paths, on a 128×128 grid,
  centered with 12 px padding."
- "Make a 16×16 pixel-hinted version of variation N where every stroke is at least 2 px."
- "Show variation N in a dark terminal window next to the text `h-chat`, to check contrast."

### When you have the final SVG

Drop it into `assets/` (replacing `icon.svg`, `icon-small.svg`, `icon-mono.svg`, `logo.svg`,
`logo-light.svg` and the PNG sizes) and we can redraw the terminal mascot in `src/ui.js` to match.
