# Game prototype — world foundation

This folder is an independent prototype inside the Rebunar repository. It does not participate in the Rebunar website or Android build.

## Run locally
Open `index.html` through a local static web server. The page imports Three.js and OrbitControls from a CDN, so an internet connection is required.

For a quick browser preview, use a static host (GitHub Pages can be configured later). Opening the HTML file directly from GitHub's code viewer will show source, not run the 3D scene.

## Current prototype
- One logical hex tile, radius 300 m (matching the first Claude mock-up).
- Naturalistic terrain represented by a continuous mesh, not hex-shaped terrain features.
- A river crosses the tile and continues toward its edges.
- A raised, broad spawn hill with multiple marked spawn positions.
- A simple cave entrance on a slope.
- Six neighboring hex outlines as map context.
- Touch-friendly camera controls: drag to orbit, pinch to zoom, two-finger pan.

## Important
This is a visual blockout, not the final world simulation or multiplayer server. Spawn markers are illustrative only; they do not prove how many players a server can support. Performance and player capacity require separate profiling and network architecture.

## Preview
The GitHub Pages preview is published from this `game/` directory by the `Game prototype preview` workflow.
