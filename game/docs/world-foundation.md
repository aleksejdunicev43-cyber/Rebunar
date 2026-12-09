# World foundation — decisions

## Core map model
- The world is organized as a hexagonal logical grid.
- A hex is a territory/data unit, not a shape constraint for nature.
- Rivers, hills, forests, caves and future roads may cross hex boundaries naturally.
- The visible landscape should read as one continuous world; hex boundaries are a map/ownership overlay, not walls or seams.

## First test tile
- Hex radius: 300 m for the first blockout, matching the prototype shown by Claude. This is provisional and can be changed after scale testing.
- No prebuilt town or houses. Players build and expand the settlement themselves.
- A broad raised hill provides the shared starting area.
- Spawn positions are distributed over the hilltop instead of stacking every player at one coordinate.
- A river crosses the tile and continues into neighboring tiles.
- A cave entrance is part of a natural slope.

## Technical separation
1. Logical hex data: ownership, resources, region identity, construction permissions.
2. Terrain data: continuous elevation and surface geometry.
3. Simulation: players, buildings, water and world changes.
4. Rendering: only the detail needed near the camera.

The prototype currently demonstrates only the terrain/rendering layer and simple visual markers. It does not yet implement persistent terrain edits, player networking, or server capacity.
