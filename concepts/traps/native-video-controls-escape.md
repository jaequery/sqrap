---
type: traps
title: Chrome hides Escape from the page while a video's own controls have focus
description: A document keydown listener never closes the film viewer once focus is inside the native video controls, so openFilm in lib/sqrap.js also uses a CloseWatcher.
---
Once focus is inside the native controls of a `<video controls>` (tabbing to the
volume, the timeline or fullscreen), Chrome sends no keydown to the page, not even
to a capturing listener on `window`. `document.activeElement` is still the video,
so nothing looks wrong, and Escape works right after opening because the video
itself has focus then.

The lightbox's film mode (`openFilm` / `dropFilm` in `lib/sqrap.js`) therefore
pairs the shared Escape handler with a `CloseWatcher`, destroyed on close. Keep
both: Firefox and WebKit deliver Escape normally. For the same reason film mode
does not trap Tab; it makes the page behind `inert`, so Tab can reach the player's
controls.

Test it by tabbing one to three times before pressing Escape, in Chromium.
