# Rebunar Unity Prototype

A separate Unity + C# prototype. The existing Three.js game under `game/` is intentionally untouched.

## First milestone

- Deterministic world layout from a numeric seed.
- Pointy-top hexagonal regions arranged in axial coordinates.
- Region families: mountains, hills, forest, plains, wetland and desert.
- Each region is generated as a mesh with a shared, deterministic boundary-height function. Neighboring regions therefore calculate matching edge heights instead of creating arbitrary height steps.
- A small runtime bootstrap creates a sample world when entering Play Mode.

## Open in Unity

Use **Unity 2022.3 LTS or newer**. Open this `game-unity` folder as a Unity project. Open any empty scene and press Play; `HexWorldBootstrap` creates the demo world automatically.

The first version uses Unity's built-in rendering pipeline to keep dependencies small. It is a technical terrain prototype, not final game art.

## Important platform note about Vista

Vista Personal is a promising optional authoring tool for hex terrain and biomes. However, its current documentation says runtime terrain generation relies on compute shaders and lists Windows/macOS graphics APIs for runtime generation; other runtime platforms, including Android, are not supported. We must not make the Android game depend on Vista runtime generation. We can evaluate Vista for authoring/baking terrain in the Editor, while the game uses our own lightweight deterministic C# region data and mesh pipeline.

Sources:
- https://assetstore.unity.com/packages/tools/terrain/vista-personal-procedural-terrain-generator-with-biomes-297327
- https://docs.pinwheelstud.io/vista/docs/runtime-generation.html
- https://docs.pinwheelstud.io/vista/docs/system-requirements.html

## Architecture direction

1. Keep region layout data separate from rendering.
2. Keep the world seed and axial region coordinates authoritative.
3. Generate matching heights along shared region borders.
4. Add river routing only after terrain boundaries are validated.
5. Add water rendering as a separate layer; visual water shaders do not automatically simulate downhill drainage.
6. For multiplayer, generate the same immutable base world from the server seed, then store player edits separately.

## Current limitations

- Demo radius is intentionally small.
- Region types are assigned by deterministic noise, not by a full climate simulation.
- Meshes are generated at runtime and are not yet optimized for large worlds.
- There is no river simulation, vegetation placement, character, UI, multiplayer or save system yet.
- No Unity Editor build or Android device test has been run from this repository change.
