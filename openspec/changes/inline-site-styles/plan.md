# Remove blocking stylesheet requests

The public docs waited 2.95 seconds for a stylesheet after the HTML arrived. Trade a larger HTML response for no stylesheet round trips before first paint. Keep fonts and scripts independently cacheable.

## Phase 1 — Static site delivery

- [x] Use Astro's inline stylesheet build for the landing and documentation.
- [x] Check production HTML for external stylesheets and verify the layout and interactions without CSS requests.
