# FLUX — Design system v1.1

Industrial Minimalism × Engineering Blueprint. Monochrome base, sparse signal orange. This supersedes teal and plain-gradient hero concepts.

| Token | Dark | Light (proposed) |
|---|---|---|
| background | #09090B | #FAFAFA |
| surface | #141416 | #FFFFFF |
| elevated | #18181B | #F4F4F5 |
| border | #27272A | #D4D4D8 |
| foreground | #FAFAFA | #09090B |
| secondary | #A1A1AA | #52525B |
| muted | #71717A | #52525B |
| brand | #FF6326 | #FF6326 |
| accent-text | #FF9B70 | #A6380C |
| accent-foreground | #09090B | #09090B |
| secondary-accent | #FFB84D | #FFB84D |
| success | #22C55E | #166534 |
| warning | #EAB308 | #854D0E |
| destructive | #EF4444 | #B91C1C |

Use muted tokens for nonessential decoration only when contrast is insufficient; normal body text should meet 4.5:1. Verify actual rendered contrast, including dark status text, disabled states and focus indicators. Never rely on color alone for device status. Use semantic variables, not repeated hardcoded values. Font families: Space Grotesk for selected marketing headlines, Geist for UI, Geist Mono for code/values. Use supported font loading or system fallbacks; no font files included. 4/8px spacing, 6–8px radii, 150–200ms subtle transitions, 360px+ responsive layouts. Respect reduced motion. Avoid excessive glass, pills, shadows and glow. Thermal gradients reserved for brand artwork; landing hero uses precise circuit diagrams, grid/dot details and localized signals. Dashboard is flat, legible and compact.

## Brand assets

Assets are vector traces of the previously generated FLUX logo concept, not the uploaded third-party reference. Use white horizontal lockup on dark surfaces, black on light, orange sparingly. Symbol-only for favicon, icon and collapsed sidebar. SVGs are self-contained paths, no external fonts. The thermal poster is marketing artwork, not a navbar logo or app icon. Preserve proportions, don't stretch, rotate, recolor randomly or add trademark marks. Suggested clear space at least 1/4 symbol height. Use accessible alt text for meaningful logos and empty alt when repeated beside brand text. Trademark/name clearance has not been performed.

Use `flux-horizontal-white.svg` / `flux-horizontal-black.svg` for navigation, `flux-symbol-white.svg` / `flux-symbol-black.svg` for small UI. Use `favicon.svg` and `favicon.ico` for browser icons; `favicon-180.png` for Apple touch icon; `flux-pwa-192.png` and `flux-pwa-512.png` for manifest (opaque and safe-zone padding). Actual PWA implementation is later scope. Use the supplied files directly; do not generate a new logo unless explicitly requested.
