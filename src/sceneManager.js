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
    this.sceneCenter = new THREE.Vector3(0, 0, 0);
    this.sceneRadius = SPREAD / 2;
    this.pointBaseScale = 0.9;
    this.pointScaleFactor = 1;
    this.labelScaleFactor = 1;
    this.lastBounds = null;
    this.lastRawExtents = null;
    this.lastFlipOptions = { flipEast: false, flipNorth: false };

    this.perspectiveCamera = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
    this.perspectiveCamera.position.set(25, 25, 35);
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
    camera.position.set(35, 35, 35);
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
    this.applyView(this.cameraView);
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
    const center = this.sceneCenter;
    const radius = Math.max(this.sceneRadius, 1);
    const distance = Math.max(radius * 3, 25);
    const orthoOffset = Math.max(this.frustumSize, radius * 2.5);

    if (view === "top") {
      this.orthographicCamera.position.set(center.x, center.y + orthoOffset, center.z + 0.0001);
      this.orthographicCamera.up.set(0, 0, -1);
      this.controls.enableRotate = false;
    } else if (view === "east") {
      this.orthographicCamera.position.set(center.x + orthoOffset, center.y, center.z);
      this.orthographicCamera.up.set(0, 1, 0);
      this.controls.enableRotate = false;
    } else if (view === "north") {
      this.orthographicCamera.position.set(center.x, center.y, center.z - orthoOffset);
      this.orthographicCamera.up.set(0, 1, 0);
      this.controls.enableRotate = false;
    } else {
      const offsetDirection = new THREE.Vector3(1, 0.8, 1).normalize();
      const offset = offsetDirection.multiplyScalar(distance);
      if (this.cameraMode === "orthographic") {
        this.orthographicCamera.position.copy(center).add(offset);
        this.orthographicCamera.up.set(0, 1, 0);
      } else {
        this.perspectiveCamera.position.copy(center).add(offset);
        this.perspectiveCamera.up.set(0, 1, 0);
      }
      this.controls.enableRotate = true;
    }

    this.activeCamera = this.cameraMode === "orthographic" ? this.orthographicCamera : this.perspectiveCamera;
    this.controls.object = this.activeCamera;
    this.controls.target.copy(center);
    this.activeCamera.lookAt(center);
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
      if (sprite.userData?.texture?.dispose) {
        sprite.userData.texture.dispose();
      }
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
    sprite.scale.set(4, 2, 1);
    sprite.userData.texture = texture;
    sprite.renderOrder = 2;
    return sprite;
  }

  updateGridLabels(bounds, rawExtents, options = {}, labelScaleFactor = 1) {
    this.clearGridLabels();
    if (!bounds || !Number.isFinite(bounds.min.x) || !Number.isFinite(bounds.max.x)) {
      return;
    }
    if (labelScaleFactor === 0) {
      return;
    }

    const divisions = GRID_DIVISIONS;
    const spanX = bounds.max.x - bounds.min.x;
    const spanZ = bounds.max.z - bounds.min.z;
    const stepX = divisions > 0 ? spanX / divisions : spanX;
    const stepZ = divisions > 0 ? spanZ / divisions : spanZ;
    const baseY = this.grid.position.y + 0.05;

    const offsetZ = Math.max(GRID_LABEL_OFFSET, Math.abs(spanZ) * 0.05);
    const offsetX = Math.max(GRID_LABEL_OFFSET, Math.abs(spanX) * 0.05);

    const eastLabelStep = (rawExtents?.east?.max ?? 0) - (rawExtents?.east?.min ?? 0);
    const northLabelStep = (rawExtents?.north?.max ?? 0) - (rawExtents?.north?.min ?? 0);

    const formatValue = (value, range) => {
      if (!Number.isFinite(value)) return "0";
      const magnitude = !Number.isFinite(range) || range === 0
        ? Math.abs(value)
        : Math.abs(range) / Math.max(divisions, 1);
      if (magnitude >= 1000) return value.toFixed(0);
      if (magnitude >= 100) return value.toFixed(1);
      if (magnitude >= 1) return value.toFixed(2);
      if (magnitude >= 0.1) return value.toFixed(3);
      if (magnitude >= 0.01) return value.toFixed(4);
      return value.toFixed(5);
    };
    const formatSigned = (value, range) => {
      const formatted = formatValue(value, range);
      return value >= 0 ? `+${formatted}` : formatted;
    };

    const toRawEast = (worldX) => (options.flipEast ? -worldX : worldX);
    const toRawNorth = (worldZ) => {
      const northWorld = -worldZ;
      return options.flipNorth ? -northWorld : northWorld;
    };

    const labelScale =
      Math.max(Math.max(Math.abs(spanX), Math.abs(spanZ)) / SPREAD, 0.1) *
      Math.max(0, labelScaleFactor);

    const labelZ = bounds.max.z + offsetZ;
    for (let i = 0; i <= divisions; i += 1) {
      const worldX = divisions === 0 ? bounds.min.x : bounds.min.x + stepX * i;
      const rawEast = toRawEast(worldX);
      const eastSprite = this.createTextSprite(`E ${formatSigned(rawEast, eastLabelStep)}`);
      eastSprite.scale.multiplyScalar(labelScale);
      eastSprite.position.set(worldX, baseY, labelZ);
      this.gridLabels.add(eastSprite);
    }

    const labelX = bounds.min.x - offsetX;
    for (let i = 0; i <= divisions; i += 1) {
      const worldZ = divisions === 0 ? bounds.min.z : bounds.min.z + stepZ * i;
      const rawNorth = toRawNorth(worldZ);
      const northSprite = this.createTextSprite(`N ${formatSigned(rawNorth, northLabelStep)}`);
      northSprite.scale.multiplyScalar(labelScale);
      northSprite.position.set(labelX, baseY, worldZ);
      this.gridLabels.add(northSprite);
    }
  }

  updateGroundPlane(bounds, rawExtents, options, labelScaleFactor = 1) {
    if (!bounds || !Number.isFinite(bounds.min.x) || !Number.isFinite(bounds.max.x)) {
      return;
    }

    const size = new THREE.Vector3();
    bounds.getSize(size);
    const center = new THREE.Vector3();
    bounds.getCenter(center);

    const spanX = size.x === 0 ? SPREAD : size.x;
    const spanZ = size.z === 0 ? SPREAD : size.z;
    const scaleX = Math.max(spanX / SPREAD, 0.001);
    const scaleZ = Math.max(spanZ / SPREAD, 0.001);
    this.grid.scale.set(scaleX, 1, scaleZ);

    const baseY = Number.isFinite(bounds.min.y) ? bounds.min.y - 0.02 : this.grid.position.y;
    this.grid.position.set(center.x, baseY, center.z);

    if (this.axesHelper) {
      const axisScale = Math.max(Math.max(spanX, spanZ) / SPREAD, 0.5);
      this.axesHelper.position.set(center.x, baseY, center.z);
      this.axesHelper.scale.setScalar(axisScale);
    }

    this.updateGridLabels(bounds, rawExtents, options, labelScaleFactor);
  }

  updateCameraFrame(bounds) {
    if (!bounds || !Number.isFinite(bounds.min.x) || !Number.isFinite(bounds.max.x)) {
      return;
    }

    const size = new THREE.Vector3();
    bounds.getSize(size);
    const center = new THREE.Vector3();
    bounds.getCenter(center);

    const maxSpan = Math.max(size.x, size.y, size.z, 1);
    this.sceneCenter.copy(center);
    this.sceneRadius = Math.max(maxSpan * 0.5, 1);
    this.frustumSize = Math.max(SPREAD, this.sceneRadius * 4);

    this.perspectiveCamera.near = Math.max(0.1, this.sceneRadius * 0.01);
    this.perspectiveCamera.far = Math.max(2000, this.sceneRadius * 20);
    this.orthographicCamera.near = 0.1;
    this.orthographicCamera.far = Math.max(4000, this.sceneRadius * 20);

    this.handleResize();
    this.applyView(this.cameraView);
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
      flipElevation = false,
      pointScale = 1,
      labelScale = 1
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

    const worldBounds = new THREE.Box3();
    const worldPoint = new THREE.Vector3();
    const rawExtents = {
      east: { min: Infinity, max: -Infinity },
      north: { min: Infinity, max: -Infinity },
      elevation: { min: Infinity, max: -Infinity }
    };

    let placedCount = 0;
    this.pointScaleFactor = Math.max(0, pointScale);
    this.labelScaleFactor = Math.max(0, labelScale);
    this.lastFlipOptions = { flipEast, flipNorth };

    for (const row of rows) {
      const eastRaw = coerceNumber(row[xColumn]);
      const northRaw = coerceNumber(row[yColumn]);
      const elevationRaw = coerceNumber(row[zColumn]);
      if (eastRaw === null || northRaw === null || elevationRaw === null) continue;

      const categoryValue = categoryColumn ? String(row[categoryColumn] ?? "").trim() : "";
      if (categoryColumn && visibleCategories !== null && !visibleCategories.has(categoryValue)) {
        continue;
      }

      const style =
        (categoryValue && categoryStyles?.[categoryValue]) ||
        categoryStyles?.__default__ || {
          color: DEFAULT_COLOR,
          geometry: "sphere"
        };

      let eastWorld = flipEast ? -eastRaw : eastRaw;
      let northWorld = flipNorth ? -northRaw : northRaw;
      let elevationWorld = flipElevation ? -elevationRaw : elevationRaw;

      const geometry = this.geometries[style.geometry] || this.geometries.sphere;
      const material = this.getMaterial(style.color || DEFAULT_COLOR);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(eastWorld, elevationWorld, -northWorld);
      mesh.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
      mesh.userData.baseScale = this.pointBaseScale;
      mesh.scale.setScalar(mesh.userData.baseScale * this.pointScaleFactor);
      this.pointGroup.add(mesh);

      worldPoint.set(eastWorld, elevationWorld, -northWorld);
      worldBounds.expandByPoint(worldPoint);

      rawExtents.east.min = Math.min(rawExtents.east.min, eastRaw);
      rawExtents.east.max = Math.max(rawExtents.east.max, eastRaw);
      rawExtents.north.min = Math.min(rawExtents.north.min, northRaw);
      rawExtents.north.max = Math.max(rawExtents.north.max, northRaw);
      rawExtents.elevation.min = Math.min(rawExtents.elevation.min, elevationRaw);
      rawExtents.elevation.max = Math.max(rawExtents.elevation.max, elevationRaw);

      placedCount += 1;
    }

    if (placedCount === 0) {
      return;
    }

    this.lastBounds = worldBounds.clone();
    this.lastRawExtents = {
      east: { ...rawExtents.east },
      north: { ...rawExtents.north },
      elevation: { ...rawExtents.elevation }
    };

    this.updateGroundPlane(this.lastBounds, this.lastRawExtents, this.lastFlipOptions, this.labelScaleFactor);
    this.updateCameraFrame(this.lastBounds);
  }

  setPointScaleFactor(factor) {
    this.pointScaleFactor = Math.max(0, factor);
    this.pointGroup.children.forEach((mesh) => {
      const baseScale = mesh.userData?.baseScale ?? this.pointBaseScale;
      mesh.scale.setScalar(baseScale * this.pointScaleFactor);
    });
  }

  setLabelScaleFactor(factor) {
    this.labelScaleFactor = Math.max(0, factor);
    if (this.lastBounds && this.lastRawExtents) {
      this.updateGridLabels(this.lastBounds, this.lastRawExtents, this.lastFlipOptions, this.labelScaleFactor);
    }
  }
}
