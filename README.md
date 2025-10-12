# Paleograph – Field Data Visualisation

![Dataset overview with imported mesh](https://raw.githubusercontent.com/DFin/palaeograph/main/assets/screenshot-1.png)

Paleograph is a browser-based 3D viewer built for archaeologists who need to explore excavation datasets without leaving the trench. It accepts CSV exports that contain stratigraphic layers, find categories and spatial coordinates, then renders each find as an interactive object in a Three.js scene. The interface runs entirely on a static host, so all analysis stays on the workstation that serves the files.


## Use Cases

- Rapid inspection of context sheets or trench notebooks exported as CSV.
- Comparing finds across stratigraphic layers to identify depositional patterns.
- Highlighting artefact categories (bone, lithic, ceramic, etc.) using custom geometry and colour schemes.
- Filtering layers for presentation or field discussion.
- Export currently viewed or all datapoints as colored ply pointcloud for external usage in Meshlab or a CAD application

## Key Features

- **Completely local** No data is uploaed. The whole program runs locally in your browser. 
- **Inline CSV upload** (drag & drop or file picker) with automatic header detection.
- **Axis mapping** for East, North and Elevation columns, honouring geospatial orientations (no coordinate normalisation).
- **Colour modes:** toggle between category-based styling and layer-based styling, each with editable palettes and geometry.
- **Stratigraphy filters** to show/hide layers without resetting the camera.
- **Camera presets** (top, front, side, free) plus orthographic/perspective switchers that preserve your chosen viewpoint.
- **Scalable visuals:** point and label size sliders with adjustable ranges 
- **Meter-based ground grid** and bounding-box labels that track the visible dataset.

## Screenshots

![screenshot 1](https://raw.githubusercontent.com/DFin/palaeograph/main/assets/screenshot-1.png)

![screenshot 2](https://raw.githubusercontent.com/DFin/palaeograph/main/assets/screenshot-2.png)

![screenshot 3](https://raw.githubusercontent.com/DFin/palaeograph/main/assets/screenshot-3.png)


## Workflow

1. Serve or open `index.html` in a modern browser (Chrome, Edge, Firefox, Safari).
2. Drop a CSV file onto the interface.
3. Map columns for East (X), North (Y), Elevation (Z), Category and Layer.
4. Adjust styling:
   - In **Categories** mode, toggle visibility, assign shapes/colours per artefact type.
   - Switch to **Layers** mode to style by stratigraphic horizon instead.
5. Use the layer checklist to isolate horizons while the camera stays fixed.
6. Tune point/label scales using the sliders or expand their range with the min/max inputs.
7. Jump between camera presets or stay in free orbiting mode to explore the dataset.

## CSV Expectations

- Must include numeric columns for East, North and Elevation. Headers named `X`, `Y`, `Z` are auto-selected; otherwise choose them manually.
- Category and Layer columns may be textual or numeric. Unique values are detected automatically.
- Empty rows are ignored. Non-numeric coordinate cells are skipped.

## Local Deployment

Because Lithograph is a static application, the simplest way to run it locally is to start a small HTTP server in this directory:

```bash
python3 -m http.server 5173
```

Then open `http://localhost:5173/` in your browser. No build step is required; everything is bundled in `index.html`, `src/main.js`, and linked assets.

### Recommended Tooling

While not mandatory, using a static server gives you:

- Correct handling of local CSV file paths in the browser sandbox.
- Easy reloads when editing the UI or scene logic.
- Optional HTTPS if you proxy through `mkcert`, nginx, or Caddy for field tablets.

## Directory Quick Reference

| Path | Purpose |
| ---- | ------- |
| `index.html` | Entry point that wires the overlay UI to the Three.js scene. |
| `src/main.js` | CSV parsing, UI state management, colour logic, camera controls. |
| `src/sceneManager.js` | Three.js scene setup, geometry generation, grid/label rendering. |
| `src/style.css` | Overlay layout, sliders, buttons and typography. |

## Field Notes

- Axis orientation matches customary archaeological mapping: East → X, North → Y, Elevation → Z (Up). North is rendered along negative Z to respect right-handed camera space.
- Layer visibility toggles only affect draw calls; camera and colour settings persist so you can flip between horizons quickly.
- Switching from preset views back to **Free** unlocks the current vantage without snapping to a new position.
- Data never leaves the browser, so you can run Lithograph on an offline laptop or field server without exposing sensitive site coordinates.

---

This README is intentionally focused on the local deployment that powers the server at `/home/paleograph`. The file is ignored by Git so documentation can evolve on-site without leaking operational details to other environments.
