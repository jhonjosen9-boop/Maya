import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Box, ChevronDown, ChevronUp, RotateCcw } from 'lucide-react';

type SceneModelId = 'satellite' | 'reactor' | 'rover';

interface InspectedPart {
  name: string;
  role: string;
}

interface ExplodablePart {
  mesh: THREE.Object3D;
  restPos: THREE.Vector3;
  explodeDir: THREE.Vector3;
}

function buildCompositeModel(modelId: SceneModelId): {
  group: THREE.Group;
  parts: ExplodablePart[];
} {
  const group = new THREE.Group();
  const parts: ExplodablePart[] = [];

  const registerPart = (
    mesh: THREE.Object3D,
    name: string,
    role: string,
    explodeDir: THREE.Vector3
  ) => {
    mesh.userData.partName = name;
    mesh.userData.partRole = role;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    parts.push({
      mesh,
      restPos: mesh.position.clone(),
      explodeDir,
    });
  };

  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0xbac6d4,
    metalness: 0.78,
    roughness: 0.28,
  });
  const darkSlateMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    metalness: 0.65,
    roughness: 0.42,
  });
  const goldFoilMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    metalness: 0.85,
    roughness: 0.22,
  });
  const cyanGlowMat = new THREE.MeshStandardMaterial({
    color: 0x22d3ee,
    emissive: 0x0891b2,
    emissiveIntensity: 1.4,
    roughness: 0.15,
    metalness: 0.2,
  });
  const solarMat = new THREE.MeshStandardMaterial({
    color: 0x0f2744,
    metalness: 0.5,
    roughness: 0.18,
  });

  if (modelId === 'satellite') {
    const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.0, 6), goldFoilMat);
    bus.position.set(0, 0, 0);
    registerPart(bus, 'Avionics Hex Bus', 'Primary thermal-shielded spacecraft bus', new THREE.Vector3(0, 0, 0));

    const dish = new THREE.Mesh(
      new THREE.SphereGeometry(0.65, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.38),
      alloyMat
    );
    dish.position.set(0, 0.82, 0);
    dish.rotation.x = Math.PI;
    registerPart(dish, 'Ka-Band Parabolic Dish', 'High-gain deep-space downlink reflector', new THREE.Vector3(0, 0.9, 0));

    const feedHorn = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 0.45, 12), darkSlateMat);
    feedHorn.position.set(0, 0.72, 0);
    registerPart(feedHorn, 'Feed Horn Assembly', 'Sub-reflector RF transceiver feed', new THREE.Vector3(0, 0.55, 0));

    const leftWing = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.04, 0.62), solarMat);
    leftWing.position.set(-1.38, 0, 0);
    registerPart(leftWing, 'Port Solar Array', 'Photovoltaic wing generating 1.4 kW', new THREE.Vector3(-1.1, 0, 0));

    const rightWing = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.04, 0.62), solarMat);
    rightWing.position.set(1.38, 0, 0);
    registerPart(rightWing, 'Starboard Solar Array', 'Redundant photovoltaic power wing', new THREE.Vector3(1.1, 0, 0));

    const thruster = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.28, 0.38, 18), darkSlateMat);
    thruster.position.set(0, -0.68, 0);
    registerPart(thruster, 'Hall-Effect Thruster', 'Xenon ion station-keeping engine', new THREE.Vector3(0, -0.8, 0));

    const plasmaRing = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 12, 24), cyanGlowMat);
    plasmaRing.rotation.x = Math.PI / 2;
    plasmaRing.position.set(0, -0.86, 0);
    registerPart(plasmaRing, 'Ion Exhaust Halo', 'Magnetic ionization discharge ring', new THREE.Vector3(0, -1.1, 0));

    const optic = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.28, 16), cyanGlowMat);
    optic.rotation.x = Math.PI / 2;
    optic.position.set(0, 0.15, 0.62);
    registerPart(optic, 'Star Tracker Optic', 'Precision celestial attitude sensor', new THREE.Vector3(0, 0.2, 0.8));
  } else if (modelId === 'reactor') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.2, 0.22, 8), darkSlateMat);
    base.position.set(0, -0.78, 0);
    registerPart(base, 'Cryo Isolation Plinth', 'Vibration-damped magnetic base', new THREE.Vector3(0, -0.7, 0));

    const core = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), cyanGlowMat);
    core.position.set(0, 0.05, 0);
    registerPart(core, 'Quantum Plasma Core', 'Coherent magnetic confinement chamber', new THREE.Vector3(0, 0, 0));

    const ringA = new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.075, 16, 40), alloyMat);
    ringA.rotation.x = Math.PI * 0.35;
    ringA.position.set(0, 0.05, 0);
    registerPart(ringA, 'Primary Gimbal Stator', 'Superconducting field stabilization ring', new THREE.Vector3(0.55, 0.35, 0));

    const ringB = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.06, 16, 40), goldFoilMat);
    ringB.rotation.y = Math.PI * 0.35;
    ringB.position.set(0, 0.05, 0);
    registerPart(ringB, 'Flux Harmonics Coil', 'Secondary phase-lock induction coil', new THREE.Vector3(-0.55, 0.35, 0));

    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.05, 0.26), darkSlateMat);
      fin.position.set(Math.cos(ang) * 0.95, 0.02, Math.sin(ang) * 0.95);
      fin.rotation.y = -ang;
      registerPart(
        fin,
        `Thermal Radiator Fin #${i + 1}`,
        'Liquid-helium heat exchanger pylon',
        new THREE.Vector3(Math.cos(ang) * 0.85, 0, Math.sin(ang) * 0.85)
      );
    }

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.72, 0.25, 8), alloyMat);
    cap.position.set(0, 0.84, 0);
    registerPart(cap, 'Injector Crown', 'Top-mounted deuterium feed manifold', new THREE.Vector3(0, 0.85, 0));
  } else {
    // Autonomous Recon Rover
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.28, 1.5), goldFoilMat);
    chassis.position.set(0, 0, 0);
    registerPart(chassis, 'Warm Electronics Box', 'Insulated avionics and AI compute chassis', new THREE.Vector3(0, 0.2, 0));

    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 1.56), alloyMat);
    deck.position.set(0, 0.17, 0);
    registerPart(deck, 'Structural Payload Deck', 'Carbon-titanium upper mounting frame', new THREE.Vector3(0, 0.55, 0));

    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.75, 12), darkSlateMat);
    mast.position.set(0, 0.56, 0.45);
    registerPart(mast, 'Sensor Mast', 'Telescopic remote-sensing gimbal post', new THREE.Vector3(0, 0.7, 0.4));

    const camHead = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.2), alloyMat);
    camHead.position.set(0, 0.96, 0.45);
    registerPart(camHead, 'Stereo MastCam Head', 'Dual optical + LiDAR navigation array', new THREE.Vector3(0, 0.95, 0.5));

    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 12), cyanGlowMat);
    lens.rotation.x = Math.PI / 2;
    lens.position.set(0, 0.96, 0.56);
    registerPart(lens, 'NavCam Optics', 'Active low-light stereo rangefinder', new THREE.Vector3(0, 0.95, 0.8));

    const rtg = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.48, 8), darkSlateMat);
    rtg.rotation.x = -0.35;
    rtg.position.set(0, 0.3, -0.82);
    registerPart(rtg, 'MMRTG Power Core', 'Multi-mission radioisotope power unit', new THREE.Vector3(0, 0.35, -0.9));

    const wheelCoords: [number, number][] = [
      [-0.72, 0.55],
      [0.72, 0.55],
      [-0.72, 0],
      [0.72, 0],
      [-0.72, -0.55],
      [0.72, -0.55],
    ];
    wheelCoords.forEach(([wx, wz], idx) => {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.16, 18), darkSlateMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, -0.25, wz);
      registerPart(
        wheel,
        `Rocker-Bogie Wheel #${idx + 1}`,
        'All-terrain titanium cleat drive wheel',
        new THREE.Vector3(Math.sign(wx) * 0.75, -0.35, Math.sign(wz) * 0.25)
      );
    });
  }

  return { group, parts };
}

