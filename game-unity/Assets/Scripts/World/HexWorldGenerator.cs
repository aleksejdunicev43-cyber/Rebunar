using System;
using System.Collections.Generic;
using UnityEngine;

namespace Rebunar.World
{
    [Serializable]
    public sealed class HexRegionData
    {
        public int Q;
        public int R;
        public HexRegionKind Kind;
        public float CenterHeight;

        public HexRegionData(int q, int r, HexRegionKind kind)
        {
            Q = q;
            R = r;
            Kind = kind;
            CenterHeight = HexRegionStyle.CenterHeight(kind);
        }
    }

    public static class HexWorldGenerator
    {
        // Pointy-top axial directions.
        private static readonly Vector2Int[] Directions =
        {
            new Vector2Int(1, 0), new Vector2Int(1, -1),
            new Vector2Int(0, -1), new Vector2Int(-1, 0),
            new Vector2Int(-1, 1), new Vector2Int(0, 1)
        };

        public static List<HexRegionData> Generate(int seed, int radius)
        {
            var result = new List<HexRegionData>();
            float seedX = (seed & 0xFFFF) * 0.00173f;
            float seedY = ((seed >> 16) & 0xFFFF) * 0.00191f;

            for (int q = -radius; q <= radius; q++)
            {
                int rMin = Mathf.Max(-radius, -q - radius);
                int rMax = Mathf.Min(radius, -q + radius);

                for (int r = rMin; r <= rMax; r++)
                {
                    float nx = (q + radius * 2.7f + seedX) * 0.31f;
                    float ny = (r + radius * 2.1f + seedY) * 0.31f;
                    float broad = Mathf.PerlinNoise(nx, ny);
                    float detail = Mathf.PerlinNoise(nx * 2.7f + 19.2f, ny * 2.7f - 7.4f);
                    float value = broad * 0.78f + detail * 0.22f;

                    // Broad noise creates neighboring biome groups rather than a random checkerboard.
                    HexRegionKind kind;
                    if (value > 0.77f) kind = HexRegionKind.Mountains;
                    else if (value > 0.64f) kind = HexRegionKind.Hills;
                    else if (value < 0.25f) kind = HexRegionKind.Wetland;
                    else if (value < 0.34f) kind = HexRegionKind.Desert;
                    else if (value > 0.43f) kind = HexRegionKind.Forest;
                    else kind = HexRegionKind.Plains;

                    result.Add(new HexRegionData(q, r, kind));
                }
            }

            return result;
        }

        public static Vector3 AxialToWorld(int q, int r, float size)
        {
            float x = Mathf.Sqrt(3f) * size * (q + r * 0.5f);
            float z = 1.5f * size * r;
            return new Vector3(x, 0f, z);
        }

        public static Vector2Int[] GetDirections()
        {
            return (Vector2Int[])Directions.Clone();
        }
    }
}
