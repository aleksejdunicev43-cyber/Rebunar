using UnityEngine;

namespace Rebunar.World
{
    public sealed class HexWorldBootstrap : MonoBehaviour
    {
        [Header("World generation")]
        [SerializeField] private int seed = 2612026;
        [SerializeField, Range(1, 5)] private int regionRadius = 2;
        [SerializeField, Min(4f)] private float hexSize = 12f;

        private static bool created;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.AfterSceneLoad)]
        private static void CreateDemoIfNeeded()
        {
            if (FindObjectOfType<HexWorldBootstrap>() != null) return;
            var root = new GameObject("Rebunar Hex World Demo");
            root.AddComponent<HexWorldBootstrap>();
        }

        private void Start()
        {
            if (created) return;
            created = true;
            GenerateDemo();
        }

        private void OnDestroy()
        {
            created = false;
        }

        private void GenerateDemo()
        {
            var worldRoot = new GameObject($"HexWorld_Seed_{seed}");
            var regions = HexWorldGenerator.Generate(seed, regionRadius);

            foreach (HexRegionData region in regions)
            {
                var tile = new GameObject($"Region_{region.Q}_{region.R}_{region.Kind}");
                tile.transform.SetParent(worldRoot.transform, false);
                tile.transform.position = HexWorldGenerator.AxialToWorld(region.Q, region.R, hexSize);

                var filter = tile.AddComponent<MeshFilter>();
                var renderer = tile.AddComponent<MeshRenderer>();
                filter.sharedMesh = HexRegionMeshBuilder.Build(region, seed, hexSize);

                var material = new Material(Shader.Find("Standard"));
                material.color = HexRegionStyle.Color(region.Kind);
                renderer.sharedMaterial = material;

                var collider = tile.AddComponent<MeshCollider>();
                collider.sharedMesh = filter.sharedMesh;
            }

            EnsureLighting();
            EnsureCamera(worldRoot.transform.position);
            Debug.Log($"Rebunar: generated {regions.Count} hex regions. Seed={seed}");
        }

        private static void EnsureLighting()
        {
            if (FindObjectOfType<Light>() != null) return;
            var lightObject = new GameObject("World Sun");
            var light = lightObject.AddComponent<Light>();
            light.type = LightType.Directional;
            light.intensity = 1.15f;
            light.transform.rotation = Quaternion.Euler(48f, -32f, 0f);
        }

        private static void EnsureCamera(Vector3 target)
        {
            Camera camera = Camera.main;
            if (camera == null)
            {
                var cameraObject = new GameObject("World Camera");
                camera = cameraObject.AddComponent<Camera>();
                camera.tag = "MainCamera";
            }

            camera.transform.position = target + new Vector3(0f, 78f, -88f);
            camera.transform.LookAt(target);
            camera.fieldOfView = 48f;
            camera.nearClipPlane = 0.1f;
            camera.farClipPlane = 1000f;
        }
    }
}
