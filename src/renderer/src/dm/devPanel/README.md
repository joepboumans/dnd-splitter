# Dev panel (prototype, #348)

`npm run dev`, then **F9**. Changes Theme colours, fonts, corner radii, spacing, text size and shadows while the app
runs, switches layout variants, and copies the values out. Nothing is saved to the app's settings; the look survives a
reload, not a restart. Throwaway: this branch is never merged (a build leaves the panel out, but not `look.ts` and a font).

**Layout variants.** In the component whose layout varies:

```tsx
const panels = useVariant('Side panels', ['Docked', 'Floating']) // the first is today's
```

Render on `panels`, or, for a CSS-only variant, select on the attribute it puts on `<html>`:
`[data-side-panels='Floating'] .sidebar { … }`. `App.tsx` and `example.css` hold that example; replace it.

**Not covered.** Anything drawn on the Map's canvas or the Player Screen, colours, sizes and heights written as fixed
values (margins, `height: 22px`, meaning colours), and inline styles.

Fonts: Commissioner, Space Grotesk and Space Mono, under the SIL Open Font License (`fonts/OFL-*.txt`).
