# Design Archive — ATU Sligo

Self-hosted archive of 3D-scanned (Gaussian splat, SOG) exhibitions and models,
organised into catalogues. Static site — no backend required.

## Structure
    index.html                 Hub landing page
    viewer/                    Shared SuperSplat viewer bundle (see viewer/README.txt)
    architecture/  interior-architecture/  creative-design/  fine-art/
                               Catalogue portals: index.html + projects.json
    models/<catalogue>/        .sog scan files
    posters/<catalogue>/       thumbnails (optional)
    logo.png                   your logo (optional; a monogram shows if absent)

## Deploy
1. Upload the Digital Archive Website/ folder to the library server (root or a sub-path — links are relative).
2. Put the viewer bundle in viewer/ (see viewer/README.txt).
3. Add logo.png at the top level to replace the "ATU" monogram.

## Adding work (per catalogue)
1. Copy the .sog into models/<catalogue>/.
2. Open the catalogue, click Manage archive (or add #admin to the URL).
3. Fill in the student/artist, title, type, year; type just the .sog filename in the
   Model field; drop in a screenshot for the thumbnail. Tick "show full name" only
   with the student's consent — otherwise only first name + initial is published (the full
   name is not written to projects.json, so keep your own consent record).
4. Publish: either use Publish live (commit to a GitHub repo — set it up once under
   "Publish setup") or Export projects.json and upload it into that catalogue's folder.

## Publish live (GitHub) notes
- Works when the site is a GitHub repo (e.g. GitHub Pages). Create a fine-grained
  personal access token scoped to that one repo, with Contents: Read and write.
- The token is stored only in the editor's browser, never in the site files. Use it
  on a trusted machine.
- "File path in repo" is where projects.json sits in the repo, e.g.
  architecture/projects.json (add a leading folder if the archive is in a sub-path).

## Notes
- Serve .sog with a sensible MIME type and HTTP range requests for smooth streaming.
- The light/dark theme choice is shared across the hub and all catalogues.
- Edit the config block at the top of each file to change titles, collection types
  and intro text; edit the hub's CATALOGUES to change the tiles.
- The viewer is SuperSplat Viewer 1.43.2; see viewer/README.txt for how to upgrade it.
- Model types are short names ("Concept", "Site Context"); the pages add the word "model".
- Catalogue pages show one continuous grid; set GROUP_BY_TYPE = true at the top of a
  catalogue's index.html for a headed section per type.
- Large scans can be streamed: a folder in models/<catalogue>/ holding lod-meta.json and its
  chunk folders (made with PlayCanvas splat-transform). Put "<folder>/lod-meta.json" in the
  Model field, e.g. the-mall/lod-meta.json.

## Shared room (a group of headsets on one model)
- viewer/shared.html: open it on every headset (Quest browser) with the same room code.
  The first device to join is the host: open it first on the presenter's laptop or tablet.
  The host picks the model and can turn, scale, raise and reset it for everyone.
- Each VR-ready work with a scan in this archive has a "Shared room" button in its viewer,
  and every catalogue footer links to the room page.
- Lining up in AR, chosen by the host for the whole room:
  - Shared space: needs chrome://flags → "WebXR experiments" → Enabled on every headset.
  - Tape marks: two marks on the floor at least a metre apart. In AR, touch mark A with the
    front of the controller and squeeze the grip, then mark B. The model stands over mark A.
- If the host leaves, the others choose a new host by themselves within about ten seconds.
- Needs internet (PeerJS matchmaking, libraries from CDNs) and Wi-Fi that lets devices reach
  each other. For a closed network run a PeerJS server and add ?peerhost=…&peerport=…&peerpath=…
- Works hosted on superspl.at can't be used in the room; add their .sog files to models/.
- Each headset gets a number and colour from the host (headset 1 orange, 2 blue, …); the
  host's own headset is white. A headset's status line says which it is, before entering AR.

## Wall projectors (show the room on a wall)
- viewer/shared.html?view=wall&room=studio joins the room as a wall view. It never becomes the
  host, and waits if the host isn't there yet. It shows the work's title and author.
- The host's "Wall projectors show" control picks what the wall shows: an overview circling the
  model with a post for each headset in its colour, or the view through one headset's eyes.
- Two projectors side by side: &split=left on one and &split=right on the other make one wide
  picture. Without split, each projector shows the full picture.
- "Start Wall Projectors (Windows).bat" / "(Mac).command" open both projector windows full
  screen. Edit the settings at the top: room code, WIDE or SAME, and each projector's position
  and resolution on the desktop.
- Presenting from one laptop: join as host, then press "Present on this screen". The laptop
  goes full screen with the same picture as the wall (title caption, live headset count, a
  coloured tag and view cone for each headset) and a toolbar that hides after 3 seconds.
  Keys: O overview, P plan view from above, 1–9 look through that headset, arrows turn the
  model, + / − scale it, F full screen, Esc back to the controls. Drag to look around, scroll
  to zoom. The host's view choice also goes to any wall projectors.

## Proposals (beta)
- proposals/index.html: a site scan with students' proposals switched in and out (Existing /
  Proposed), in the browser, in VR at full size, or as a tabletop model in AR.
- proposals/admin.html: the switch that opens the page to visitors (off while in beta), the list
  of proposals, adding a GLB with an automatic placement check, preview and publish (same GitHub
  token as the catalogue admin). Closed, the page can still be opened with proposals/?preview=1.
- Models can be added as GLB, OBJ (choose the .mtl with it to keep colours) or STL. proposals/mesh-import.js
  turns OBJ/STL into a GLB in the borough grid, working out Z up / Y up and metres, mm, cm, ft or inches
  from where the model lands (it must be near a site at a sensible level); the admin can override both.
- Students model on the 3D site kit from Sligo Site Models (also beta) and export GLB without
  moving it, so every proposal is already in the borough grid:
  x = ITM E − 567100.1, y = m OD (Malin Head), z = −(ITM N − 833788.2).
- Sites: each is a scan from models/ with the transform that puts it on that grid. The Mall
  and Sligo Docks were fitted to the Tailte Éireann footprints and the OPW 2 m ground model
  (ground within about 0.26 m and 0.16 m). The docks scan (models/architecture/sligo-docks,
  17 million splats, about 200 MB) streams in levels of detail, so headsets only load what
  they need. A "cleared" scan (existing buildings removed) can be added per site and
  is shown when Proposed is on.
- Shared room (proposals/shared-room.js): several headsets round one tabletop model. Join the
  same room code on each device (or open proposals/?room=crit). The first to join is the host
  (best: the laptop) and chooses the site, proposal, Existing / Proposed, layers, water and sea
  level for everyone; guests' controls are greyed out and their A/B/X buttons do nothing.
  In Tabletop AR the headsets use the Quest browser's shared space (chrome://flags → WebXR
  experiments): the first headset in puts the table 1 m in front of itself, and anyone in AR can
  turn or scale it. "Present on this screen" shows the room full screen for a projector: caption,
  live headset count, a tag and view cone per headset, overview / plan / headset views. Keys: O, P,
  1–9, E existing, Space proposed, ← → proposal, + / − size, F full screen, Esc. Room IDs are
  atu-proposals-<code>, separate from the catalogue's shared room.
- Clearing the site: in Proposed mode the scan is hidden where the model stands (a plan mask of the model,
  splats more than 0.4 m above the model's lowest ground or slab level nearby), so existing buildings, cars and
  trees don't show through it; ground and water around it stay. The Clear site button (and the headset menu)
  turns it off; "clear": false on a proposal in proposals.json turns it off for that proposal.
