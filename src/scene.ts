import * as THREE from "three";
import type { GameState, TrafficCar } from "./logic";
import { LANES } from "./logic";

const CAR_COLORS = [0x2f6bff, 0xf5c542, 0x22c55e, 0x9aa8bd, 0xa855f7, 0xf97316];
const BASE_FOV = 62;
const DASH_SPACING = 20;
const DASH_COUNT = 32;
const SCROLL_SPAN = DASH_SPACING * DASH_COUNT;

function makeGlowTexture(inner: string, outer: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  gradient.addColorStop(0, inner);
  gradient.addColorStop(0.45, outer);
  gradient.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeWindowTexture(base: string, windowColors: string[], seed: number): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const cols = 6;
  const rows = 14;
  let s = seed;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = 8 + c * 19.5;
      const y = 10 + r * 17.4;
      const lit = rand() > 0.42;
      ctx.fillStyle = lit ? windowColors[Math.floor(rand() * windowColors.length)] : "#0c1424";
      ctx.globalAlpha = lit ? 0.55 + rand() * 0.45 : 0.85;
      ctx.fillRect(x, y, 11, 10);
    }
  }
  ctx.globalAlpha = 1;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function box(w: number, h: number, d: number, material: THREE.Material): THREE.Mesh {
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
}

function standard(color: number, opts: Partial<THREE.MeshStandardMaterialParameters> = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.35, ...opts });
}

function neon(color: number, opacity = 1): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, toneMapped: false });
}

interface SmokeParticle {
  sprite: THREE.Sprite;
  material: THREE.SpriteMaterial;
  life: number;
  maxLife: number;
  vx: number;
  vy: number;
  vz: number;
  baseScale: number;
}

interface CarRig {
  group: THREE.Group;
  body: THREE.Mesh;
  tail: THREE.Mesh;
  flames: THREE.Group;
  brakeMat: THREE.MeshBasicMaterial;
  paint: THREE.MeshStandardMaterial;
  glowMat?: THREE.MeshBasicMaterial;
}