export function ThreeSceneStudio() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [activeModel, setActiveModel] = useState<SceneModelId>('satellite');
  const [explodeFactor, setExplodeFactor] = useState(0);
  const [autoRotate, setAutoRotate] = useState(true);
  const [inspected, setInspected] = useState<InspectedPart | null>(null);
  const [hudExpanded, setHudExpanded] = useState(true);
  const [webglError, setWebglError] = useState('');

  const explodeRef = useRef(explodeFactor);
  const autoRotateRef = useRef(autoRotate);
  const resetCamRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    explodeRef.current = explodeFactor;
  }, [explodeFactor]);
  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL context could not be initialized on this device.');
      return;
    }

    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const gpuStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    const isSoftwareGl = /SwiftShader|llvmpipe|Software/i.test(gpuStr);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isSoftwareGl ? 1 : 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 420);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060b13);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.72;

    const camera = new THREE.PerspectiveCamera(
      44,
      (container.clientWidth || 640) / (container.clientHeight || 420),
      0.1,
      50
    );
    camera.position.set(3.2, 2.1, 3.6);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 1.8;
    controls.maxDistance = 9;
    controls.target.set(0, 0.05, 0);
    controls.update();

    resetCamRef.current = () => {
      camera.position.set(3.2, 2.1, 3.6);
      controls.target.set(0, 0.05, 0);
      controls.update();
    };

    // Lighting: balanced key + cool hemi + rim fill
    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.2);
    keyLight.position.set(4, 6, 4);
    keyLight.castShadow = !isSoftwareGl;
    scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(0x7dd3fc, 0x0f172a, 0.6);
    scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.9);
    rimLight.position.set(-4, 2, -4);
    scene.add(rimLight);

    // Grounded grid & subtle contact plane
    const grid = new THREE.GridHelper(10, 20, 0x164e63, 0x0b1929);
    grid.position.y = -1.1;
    scene.add(grid);

    const { group, parts } = buildCompositeModel(activeModel);
    scene.add(group);

    // Raycast click to inspect parts
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let activeSelectedMesh: THREE.Mesh | null = null;
    let pointerDownPos = { x: 0, y: 0 };

    const clearHighlight = () => {
      if (activeSelectedMesh && activeSelectedMesh.material instanceof THREE.MeshStandardMaterial) {
        if (activeSelectedMesh.userData.origEmissiveHex !== undefined) {
          activeSelectedMesh.material.emissive.setHex(activeSelectedMesh.userData.origEmissiveHex);
        }
      }
      activeSelectedMesh = null;
    };

    const onPointerDown = (ev: PointerEvent) => {
      pointerDownPos = { x: ev.clientX, y: ev.clientY };
    };

    const onPointerUp = (ev: PointerEvent) => {
      const dist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
      if (dist > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(group.children, false);
      clearHighlight();
      if (hits.length > 0 && hits[0].object instanceof THREE.Mesh) {
        const hitMesh = hits[0].object;
        if (hitMesh.material instanceof THREE.MeshStandardMaterial) {
          hitMesh.material = hitMesh.material.clone();
          hitMesh.userData.origEmissiveHex = hitMesh.material.emissive.getHex();
          hitMesh.material.emissive.setHex(0x0ea5e9);
        }
        activeSelectedMesh = hitMesh;
        setInspected({
          name: String(hitMesh.userData.partName || 'Assembly Component'),
          role: String(hitMesh.userData.partRole || ''),
        });
      } else {
        setInspected(null);
      }
      requestRender();
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    let rafId = 0;
    let currentExplode = explodeRef.current;
    let lastTime = performance.now();
    let renderNeeded = true;

    const requestRender = () => {
      renderNeeded = true;
    };
    controls.addEventListener('change', requestRender);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(200, Math.floor(entry.contentRect.width));
        const h = Math.max(200, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        requestRender();
      }
    });
    resizeObserver.observe(container);

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const targetExplode = explodeRef.current;
      const explodeDelta = Math.abs(targetExplode - currentExplode);
      if (explodeDelta > 0.001) {
        currentExplode = THREE.MathUtils.damp(currentExplode, targetExplode, 8, dt);
        parts.forEach((p) => {
          p.mesh.position.copy(p.restPos).addScaledVector(p.explodeDir, currentExplode);
        });
        renderNeeded = true;
      }

      if (autoRotateRef.current && !isSoftwareGl) {
        group.rotation.y += dt * 0.35;
        renderNeeded = true;
      }

      controls.update();

      if (!isSoftwareGl || renderNeeded) {
        renderer.render(scene, camera);
        renderNeeded = false;
      }
    };
    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('change', requestRender);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [activeModel]);

  return (
    <div className="relative w-full h-full min-h-[380px] rounded-xl overflow-hidden border border-white/10 bg-[#060b13]">
      {webglError ? (
        <div className="w-full h-full flex items-center justify-center text-xs text-rose-300 p-6">
          {webglError}
        </div>
      ) : (
        <div ref={mountRef} className="w-full h-full" />
      )}

      {/* Selected part tooltip (solid background, zero backdrop-filter over WebGL) */}
      {inspected && (
        <div className="absolute top-3 left-3 max-w-xs rounded-lg bg-[#09121e] border border-cyan-400/40 px-3 py-2 shadow-xl">
          <div className="text-[11px] font-mono text-cyan-300 font-semibold">{inspected.name}</div>
          <div className="text-[11px] text-slate-300 mt-0.5">{inspected.role}</div>
        </div>
      )}

      {/* Compact Collapsible Bottom Dock (solid rgba background) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[94%] bg-[#09111c] border border-cyan-500/30 rounded-xl px-3 py-2 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <Box className="w-3.5 h-3.5 text-cyan-400" />
            {(
              [
                { id: 'satellite', label: 'Orbital Satellite' },
                { id: 'reactor', label: 'Quantum Reactor' },
                { id: 'rover', label: 'Recon Rover' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setInspected(null);
                  setActiveModel(m.id);
                }}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  activeModel === m.id
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setHudExpanded((v) => !v)}
            className="p-1 text-slate-400 hover:text-white"
            title={hudExpanded ? 'Minimize controls' : 'Expand controls'}
          >
            {hudExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
        </div>

        {hudExpanded && (
          <div className="mt-2 pt-2 border-t border-white/10 flex flex-wrap items-center gap-4 text-[11px] text-slate-300">
            <label className="flex items-center gap-2">
              <span className="font-mono text-slate-400">Explode</span>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={explodeFactor}
                onChange={(e) => setExplodeFactor(Number(e.target.value))}
                className="w-24 accent-cyan-400"
              />
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={autoRotate}
                onChange={(e) => setAutoRotate(e.target.checked)}
                className="w-3.5 h-3.5 accent-cyan-400"
              />
              <span>Orbit Spin</span>
            </label>

            <button
              type="button"
              onClick={() => resetCamRef.current?.()}
              className="px-2 py-1 rounded bg-white/[0.06] hover:bg-white/[0.12] flex items-center gap-1 text-[11px]"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset View</span>
            </button>

            <span className="text-[10px] text-slate-500 font-mono">
              Drag to orbit · Scroll to zoom · Click any part to inspect
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
