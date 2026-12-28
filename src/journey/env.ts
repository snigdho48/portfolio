import * as THREE from "three";

/**
 * Procedural studio environment (a few emissive teal / white / cyan panels on
 * near-black) baked once with PMREM. Gives glass and metal something to
 * reflect without shipping an HDR file.
 */
export function installEnvironment(gl: THREE.WebGLRenderer, world: THREE.Scene) {
  const pm = new THREE.PMREMGenerator(gl);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#04080a");
  const panel = (color: string, gain: number, w: number, h: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(gain), side: THREE.DoubleSide }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  panel("#77d6ed", 3, 12, 4, -9, 5, 5);
  panel("#fff4de", 8, 9, 3, 7, 9, 6);
  panel("#397ecf", 3, 14, 2.5, 0, -7, -9);
  panel("#ffd9a7", 3, 3, 12, 10, 0, -3);
  panel("#375a81", 2, 24, 7, 0, 11, -11);
  panel("#ffffff", 3, 5, 5, -4, -2, 12);
  const rt = pm.fromScene(scene, 0.035);
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  });
  pm.dispose();
  const previous = world.environment;
  world.environment = rt.texture;
  // With only scene.environment Three uses scene.environmentIntensity.
  // Explicitly bind the shared PMREM where a finish has its own gain.
  const tuned = new Set<THREE.MeshStandardMaterial>();
  world.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    const material = node.material;
    if (material instanceof THREE.MeshStandardMaterial && !material.envMap && material.envMapIntensity !== 1) {
      material.envMap = rt.texture;
      tuned.add(material);
    }
  });
  return () => {
    if (world.environment === rt.texture) world.environment = previous;
    for (const material of tuned) {
      if (material.envMap === rt.texture) material.envMap = null;
    }
    rt.dispose();
  };
}
