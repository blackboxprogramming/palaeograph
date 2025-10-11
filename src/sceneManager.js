import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { coerceNumber } from "./csvLoader.js";

const DEFAULT_COLOR = "#6ea1ff";
const SPREAD = 60;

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
    this.cameraInitialized = false;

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

    this.savedPerspectiveState = {
      position: this.perspectiveCamera.position.clone(),
      target: this.controls.target.clone()
    };
    this.savedOrthoState = {
      position: this.orthographicCamera.position.clone(),
      target: this.controls.target.clone()
    };
    this.shouldFrameNextUpdate = true;

    this.scene.add(new THREE.AmbientLight(0xffffff, 0.6));

    const keyLight = new THREE.DirectionalLight(0xffffff, 0.85);
    keyLight.position.set(20, 30, 10);
    this.scene.add(keyLight);

    this.gridGroup = new THREE.Group();
    this.scene.add(this.gridGroup);
    this.gridLines = null;
    this.gridMajorLines = null;
    this.gridBaseY = 0;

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
    this.disposeGridLines();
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
    if (nextMode === this.cameraMode) {
      return;
    }

    this.saveCurrentCameraState();

    this.cameraMode = nextMode;
    this.activeCamera = nextMode === "orthographic" ? this.orthographicCamera : this.perspectiveCamera;
    this.controls.object = this.activeCamera;
    this.restoreCameraState(nextMode);
    this.handleResize();

    if (this.cameraView !== "free") {
      this.applyView(this.cameraView);
    } else {
      this.controls.enableRotate = true;
      this.controls.update();
    }
  }

  setCameraView(view) {
    const allowedViews = new Set(["free", "top", "east", "north"]);
    const resolvedView = allowedViews.has(view) ? view : "free";

    if (resolvedView === "free") {
      if (this.cameraView === "free") {
        return;
      }
      this.cameraView = "free";
      this.controls.enableRotate = true;
      this.saveCurrentCameraState();
      this.controls.object = this.activeCamera;
      this.controls.update();
      return;
    }

    if (this.cameraMode !== "orthographic") {
      this.saveCurrentCameraState();
      this.cameraMode = "orthographic";
      this.activeCamera = this.orthographicCamera;
      this.controls.object = this.activeCamera;
      this.handleResize();
    }

    this.cameraView = resolvedView;
    this.applyView(resolvedView);
    this.saveCurrentCameraState();
  }

  applyView(view) {
    const center = this.sceneCenter;
    const radius = Math.max(this.sceneRadius, 1);
    const orthoOffset = Math.max(this.frustumSize, radius * 2.5);

    if (view === "free") {
      this.controls.enableRotate = true;
      this.activeCamera.lookAt(this.controls.target);
      this.controls.update();
      return;
    }

    this.controls.enableRotate = false;

    if (view === "top") {
      this.orthographicCamera.position.set(center.x, center.y + orthoOffset, center.z + 0.0001);
      this.orthographicCamera.up.set(0, 0, -1);
    } else if (view === "east") {
      this.orthographicCamera.position.set(center.x + orthoOffset, center.y, center.z);
      this.orthographicCamera.up.set(0, 1, 0);
    } else if (view === "north") {
      this.orthographicCamera.position.set(center.x, center.y, center.z - orthoOffset);
      this.orthographicCamera.up.set(0, 1, 0);
    }

    this.activeCamera = this.orthographicCamera;
    this.controls.object = this.activeCamera;
    this.controls.target.copy(center);
    this.activeCamera.lookAt(center);
    this.controls.update();
    this.saveCurrentCameraState();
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
    if (this.cameraView === "free") {
      this.saveCurrentCameraState();
    }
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

  disposeGridLines() {
    if (this.gridLines) {
      this.gridGroup.remove(this.gridLines);
      this.gridLines.geometry?.dispose();
      this.gridLines.material?.dispose();
      this.gridLines = null;
    }
    if (this.gridMajorLines) {
      this.gridGroup.remove(this.gridMajorLines);
      this.gridMajorLines.geometry?.dispose();
      this.gridMajorLines.material?.dispose();
      this.gridMajorLines = null;
    }
  }

  saveCurrentCameraState() {
    const target = this.controls.target;
    if (this.activeCamera === this.perspectiveCamera) {
      this.savedPerspectiveState.position.copy(this.perspectiveCamera.position);
      this.savedPerspectiveState.target.copy(target);
    } else {
      this.savedOrthoState.position.copy(this.orthographicCamera.position);
      this.savedOrthoState.target.copy(target);
    }
  }

  restoreCameraState(mode) {
    const isOrtho = mode === "orthographic";
    const state = isOrtho ? this.savedOrthoState : this.savedPerspectiveState;
    const camera = isOrtho ? this.orthographicCamera : this.perspectiveCamera;
    camera.position.copy(state.position);
    this.controls.target.copy(state.target);
    camera.lookAt(state.target);
    this.controls.update();
  }

  requestFrame() {
    this.shouldFrameNextUpdate = true;
    this.cameraInitialized = false;
  }

  rebuildGridLines(minX, maxX, minZ, maxZ, baseY) {
    this.disposeGridLines();
    this.gridMajorLines = null;

    const lineOpacity = 0.6;
    const majorOpacity = 0.85;

    let step = 1;
    const maxLines = 2000;
    while ((maxX - minX + 1) / step + (maxZ - minZ + 1) / step > maxLines) {
      step *= 2;
    }
    const majorStep = Math.max(5, step * 5);

    const positions = [];
    for (let x = minX; x <= maxX; x += step) {
      positions.push(x, baseY, minZ, x, baseY, maxZ);
    }
    for (let z = minZ; z <= maxZ; z += step) {
      positions.push(minX, baseY, z, maxX, baseY, z);
    }

    const positionAttr = new THREE.Float32BufferAttribute(positions, 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", positionAttr);

    const color = new THREE.Color(0xb4ccff);
    const material = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: lineOpacity
    });

    this.gridLines = new THREE.LineSegments(geometry, material);
    this.gridGroup.add(this.gridLines);

    // add highlighted major grid lines every 5 meters
    const majorPositions = [];
    const isMajor = (value) => Math.abs(value / majorStep - Math.round(value / majorStep)) < 1e-6;
    for (let x = minX; x <= maxX; x += step) {
      if (!isMajor(x)) continue;
      majorPositions.push(x, baseY, minZ, x, baseY, maxZ);
    }
    for (let z = minZ; z <= maxZ; z += step) {
      if (!isMajor(z)) continue;
      majorPositions.push(minX, baseY, z, maxX, baseY, z);
    }
    if (majorPositions.length > 0) {
      const majorGeometry = new THREE.BufferGeometry();
      majorGeometry.setAttribute("position", new THREE.Float32BufferAttribute(majorPositions, 3));
      const majorMaterial = new THREE.LineBasicMaterial({
        color: new THREE.Color(0xe7f1ff),
        transparent: true,
        opacity: majorOpacity
      });
      this.gridMajorLines = new THREE.LineSegments(majorGeometry, majorMaterial);
      this.gridGroup.add(this.gridMajorLines);
    }
  }

  createTextSprite(text) {
    const width = 512;
    const height = 256;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, width, height);
    ctx.font = "bold 140px 'Inter', 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#f0f6ff";
    ctx.shadowColor = "rgba(4, 6, 12, 0.85)";
    ctx.shadowBlur = 18;
    ctx.lineWidth = 22;
    ctx.strokeStyle = "rgba(4, 6, 12, 0.85)";
    const centerX = width / 2;
    const centerY = height / 2;
    ctx.strokeText(text, centerX, centerY);
    ctx.shadowBlur = 0;
    ctx.fillText(text, centerX, centerY);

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
    sprite.scale.set(3.5, 1.8, 1);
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

    const labelScale = Math.max(labelScaleFactor, 0.01);
    const labelOffset = Math.max(0.2, labelScale * 0.4);
    const baseY = (this.gridBaseY ?? bounds.min.y) + 0.06;

    const eastMin = rawExtents?.east?.min ?? bounds.min.x;
    const eastMax = rawExtents?.east?.max ?? bounds.max.x;
    const northMin = rawExtents?.north?.min ?? -bounds.max.z;
    const northMax = rawExtents?.north?.max ?? -bounds.min.z;

    const chooseStep = (range) => {
      if (!Number.isFinite(range) || range <= 0) return 1;
      if (range > 500) return 50;
      if (range > 200) return 20;
      if (range > 100) return 10;
      if (range > 40) return 5;
      if (range > 20) return 2;
      return 1;
    };

    const formatValue = (value, step) => {
      if (!Number.isFinite(value)) return "0";
      const absStep = Math.max(Math.abs(step), 1);
      if (absStep >= 100) return Math.round(value).toString();
      if (absStep >= 10) return value.toFixed(1);
      if (absStep >= 1) return value.toFixed(2);
      return value.toFixed(3);
    };

    const eastStep = chooseStep(eastMax - eastMin);
    const northStep = chooseStep(northMax - northMin);

    const labelFrontZ = bounds.max.z + labelOffset;
    const labelBackX = bounds.min.x - labelOffset;

    const toWorldX = (rawEast) => (options.flipEast ? -rawEast : rawEast);
    const toWorldZ = (rawNorth) => (options.flipNorth ? rawNorth : -rawNorth);

    const eastStart = Math.floor(eastMin / eastStep) * eastStep;
    const eastEnd = Math.ceil(eastMax / eastStep) * eastStep;
    let eastCount = 0;
    for (let value = eastStart; value <= eastEnd && eastCount < 400; value += eastStep) {
      if (value < eastMin - 1e-6 || value > eastMax + 1e-6) continue;
      const worldX = toWorldX(value);
      const formatted = formatValue(value, eastStep);
      const sprite = this.createTextSprite(`E ${value >= 0 ? "+" : ""}${formatted}`);
      sprite.scale.multiplyScalar(labelScale);
      sprite.position.set(worldX, baseY, labelFrontZ);
      this.gridLabels.add(sprite);
      eastCount += 1;
    }

    const northStart = Math.floor(northMin / northStep) * northStep;
    const northEnd = Math.ceil(northMax / northStep) * northStep;
    let northCount = 0;
    for (let value = northStart; value <= northEnd && northCount < 400; value += northStep) {
      if (value < northMin - 1e-6 || value > northMax + 1e-6) continue;
      const worldZ = toWorldZ(value);
      const formatted = formatValue(value, northStep);
      const sprite = this.createTextSprite(`N ${value >= 0 ? "+" : ""}${formatted}`);
      sprite.scale.multiplyScalar(labelScale);
      sprite.position.set(labelBackX, baseY, worldZ);
      this.gridLabels.add(sprite);
      northCount += 1;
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

    const spanX = Math.max(size.x, 1);
    const spanZ = Math.max(size.z, 1);

    const baseY = Number.isFinite(bounds.min.y) ? bounds.min.y - 0.02 : center.y - spanZ * 0.5;
    this.gridBaseY = baseY;

    if (this.axesHelper) {
      const axisScale = Math.max(Math.max(spanX, spanZ) / SPREAD, 0.5);
      this.axesHelper.position.set(center.x, baseY, center.z);
      this.axesHelper.scale.setScalar(axisScale);
    }

    let minX = Math.floor(bounds.min.x);
    let maxX = Math.ceil(bounds.max.x);
    let minZ = Math.floor(bounds.min.z);
    let maxZ = Math.ceil(bounds.max.z);

    if (maxX - minX < 1) {
      minX -= 1;
      maxX += 1;
    }
    if (maxZ - minZ < 1) {
      minZ -= 1;
      maxZ += 1;
    }

    this.rebuildGridLines(minX, maxX, minZ, maxZ, baseY);
    this.updateGridLabels(bounds, rawExtents, options, labelScaleFactor);
  }

  updateCameraFrame(bounds, { force = false } = {}) {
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

    if (!force) {
      return;
    }

    if (this.cameraView === "free") {
      const distance = Math.max(this.sceneRadius * 3, 25);
      const offsetDirection = new THREE.Vector3(1, 0.8, 1).normalize();
      const offset = offsetDirection.multiplyScalar(distance);

      this.cameraMode = "perspective";
      this.activeCamera = this.perspectiveCamera;
      this.controls.object = this.activeCamera;
      this.perspectiveCamera.position.copy(center).add(offset);
      this.controls.enableRotate = true;
      this.controls.target.copy(center);
      this.perspectiveCamera.lookAt(center);
      this.controls.update();
      this.saveCurrentCameraState();
      return;
    }

    this.applyView(this.cameraView);
    this.saveCurrentCameraState();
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
      this.disposeGridLines();
      this.clearGridLabels();
      this.lastBounds = null;
      this.lastRawExtents = null;
      this.shouldFrameNextUpdate = true;
      this.cameraInitialized = false;
      return;
    }

    const {
      xColumn,
      yColumn,
      zColumn,
      categoryColumn,
      layerColumn,
      categoryStyles = {},
      layerStyles = {},
      colorMode = "category",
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

      let styleMap = categoryStyles;
      let styleKey = categoryValue;

      if (colorMode === "layer" && layerColumn) {
        styleMap = layerStyles || {};
        styleKey = String(row[layerColumn] ?? "").trim();
      }

      const style =
        (styleKey && styleMap?.[styleKey]) ||
        styleMap?.__default__ || {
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
      this.disposeGridLines();
      this.clearGridLabels();
      this.lastBounds = null;
      this.lastRawExtents = null;
      this.shouldFrameNextUpdate = true;
      this.cameraInitialized = false;
      return;
    }

    this.lastBounds = worldBounds.clone();
    this.lastRawExtents = {
      east: { ...rawExtents.east },
      north: { ...rawExtents.north },
      elevation: { ...rawExtents.elevation }
    };

    const shouldFrame = this.shouldFrameNextUpdate || !this.cameraInitialized;
    this.updateGroundPlane(this.lastBounds, this.lastRawExtents, this.lastFlipOptions, this.labelScaleFactor);
    this.updateCameraFrame(this.lastBounds, { force: shouldFrame });
    if (shouldFrame) {
      this.shouldFrameNextUpdate = false;
      this.cameraInitialized = true;
    }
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
