# Make Tinfra discoverable from search and coding assistants

Document the same project for people and machines. Use the published page, including its examples and API declarations, as the source for Markdown. Do not change the library, add tracking or claim a release.

## Phase 1 — Static site discovery

- [x] Give the landing page and every guide and API page a unique search summary, canonical URL, social preview and structured data.
- [x] Link related tasks, expose examples without JavaScript and publish the sitemap, robots policy, Markdown pages and agent indexes with the static site.
- [x] Build and crawl the site, compare Markdown to rendered examples, inspect mobile and desktop pages and run the repository checks.

The site built 21 pages with a Markdown copy of each docs page (the build fails if a code block is lost), and desktop and mobile layouts were inspected on the preview and in production. `check:specs`, formatting, lint and the CI jobs passed on #156.
