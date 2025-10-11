import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { coerceNumber } from "./csvLoader.js";

const DEFAULT_COLOR = "#6ea1ff";
const SPREAD = 60;
const GRID_DIVISIONS = 12;
const GRID_LABEL_OFFSET = 3;

export class SceneManager {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x05080f);

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    document.body.appendChild(this.renderer.domElement);

    this.frustumSize = SPREAD;
    this.defaultPerspectivePosition = new THREE.Vector3(25, 25, 35);
    this.defaultOrthoPosition = new THREE.Vector3(35, 35, 35);

    this.perspectiveCamera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
    this.perspectiveCamera.position.copy(this.defaultPerspectivePosition);
    this.perspectiveCamera.lookAt(0, 0, 0);

    this.orthographicCamera = this.createOrthographicCamera();

    this.cameraMode = "perspective";
    this.cameraView = "free";
    this.activeCamera = this.perspectiveCamera;

    this.controls = new OrbitControls(this.activeCamera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.target.set(0, 0, 0);

    this.scene.add(new THREE.AmbientLight(0xffffff, 0.6));

    const keyLight = new THREE.DirectionalLight(0xffffff, 0.85);
    keyLight.position.set(20, 30, 10);
    this.scene.add(keyLight);

    this.grid = new THREE.GridHelper(SPREAD, GRID_DIVISIONS, 0x6082ff, 0x224488);
    this.grid.position.y = -SPREAD / 2;
    this.grid.material.opacity = 0.25;
    this.grid.material.transparent = true;
    this.scene.add(this.grid);

    this.axesHelper = new THREE.AxesHelper(10);
    this.scene.add(this.axesHelper);

    this.pointGroup = new THREE.Group();
    this.scene.add(this.pointGroup);

    this.gridLabels = new THREE.Group();
    this.gridLabels.renderOrder = 1;
    this.scene.add(this.gridLabels);

    this.materials = new Map();
    this.geometries = {
      sphere: new THREE.SphereGeometry(0.6, 24, 24),
      cube: new THREE.BoxGeometry(1, 1, 1),
      cone: new THREE.ConeGeometry(0.7, 1.5, 12),
      pyramid: new THREE.ConeGeometry(0.9, 1.4, 4)
    };

    this.animate = this.animate.bind(this);
    this.handleResize = this.handleResize.bind(this);
    window.addEventListener("resize", this.handleResize);
    this.handleResize();
    this.updateGridLabels();
    this.applyView(this.cameraView);
    requestAnimationFrame(this.animate);
  }

  dispose() {
    window.removeEventListener("resize", this.handleResize);
    this.clearGridLabels();
    this.renderer.dispose();
  }

  createOrthographicCamera() {
    const width = window.innerWidth || 1;
    const height = window.innerHeight || 1;
    const aspect = width / height;
    const halfHeight = this.frustumSize / 2;
    const halfWidth = halfHeight * aspect;
    const camera = new THREE.OrthographicCamera(-halfWidth, halfWidth, halfHeight, -halfHeight, 0.1, 400);
    camera.position.copy(this.defaultOrthoPosition);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    return camera;
  }

  setCameraMode(mode) {
    const nextMode = mode === "orthographic" ? "orthographic" : "perspective";
    this.cameraMode = nextMode;
    this.activeCamera = nextMode === "orthographic" ? this.orthographicCamera : this.perspectiveCamera;
    this.controls.object = this.activeCamera;
    this.handleResize();
    this.controls.update();
  }

  setCameraView(view) {
    const allowedViews = new Set(["free", "top", "east", "north"]);
    const resolvedView = allowedViews.has(view) ? view : "free";
    if (resolvedView !== "free" && this.cameraMode !== "orthographic") {
      this.setCameraMode("orthographic");
    }
    this.cameraView = resolvedView;
    this.applyView(resolvedView);
  }

  applyView(view) {
    if (view === "top") {
      this.orthographicCamera.position.set(0, this.frustumSize, 0.0001);
      this.orthographicCamera.up.set(0, 0, -1);
      this.controls.enableRotate = false;
    } else if (view === "east") {
      this.orthographicCamera.position.set(this.frustumSize, 0, 0);
      this.orthographicCamera.up.set(0, 1, 0);
      this.controls.enableRotate = false;
    } else if (view === "north") {
      this.orthographicCamera.position.set(0, 0, -this.frustumSize);
      this.orthographicCamera.up.set(0, 1, 0);
      this.controls.enableRotate = false;
    } else {
      if (this.cameraMode === "orthographic") {
        this.orthographicCamera.position.copy(this.defaultOrthoPosition);
        this.orthographicCamera.up.set(0, 1, 0);
      } else {
        this.perspectiveCamera.position.copy(this.defaultPerspectivePosition);
        this.perspectiveCamera.up.set(0, 1, 0);
      }
      this.controls.enableRotate = true;
    }

    this.activeCamera = this.cameraMode === "orthographic" ? this.orthographicCamera : this.perspectiveCamera;
    this.controls.object = this.activeCamera;
    this.controls.target.set(0, 0, 0);
    this.activeCamera.lookAt(0, 0, 0);
    this.controls.update();
  }

  handleResize() {
    const width = window.innerWidth || 1;
    const height = window.innerHeight || 1;
    this.renderer.setSize(width, height);

    this.perspectiveCamera.aspect = width / height;
    this.perspectiveCamera.updateProjectionMatrix();

    const aspect = width / height;
    const halfHeight = this.frustumSize / 2;
    const halfWidth = halfHeight * aspect;
    this.orthographicCamera.left = -halfWidth;
    this.orthographicCamera.right = halfWidth;
    this.orthographicCamera.top = halfHeight;
    this.orthographicCamera.bottom = -halfHeight;
    this.orthographicCamera.updateProjectionMatrix();
  }

  animate() {
    this.controls.update();
    this.renderer.render(this.scene, this.activeCamera);
    requestAnimationFrame(this.animate);
  }

  clearPoints() {
    this.pointGroup.clear();
  }

  clearGridLabels() {
    const labels = [...this.gridLabels.children];
    labels.forEach((sprite) => {
      this.gridLabels.remove(sprite);
      if (sprite.material?.map) {
        sprite.material.map.dispose();
      }
      sprite.material?.dispose();
    });
  }

  createTextSprite(text) {
    const canvas = document.createElement("canvas");
    const size = 256;
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, size, size);
    ctx.font = "bold 120px 'Inter', 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f0f6ff";
    ctx.shadowColor = "rgba(4, 6, 12, 0.85)";
    ctx.shadowBlur = 12;
    ctx.lineWidth = 18;
    ctx.strokeStyle = "rgba(4, 6, 12, 0.85)";
    ctx.strokeText(text, size / 2, size / 2);
    ctx.shadowBlur = 0;
    ctx.fillText(text, size / 2, size / 2);

    const texture = new THREE.CanvasTexture(canvas);
    texture.anisotropy = this.renderer.capabilities.getMaxAnisotropy?.() ?? 1;

    texture.colorSpace = THREE.SRGBColorSpace;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    texture.generateMipmaps = false;
    texture.needsUpdate = true;

    const material = new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthTest: false,
      depthWrite: false
    });

    const sprite = new THREE.Sprite(material);
    sprite.scale.set(6, 3, 1);
    sprite.userData.texture = texture;
    sprite.renderOrder = 2;
    return sprite;
  }

  updateGridLabels() {
    this.clearGridLabels();
    const step = SPREAD / GRID_DIVISIONS;
    const baseY = this.grid.position.y + 0.05;

    const formatValue = (value) => {
      if (Math.abs(value) < 1e-3) return "0";
      const sign = value > 0 ? "+" : "";
      return `${sign}${value.toFixed(0)}`;
    };

    for (let i = 0; i <= GRID_DIVISIONS; i += 1) {
      const eastValue = -SPREAD / 2 + i * step;
      const eastSprite = this.createTextSprite(`E ${formatValue(eastValue)}`);
      eastSprite.position.set(eastValue, baseY, SPREAD / 2 + GRID_LABEL_OFFSET);
      this.gridLabels.add(eastSprite);
    }

    for (let i = 0; i <= GRID_DIVISIONS; i += 1) {
      const northValue = -SPREAD / 2 + i * step;
      const northSprite = this.createTextSprite(`N ${formatValue(northValue)}`);
      northSprite.position.set(-SPREAD / 2 - GRID_LABEL_OFFSET, baseY, -northValue);
      this.gridLabels.add(northSprite);
    }
  }

  getMaterial(color) {
    const key = color.toLowerCase();
    if (!this.materials.has(key)) {
      const material = new THREE.MeshStandardMaterial({
        color: new THREE.Color(color),
        roughness: 0.3,
        metalness: 0.35
      });
      this.materials.set(key, material);
    }
    return this.materials.get(key);
  }

  buildScale(values) {
    const filtered = values.filter((value) => typeof value === "number" && Number.isFinite(value));
    if (!filtered.length) {
      return () => 0;
    }
    const min = Math.min(...filtered);
    const max = Math.max(...filtered);
    if (min === max) {
      return () => 0;
    }
    const halfSpread = SPREAD / 2;
    return (value) => {
      if (typeof value !== "number" || !Number.isFinite(value)) return 0;
      return ((value - min) / (max - min)) * SPREAD - halfSpread;
    };
  }

  updatePoints(dataset, mapping) {
    this.clearPoints();

    if (!dataset?.rows?.length) {
      return;
    }

    const {
      xColumn,
      yColumn,
      zColumn,
      categoryColumn,
      layerColumn,
      categoryStyles = {},
      visibleLayers,
      visibleCategories,
      flipEast = false,
      flipNorth = false,
      flipElevation = false
    } = mapping || {};

    if (!xColumn || !yColumn || !zColumn) {
      return;
    }

    const rows = dataset.rows.filter((row) => {
      if (!layerColumn || !visibleLayers) return true;
      const layerValue = row[layerColumn];
      if (layerValue === undefined || layerValue === null) return false;
      const normalized = String(layerValue).trim();
      return visibleLayers.has(normalized);
    });

    const parsedRows = [];
    for (const row of rows) {
      const x = coerceNumber(row[xColumn]);
      const y = coerceNumber(row[yColumn]);
      const z = coerceNumber(row[zColumn]);
      if (x === null || y === null || z === null) continue;
      parsedRows.push({ row, x, y, z });
    }

    if (!parsedRows.length) {
      return;
    }

    const eastScale = this.buildScale(parsedRows.map((entry) => entry.x));
    const northScale = this.buildScale(parsedRows.map((entry) => entry.y));
    const elevationScale = this.buildScale(parsedRows.map((entry) => entry.z));

    for (const entry of parsedRows) {
      const categoryValue = categoryColumn ? String(entry.row[categoryColumn] ?? "").trim() : "";
      if (categoryColumn && visibleCategories !== null && !visibleCategories.has(categoryValue)) {
        continue;
      }

      const style =
        (categoryValue && categoryStyles?.[categoryValue]) ||
        categoryStyles?.__default__ || {
          color: DEFAULT_COLOR,
          geometry: "sphere"
        };

      let east = eastScale(entry.x);
      let north = northScale(entry.y);
      let elevation = elevationScale(entry.z);

      if (flipEast) east = -east;
      if (flipNorth) north = -north;
      if (flipElevation) elevation = -elevation;

      const geometry = this.geometries[style.geometry] || this.geometries.sphere;
      const material = this.getMaterial(style.color || DEFAULT_COLOR);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(east, elevation, -north);
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      mesh.scale.setScalar(0.9);
      this.pointGroup.add(mesh);
    }
  }
}
