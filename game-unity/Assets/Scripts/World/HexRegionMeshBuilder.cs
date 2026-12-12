using System.Collections.Generic;
using UnityEngine;

namespace Rebunar.World
{
    public static class HexRegionMeshBuilder
    {
        private const int EdgeSegments = 8;
        private const int RadialRings = 12;

        public static Mesh Build(HexRegionData region, int worldSeed, float hexSize)
        {
            int perimeterCount = 6 * EdgeSegments;
            var boundary = new Vector3[perimeterCount];

            for (int side = 0; side < 6; side++)
            {
                Vector3 a = Corner(side, hexSize);
                Vector3 b = Corner((side + 1) % 6, hexSize);

                for (int step = 0; step < EdgeSegments; step++)
                {
                    float t = step / (float)EdgeSegments;
                    Vector3 p = Vector3.Lerp(a, b, t);
                    Vector3 world = HexWorldGenerator.AxialToWorld(region.Q, region.R, hexSize) + p;
                    p.y = BoundaryHeight(world.x, world.z, worldSeed);
                    boundary[side * EdgeSegments + step] = p;
                }
            }

            var vertices = new List<Vector3>(1 + RadialRings * perimeterCount);
            var triangles = new List<int>(RadialRings * perimeterCount * 6);
            vertices.Add(new Vector3(0f, region.CenterHeight, 0f));

            for (int ring = 1; ring <= RadialRings; ring++)
            {
                float t = ring / (float)RadialRings;
                float falloff = (1f - t) * (1f - t);

                for (int i = 0; i < perimeterCount; i++)
                {
                    Vector3 edge = boundary[i];
                    float angle = i * Mathf.PI * 2f / perimeterCount;
                    float innerVariation = Mathf.Sin(angle * 3f + worldSeed * 0.013f) * 2.1f
                                         + Mathf.Sin(angle * 7f - worldSeed * 0.007f) * 0.9f;
                    float y = Mathf.Lerp(edge.y, region.CenterHeight, falloff)
                            + innerVariation * t * (1f - t);
                    vertices.Add(new Vector3(Mathf.Lerp(0f, edge.x, t), y,
                                             Mathf.Lerp(0f, edge.z, t)));
                }
            }

            // Center fan.
            int firstRing = 1;
            for (int i = 0; i < perimeterCount; i++)
            {
                int next = (i + 1) % perimeterCount;
                triangles.Add(0);
                triangles.Add(firstRing + i);
                triangles.Add(firstRing + next);
            }

            // Connect concentric rings.
            for (int ring = 1; ring < RadialRings; ring++)
            {
                int innerStart = 1 + (ring - 1) * perimeterCount;
                int outerStart = 1 + ring * perimeterCount;

                for (int i = 0; i < perimeterCount; i++)
                {
                    int next = (i + 1) % perimeterCount;
                    int a = innerStart + i;
                    int b = innerStart + next;
                    int c = outerStart + i;
                    int d = outerStart + next;

                    triangles.Add(a); triangles.Add(c); triangles.Add(b);
                    triangles.Add(b); triangles.Add(c); triangles.Add(d);
                }
            }

            var mesh = new Mesh { name = $"Region_{region.Q}_{region.R}_{region.Kind}" };
            if (vertices.Count > 65000) mesh.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
            mesh.SetVertices(vertices);
            mesh.SetTriangles(triangles, 0);
            mesh.RecalculateNormals();
            mesh.RecalculateBounds();
            return mesh;
        }

        private static Vector3 Corner(int index, float size)
        {
            float angle = Mathf.Deg2Rad * (30f + 60f * index);
            return new Vector3(Mathf.Cos(angle) * size, 0f, Mathf.Sin(angle) * size);
        }

        // Every region evaluates the same world-space point with the same seed,
        // so shared border samples receive exactly the same elevation.
        private static float BoundaryHeight(float x, float z, int seed)
        {
            int ix = Mathf.RoundToInt(x * 100f);
            int iz = Mathf.RoundToInt(z * 100f);
            unchecked
            {
                uint h = (uint)seed;
                h = (h ^ (uint)ix) * 16777619u;
                h = (h ^ (uint)iz) * 16777619u;
                h ^= h >> 13;
                h *= 1274126177u;
                h ^= h >> 16;
                return ((h & 0xFFFFu) / 65535f - 0.5f) * 1.2f;
            }
        }
    }
}
