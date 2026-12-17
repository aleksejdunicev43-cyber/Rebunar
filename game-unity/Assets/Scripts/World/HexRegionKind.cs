using UnityEngine;

namespace Rebunar.World
{
    public enum HexRegionKind
    {
        Plains,
        Forest,
        Hills,
        Mountains,
        Wetland,
        Desert
    }

    public static class HexRegionStyle
    {
        public static float CenterHeight(HexRegionKind kind)
        {
            switch (kind)
            {
                case HexRegionKind.Mountains: return 34f;
                case HexRegionKind.Hills: return 13f;
                case HexRegionKind.Forest: return 5f;
                case HexRegionKind.Wetland: return -2f;
                case HexRegionKind.Desert: return 3f;
                default: return 1f;
            }
        }

        public static Color Color(HexRegionKind kind)
        {
            switch (kind)
            {
                case HexRegionKind.Mountains: return new Color(0.39f, 0.43f, 0.45f);
                case HexRegionKind.Hills: return new Color(0.47f, 0.48f, 0.29f);
                case HexRegionKind.Forest: return new Color(0.17f, 0.34f, 0.20f);
                case HexRegionKind.Wetland: return new Color(0.30f, 0.40f, 0.31f);
                case HexRegionKind.Desert: return new Color(0.67f, 0.53f, 0.31f);
                default: return new Color(0.48f, 0.58f, 0.31f);
            }
        }
    }
}
