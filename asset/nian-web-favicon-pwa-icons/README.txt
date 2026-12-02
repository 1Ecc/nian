NIAN — Web Favicon & PWA Icon Delivery

FAVICON
- favicon-16x16.png
- favicon-32x32.png
- icon.svg
The favicon artwork follows the board's dark favicon preview: ink background,
off-white arch and amber dot.

PWA STANDARD ICONS
- icon-192.png
- icon-512.png
Light tile: #F7F7F5 background, #0F1012 arch, #E5B65A dot.
- icon-192-dark.png
- icon-512-dark.png
Dark tile: #0F1012 background, #F7F7F5 arch, #E5B65A dot.

PWA MASKABLE ICONS
- icon-192-maskable.png
- icon-512-maskable.png
- icon-192-maskable-dark.png
- icon-512-maskable-dark.png
The logo is scaled to fit inside the centered 80%-diameter safe circle.
The background fills the entire canvas to avoid transparent corners after
launcher-specific masking.

MANIFEST
- site.webmanifest includes the default light standard and maskable icons.
- Dark-theme PNGs are included as optional assets; switch to them only if
  your app/brand implementation has an explicit dark-icon selection strategy.

COLORS
- Ink: #0F1012
- Off-white: #F7F7F5
- Amber: #E5B65A (visual approximation from the supplied design board)

CONSTRUCTION
- Mark geometry follows the supplied 48 × 48 construction grid.
- The dot is 8 units in diameter (16.7% of the 48-unit canvas and 22.2%
  of the 36-unit outer mark width), meeting the board's >= 1/5 mark-width note.
- Standard PWA artwork: 75% canvas width.
- Maskable artwork: 60% canvas width, kept within the central safe circle.
- PNG files are exported at exact pixel dimensions.
