# Readmaxxing

Keep local reading data usable without a session. Chat and generated reading artifacts use
server authority. Preserve existing on-disk book data and move shared UI state through
the existing ReactStore.

The normal private reader opens at /books/:id in ReadingShell. The browser determines
EPUB geometry. Preserve reading locations using publication-relative locators through
typography and layout changes. EPUB content lives in a separate iframe.
