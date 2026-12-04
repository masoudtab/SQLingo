SQLingo — how to open
=====================

The easiest option
------------------
Open SQLingo-offline.html in any modern browser.
It is a single file: the styles, the app, and all 45 levels are embedded.
You can send just this file to someone else.

The folder version
------------------
Open index.html in Chrome, Edge, or Firefox.
Keep the whole folder together. index.html needs:

  styles.css
  app.js
  data/manifest.js
  data/level-01.js ... level-45.js

Do not move index.html away from the data folder, and do not open it from
inside a zip viewer. Extract the folder first.

Safari on macOS
---------------
Safari can block local script files opened from file://.
Use SQLingo-offline.html instead. It loads no separate local files.

If the page is blank
--------------------
- Make sure JavaScript is enabled.
- Extract the zip fully before opening.
- Try Chrome, Edge, or Firefox.
- Try SQLingo-offline.html, which has no external dependencies.
- If you still have trouble, serve the folder with any static web server and
  open it through http://localhost.

No account, no network connection, and no installation are required.