function buildCar(bodyColor: number, options: { player?: boolean; rival?: boolean; glowTexture?: THREE.CanvasTexture } = {}): CarRig {
  const group = new THREE.Group();
  const paint = standard(bodyColor, { metalness: 0.72, roughness: 0.24, emissive: bodyColor, emissiveIntensity: 0.12 });
  const dark = standard(0x0b0f18, { metalness: 0.4, roughness: 0.6 });
  const glass = standard(0x07111f, { metalness: 0.85, roughness: 0.12, emissive: 0x1f4f7a, emissiveIntensity: 0.4 });

  const chassis = box(2.0, 0.5, 4.4, paint);
  chassis.position.y = 0.62;
  group.add(chassis);

  const nose = box(1.82, 0.22, 1.25, paint);
  nose.position.set(0, 0.9, -1.78);
  group.add(nose);

  const cabin = box(1.5, 0.45, 1.85, glass);
  cabin.position.set(0, 1.08, -0.05);
  group.add(cabin);

  const roof = box(1.36, 0.09, 1.3, paint);
  roof.position.set(0, 1.34, 0.02);
  group.add(roof);

  // A white racing stripe on the player's car.
  if (options.player) {
    for (const x of [-0.28, 0.28]) {
      const stripe = box(0.16, 0.02, 4.3, new THREE.MeshBasicMaterial({ color: 0xf5f7ff }));
      stripe.position.set(x, 0.885, 0);
      group.add(stripe);
    }
  }

  // Wheels (cylinders lying on their side).
  const tire = standard(0x090b10, { roughness: 0.9, metalness: 0.1 });
  const rim = standard(options.player ? 0x7df9ff : 0x8a94a6, { metalness: 0.9, roughness: 0.25, emissive: options.player ? 0x1aa7b8 : 0x000000, emissiveIntensity: 0.6 });
  const wheelGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.34, 16);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.35, 10);
  for (const x of [-1.02, 1.02]) {
    for (const z of [-1.35, 1.38]) {
      const wheel = new THREE.Mesh(wheelGeo, tire);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.4, z);
      group.add(wheel);
      const hub = new THREE.Mesh(rimGeo, rim);
      hub.rotation.z = Math.PI / 2;
      hub.position.set(x, 0.4, z);
      group.add(hub);
    }
  }

  const headMat = neon(0xd9f4ff);
  for (const x of [-0.68, 0.68]) {
    const head = box(0.42, 0.14, 0.06, headMat);
    head.position.set(x, 0.86, -2.22);
    group.add(head);
  }

  // Rear light bar: brighter while braking (controlled by the player's input).
  const brakeMat = neon(options.player ? 0xff2d55 : 0xff3b3b);
  const tail = box(1.65, 0.13, 0.06, brakeMat);
  tail.position.set(0, 0.86, 2.22);
  group.add(tail);

  // Spoiler.
  const spoiler = box(1.72, 0.08, 0.36, dark);
  spoiler.position.set(0, options.rival ? 1.32 : 1.14, 2.12);
  group.add(spoiler);
  for (const x of [-0.68, 0.68]) {
    const post = box(0.08, 0.32, 0.08, dark);
    post.position.set(x, 0.98, 2.14);
    group.add(post);
  }

  // Soft underglow plane (only meaningful for the player and rivals).
  let glowMat: THREE.MeshBasicMaterial | undefined;
  if (options.player || options.rival) {
    const glowTex = options.glowTexture ?? makeGlowTexture("rgba(120,255,240,0.95)", "rgba(40,190,220,0.45)");
    const glowColor = options.player ? 0x3ee8ff : 0xff4fd8;
    glowMat = new THREE.MeshBasicMaterial({
      map: glowTex,
      color: glowColor,
      transparent: true,
      opacity: options.player ? 0.8 : 0.5,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 7.4), glowMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.04;
    group.add(glow);
  }

  // Nitro flames, hidden unless boosting.
  const flames = new THREE.Group();
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x7cf7ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  for (const x of [-0.55, 0.55]) {
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.15, 8), flameMat);
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(x, 0.48, 2.85);
    flames.add(flame);
  }
  flames.visible = false;
  group.add(flames);

  // Dark wheel-arch shadow under the car so it sits on the road.
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 5.1), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.55, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.025;
  group.add(shadow);

  return { group, body: chassis, tail, flames, brakeMat, paint, glowMat };
}

