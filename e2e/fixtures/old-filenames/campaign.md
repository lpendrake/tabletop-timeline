---
id: ofx1
name: Old Filenames Fixture
description: Event files named before event ids were part of the file name.
---

# Old Filenames Fixture

Test campaign for the event file-name migration. Its event files use the old
`<date>-<title-slug>.md` names, and settings.json is at version 3, so opening it
runs the migration that puts each event's id in its file name.