export class GameScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  private readonly player: CarRig;
  private readonly trafficGroup = new THREE.Group();
  private readonly trafficRigs = new Map<number, CarRig>();
  private readonly freeRigs: CarRig[] = [];
  private readonly dashes: THREE.Mesh[] = [];
  private readonly edgeTiles: THREE.Mesh[] = [];
  private readonly scrollers: { group: THREE.Group; speedFactor: number; span: number }[] = [];
  private streaks!: THREE.LineSegments;
  private streakPositions!: Float32Array;
  private readonly headlight: THREE.SpotLight;
  private readonly flameLight: THREE.PointLight;
  private readonly worldGlow: THREE.CanvasTexture;
  private readonly cameraPosition = new THREE.Vector3(0, 3.2, 9.5);
  private readonly cameraTarget = new THREE.Vector3(0, 1.1, -12);
  private shake = 0;
  private flash = 0;
  private menuInitialized = false;
  private readonly smoke: SmokeParticle[] = [];
  private smokeCursor = 0;
  private smokeAccumulator = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050814);
    this.scene.fog = new THREE.FogExp2(0x060a18, 0.0072);

    this.camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 0.1, 900);
    this.camera.position.copy(this.cameraPosition);
    this.scene.add(this.camera);

    this.worldGlow = makeGlowTexture("rgba(120,255,240,0.9)", "rgba(40,190,220,0.4)");
    this.buildSky();
    this.buildGround();
    this.buildRoad();
    this.buildCity();
    this.buildSpeedStreaks();

    // Lights
    this.scene.add(new THREE.HemisphereLight(0x7aa7ff, 0x080b14, 1.15));
    const moonLight = new THREE.DirectionalLight(0x9bb9ff, 1.5);
    moonLight.position.set(-24, 38, 12);
    this.scene.add(moonLight);

    this.player = buildCar(0xff2f68, { player: true, glowTexture: this.worldGlow });
    this.scene.add(this.player.group);

    this.headlight = new THREE.SpotLight(0xcfe8ff, 120, 95, 0.42, 0.55, 1.2);
    this.headlight.position.set(0, 1.2, -1.8);
    this.headlight.target.position.set(0, -0.2, -42);
    this.player.group.add(this.headlight, this.headlight.target);

    this.flameLight = new THREE.PointLight(0x53e7ff, 0, 14);
    this.flameLight.position.set(0, 0.8, 2.6);
    this.player.group.add(this.flameLight);

    this.scene.add(this.trafficGroup);
    this.buildSmoke();
  }

  private buildSmoke(): void {
    const texture = makeGlowTexture("rgba(255,255,255,0.95)", "rgba(200,214,236,0.45)");
    for (let i = 0; i < 56; i++) {
      const material = new THREE.SpriteMaterial({
        map: texture,
        color: 0xc9d7ec,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(material);
      sprite.visible = false;
      this.scene.add(sprite);
      this.smoke.push({ sprite, material, life: 0, maxLife: 1, vx: 0, vy: 0, vz: 0, baseScale: 1 });
    }
  }

  private spawnSmoke(state: GameState): void {
    const particle = this.smoke[this.smokeCursor % this.smoke.length];
    this.smokeCursor += 1;
    const side = Math.random() < 0.5 ? -1 : 1;
    particle.sprite.position.set(
      state.lateral + side * 0.86 + (Math.random() - 0.5) * 0.25,
      0.16 + Math.random() * 0.12,
      1.85 + Math.random() * 0.45,
    );
    particle.vx = (Math.random() - 0.5) * 0.9 - state.slipAngle * 1.8;
    particle.vy = 0.5 + Math.random() * 0.7;
    particle.vz = 1.7 + Math.random() * 2.1 + state.speed * 0.015;
    particle.maxLife = 0.7 + Math.random() * 0.6;
    particle.life = particle.maxLife;
    particle.baseScale = 0.55 + Math.random() * 0.4;
    particle.sprite.scale.setScalar(particle.baseScale);
    particle.material.rotation = Math.random() * Math.PI * 2;
    particle.material.opacity = 0.46;
    particle.sprite.visible = true;
  }

  private updateSmoke(state: GameState, dt: number, opts: { menu: boolean; handbrake?: boolean }): void {
    const slip = Math.abs(state.slipAngle);
    const sliding = !opts.menu && state.status === "running" && state.speed > 26 && slip > 0.14;
    if (sliding && dt > 0) {
      const intensity = Math.min(1, slip / 0.5);
      this.smokeAccumulator += dt * (16 + 46 * intensity) * (opts.handbrake ? 1 : 0.4);
      while (this.smokeAccumulator >= 1) {
        this.smokeAccumulator -= 1;
        this.spawnSmoke(state);
      }
    } else {
      this.smokeAccumulator = 0;
    }
    for (const particle of this.smoke) {
      if (particle.life <= 0) continue;
      particle.life -= dt;
      if (particle.life <= 0) {
        particle.sprite.visible = false;
        continue;
      }
      const age = 1 - particle.life / particle.maxLife;
      particle.sprite.position.x += particle.vx * dt;
      particle.sprite.position.y += particle.vy * dt;
      particle.sprite.position.z += particle.vz * dt;
      particle.vy *= 1 - dt * 0.8;
      particle.sprite.scale.setScalar(particle.baseScale + age * 2.15);
      particle.material.opacity = (1 - age) * 0.42;
    }
  }

  private buildSky(): void {
    const skyGeo = new THREE.SphereGeometry(500, 32, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        topColor: { value: new THREE.Color(0x030611) },
        midColor: { value: new THREE.Color(0x1a1740) },
        horizonColor: { value: new THREE.Color(0x5b1f63) },
      },
      vertexShader: `varying vec3 vWorld; void main(){ vWorld = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `
        varying vec3 vWorld; uniform vec3 topColor; uniform vec3 midColor; uniform vec3 horizonColor;
        void main(){
          float h = normalize(vWorld).y;
          vec3 c = mix(horizonColor, midColor, smoothstep(-0.02, 0.18, h));
          c = mix(c, topColor, smoothstep(0.12, 0.72, h));
          gl_FragColor = vec4(c, 1.0);
        }`,
    });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    sky.position.set(0, -20, -80);
    this.scene.add(sky);

    // Stars
    const starCount = 650;
    const positions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(0.12 + Math.random() * 0.88);
      const r = 420;
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi) * 0.9;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta) - 60;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xcfe2ff, size: 1.25, sizeAttenuation: true, transparent: true, opacity: 0.85, fog: false, depthWrite: false }));
    this.scene.add(stars);

    // Moon + halo
    const moon = new THREE.Mesh(new THREE.CircleGeometry(17, 40), new THREE.MeshBasicMaterial({ color: 0xf3e9ff, fog: false, toneMapped: false }));
    moon.position.set(-95, 115, -360);
    this.scene.add(moon);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture("rgba(220,205,255,0.9)", "rgba(120,90,220,0.35)"), color: 0xb69cff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    halo.position.copy(moon.position);
    halo.scale.set(150, 150, 1);
    this.scene.add(halo);
  }

  private buildGround(): void {
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 900), new THREE.MeshStandardMaterial({ color: 0x080c17, roughness: 1, metalness: 0.05 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.02, -300);
    this.scene.add(ground);
  }

  private buildRoad(): void {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(19, 760), new THREE.MeshStandardMaterial({ color: 0x121624, roughness: 0.82, metalness: 0.18 }));
    road.rotation.x = -Math.PI / 2;
    road.position.set(0, 0.01, -340);
    this.scene.add(road);

    // Subtle wet-road sheen strips down each lane.
    for (const laneX of LANES) {
      const sheen = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 700), new THREE.MeshBasicMaterial({ color: 0x2b3f66, transparent: true, opacity: 0.12, depthWrite: false }));
      sheen.rotation.x = -Math.PI / 2;
      sheen.position.set(laneX, 0.02, -320);
      this.scene.add(sheen);
    }

    // Lane dashes on the three dividers.
    const dashGeo = new THREE.BoxGeometry(0.16, 0.02, 3.4);
    const dashMat = new THREE.MeshBasicMaterial({ color: 0xd7e6ff, transparent: true, opacity: 0.82, toneMapped: false });
    for (const x of [-4, 0, 4]) {
      for (let i = 0; i < DASH_COUNT; i++) {
        const dash = new THREE.Mesh(dashGeo, dashMat);
        dash.position.set(x, 0.035, 40 - i * DASH_SPACING);
        this.dashes.push(dash);
        this.scene.add(dash);
      }
    }

    // Neon edge rails + scrolling rumble tiles.
    const leftRail = box(0.16, 0.16, 760, neon(0x22d3ee));
    leftRail.position.set(-9.55, 0.16, -340);
    const rightRail = box(0.16, 0.16, 760, neon(0xff2d95));
    rightRail.position.set(9.55, 0.16, -340);
    this.scene.add(leftRail, rightRail);
    const railGlowL = box(0.7, 0.02, 760, neon(0x22d3ee, 0.22));
    railGlowL.position.set(-9.3, 0.03, -340);
    const railGlowR = box(0.7, 0.02, 760, neon(0xff2d95, 0.2));
    railGlowR.position.set(9.3, 0.03, -340);
    this.scene.add(railGlowL, railGlowR);

    const tileGeo = new THREE.BoxGeometry(0.5, 0.07, 2.2);
    const tileMatL = neon(0x2dd4bf, 0.85);
    const tileMatR = neon(0xff4d9e, 0.85);
    for (let i = 0; i < 30; i++) {
      for (const side of [-1, 1]) {
        const tile = new THREE.Mesh(tileGeo, side < 0 ? tileMatL : tileMatR);
        tile.position.set(side * 9.9, 0.06, 30 - i * 22);
        this.edgeTiles.push(tile);
        this.scene.add(tile);
      }
    }
  }

  private buildCity(): void {
    const palettes: [string, string[]][] = [
      ["#0b1222", ["#65e8ff", "#ffd28a", "#ff7ab8"]],
      ["#101326", ["#7df9ff", "#ffe9a8", "#9a8cff"]],
      ["#0d1628", ["#59f7d0", "#ffb86b", "#f4f0ff"]],
    ];
    const materials = palettes.map(([base, colors], i) => {
      const texture = makeWindowTexture(base, colors, 17 + i * 31);
      return new THREE.MeshStandardMaterial({ map: texture, emissiveMap: texture, emissive: 0xffffff, emissiveIntensity: 0.62, roughness: 0.88, metalness: 0.12 });
    });
    const roofMats = [neon(0x22d3ee, 0.85), neon(0xff3d9a, 0.85), neon(0xffc857, 0.8)];

    // Buildings live in wrapping groups so the skyline streams past.
    const perSide = 26;
    for (const side of [-1, 1]) {
      for (let i = 0; i < perSide; i++) {
        const inner = i < 14;
        const z = 40 - (i / (perSide - 1)) * 580 - Math.random() * 14;
        const width = 5 + Math.random() * (inner ? 5 : 8);
        const depth = 6 + Math.random() * 7;
        const height = 9 + Math.random() * (inner ? 26 : 46);
        const x = side * (inner ? 13 + width / 2 + Math.random() * 4 : 27 + width / 2 + Math.random() * 14);

        const building = new THREE.Group();
        const body = box(width, height, depth, materials[Math.floor(Math.random() * materials.length)]);
        body.position.y = height / 2;
        building.add(body);
        // Roof neon trim
        const trim = box(width + 0.2, 0.16, 0.16, roofMats[Math.floor(Math.random() * roofMats.length)]);
        trim.position.set(0, height + 0.05, depth / 2);
        building.add(trim);
        if (Math.random() > 0.55) {
          const antenna = box(0.1, 3 + Math.random() * 5, 0.1, neon(0xff5aa8, 0.85));
          antenna.position.set((Math.random() - 0.5) * width * 0.5, height + 2, 0);
          building.add(antenna);
        }
        building.position.set(x, 0, z);
        this.scene.add(building);
        this.scrollers.push({ group: building, speedFactor: 1, span: 640 });
      }
    }

    // Street lamps every ~34m on both sides.
    const postMat = standard(0x1a2235, { roughness: 0.6, metalness: 0.5 });
    for (const side of [-1, 1]) {
      for (let i = 0; i < 16; i++) {
        const lamp = new THREE.Group();
        const post = box(0.16, 6.2, 0.16, postMat);
        post.position.y = 3.1;
        lamp.add(post);
        const arm = box(1.8, 0.12, 0.12, postMat);
        arm.position.set(-side * 0.9, 6.2, 0);
        lamp.add(arm);
        const lampHead = box(0.9, 0.1, 0.36, neon(side < 0 ? 0x9fe8ff : 0xffc7e6));
        lampHead.position.set(-side * 1.65, 6.13, 0);
        lamp.add(lampHead);
        lamp.position.set(side * 10.7, 0, 30 - i * 36);
        this.scene.add(lamp);
        this.scrollers.push({ group: lamp, speedFactor: 1, span: 576 });
      }
    }
  }

  private buildSpeedStreaks(): void {
    const count = 70;
    const positions = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() > 0.5 ? 1 : -1) * (4 + Math.random() * 15);
      const y = 0.4 + Math.random() * 7;
      const z = 20 - Math.random() * 110;
      const len = 2 + Math.random() * 5;
      positions.set([x, y, z, x, y, z - len], i * 6);
    }
    this.streakPositions = positions;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({ color: 0x8fe9ff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.streaks = new THREE.LineSegments(geo, mat);
    this.streaks.frustumCulled = false;
    this.scene.add(this.streaks);
  }

  private syncTraffic(traffic: TrafficCar[]): void {
    const active = new Set<number>();
    for (const car of traffic) {
      active.add(car.id);
      let rig = this.trafficRigs.get(car.id);
      if (!rig) {
        rig = this.freeRigs.pop() ?? buildCar(CAR_COLORS[0], { rival: car.kind === "rival", glowTexture: this.worldGlow });
        const paint = (rig.body.material as THREE.MeshStandardMaterial).clone();
        paint.color.setHex(car.kind === "rival" ? 0x121722 : CAR_COLORS[car.color % CAR_COLORS.length]);
        paint.emissive.copy(paint.color);
        paint.emissiveIntensity = car.kind === "rival" ? 0.18 : 0.12;
        rig.body.material = paint;
        this.trafficRigs.set(car.id, rig);
        this.trafficGroup.add(rig.group);
      }
      rig.group.position.set(car.x, 0, -car.z);
      rig.group.visible = true;
      const brake = car.kind === "rival" ? 0xff2d55 : 0xff4b3b;
      rig.brakeMat.color.setHex(brake);
    }
    for (const [id, rig] of this.trafficRigs) {
      if (!active.has(id)) {
        this.trafficRigs.delete(id);
        this.trafficGroup.remove(rig.group);
        this.freeRigs.push(rig);
      }
    }
  }

  triggerHit(): void {
    this.shake = 0.75;
    this.flash = 0.7;
  }

  /** Repaints the hero car (and its underglow) when the player equips a paint in the garage. */
  setPlayerPaint(color: number, glowColor: number): void {
    this.player.paint.color.setHex(color);
    this.player.paint.emissive.setHex(color);
    this.player.glowMat?.color.setHex(glowColor);
  }

  resize(width: number, height: number): void {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  /** Advance visuals. `menu` shows the hero shot; brake/handbrake inputs brighten the rear light bar. */
  sync(state: GameState, traffic: TrafficCar[], dt: number, time: number, opts: { menu: boolean; braking: boolean; handbrake?: boolean }): void {
    const speed = state.status === "running" ? state.speed : 0;
    const speedRatio = Math.min(1, state.speed / 88);

    // Road dashes stream toward the camera.
    for (const dash of this.dashes) {
      dash.position.z += speed * dt;
      if (dash.position.z > 44) dash.position.z -= SCROLL_SPAN;
    }
    const edgeSpan = 30 * 22;
    for (const tile of this.edgeTiles) {
      tile.position.z += speed * dt;
      if (tile.position.z > 42) tile.position.z -= edgeSpan;
    }
    for (const item of this.scrollers) {
      item.group.position.z += speed * dt * item.speedFactor * 0.92;
      if (item.group.position.z > 70) item.group.position.z -= item.span;
    }

    // Speed streaks only appear when moving fast or boosting.
    const streakAlpha = Math.max(0, Math.min(1, (state.speed - 42) / 38)) * (state.boosting ? 0.42 : 0.2);
    (this.streaks.material as THREE.LineBasicMaterial).opacity = streakAlpha;
    if (streakAlpha > 0.005) {
      for (let i = 0; i < this.streakPositions.length; i += 6) {
        const dz = speed * dt * 2.2;
        this.streakPositions[i + 2] += dz;
        this.streakPositions[i + 5] += dz;
        if (this.streakPositions[i + 2] > 24) {
          const x = (Math.random() > 0.5 ? 1 : -1) * (4 + Math.random() * 15);
          const y = 0.4 + Math.random() * 7;
          const z = -70 - Math.random() * 40;
          const len = 2 + Math.random() * 5;
          this.streakPositions.set([x, y, z, x, y, z - len], i);
        }
      }
      (this.streaks.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    }

    // Player pose: yaw and body roll include the slip angle, so a drift visibly points the nose
    // into the corner while the car travels sideways.
    const bounce = Math.sin(time * 22) * 0.012 * (0.3 + speedRatio);
    this.player.group.position.set(state.lateral, bounce, 0);
    this.player.group.rotation.z = -(state.steering * 0.075 + state.slipAngle * 0.2) * (0.5 + speedRatio);
    this.player.group.rotation.y = -(state.steering * 0.075 + state.slipAngle * 0.95);
    this.player.flames.visible = state.boosting;
    this.updateSmoke(state, dt, opts);
    if (state.boosting) {
      const flicker = 0.8 + Math.sin(time * 55) * 0.25;
      this.player.flames.scale.set(1, 1, flicker + Math.random() * 0.25);
    }
    this.flameLight.intensity = state.boosting ? 26 + Math.sin(time * 46) * 6 : 0;
    const rearLightOn = opts.braking || Boolean(opts.handbrake);
    this.player.brakeMat.color.setHex(rearLightOn ? 0xff5a6e : 0xd11f3c);
    this.player.brakeMat.color.multiplyScalar(rearLightOn ? 2.2 : 1);
    const blink = state.invulnerable > 0 ? (Math.sin(time * 34) > 0 ? 0.35 : 1) : 1;
    this.player.group.visible = blink > 0.5 || opts.menu;

    this.syncTraffic(traffic);

    // Camera: hero orbit in menus, chase rig while racing.
    const targetFov = opts.menu ? 42 : BASE_FOV + speedRatio * 8 + (state.boosting ? 7 : 0);
    this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-dt * 4));
    this.camera.updateProjectionMatrix();

    if (opts.menu) {
      // A narrow front arc keeps the car in the right half while the title sits on the left.
      const a = 0.42 + Math.sin(time * 0.18) * 0.28;
      const desired = new THREE.Vector3(Math.sin(a) * 9.4, 2.7 + Math.sin(time * 0.5) * 0.12, -Math.cos(a) * 9.4);
      const target = new THREE.Vector3(2.2, 0.82, 0);
      if (!this.menuInitialized) {
        this.cameraPosition.copy(desired);
        this.cameraTarget.copy(target);
        this.menuInitialized = true;
      } else {
        this.cameraPosition.lerp(desired, 1 - Math.exp(-dt * 2.4));
        this.cameraTarget.lerp(target, 1 - Math.exp(-dt * 3));
      }
    } else {
      this.menuInitialized = false;
      const desired = new THREE.Vector3(state.lateral * 0.45, 4.7 - (state.boosting ? 0.35 : 0), 9.4 - (state.boosting ? 0.7 : 0) - speedRatio * 0.4);
      this.cameraPosition.lerp(desired, 1 - Math.exp(-dt * 6));
      this.cameraTarget.lerp(new THREE.Vector3(state.lateral * 0.3, 1.25, -13), 1 - Math.exp(-dt * 7));
    }
    this.shake = Math.max(0, this.shake - dt * 2.8);
    this.flash = Math.max(0, this.flash - dt * 2.2);
    const shakeAmt = this.shake * 0.35;
    this.camera.position.set(
      this.cameraPosition.x + (Math.random() - 0.5) * shakeAmt,
      this.cameraPosition.y + (Math.random() - 0.5) * shakeAmt,
      this.cameraPosition.z + (Math.random() - 0.5) * shakeAmt,
    );
    this.camera.lookAt(this.cameraTarget);
    this.camera.rotation.z += (Math.random() - 0.5) * this.shake * 0.02;

    // Hide traffic in the hero shot only if it would clutter the car; keep it behind.
    this.renderer.toneMappingExposure = 1.15 + this.flash * 0.5 + (state.boosting ? 0.08 : 0);
  }

  render(): void {
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.renderer.dispose();
    this.worldGlow.dispose();
  }
}
