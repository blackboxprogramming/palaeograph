import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { coerceNumber } from "./csvLoader.js";

const DEFAULT_COLOR = "#6ea1ff";
const SPREAD = 60;

export class SceneManager {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x787878);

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
    this.lastFlipOptions = { flipEast: false, flipNorth: false, flipElevation: false };
    this.cameraInitialized = false;

    this.backgroundColor = new THREE.Color(0x787878);
    this.scene.background = this.backgroundColor.clone();
    this.gridSpacing = 1;
    this.gridColor = new THREE.Color(0xb4ccff);
    this.gridMajorColor = this.gridColor.clone().lerp(new THREE.Color(0xffffff), 0.35);
    this.appliedGridStep = this.gridSpacing;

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
    this.controls.addEventListener("start", () => {
      if (this.cameraView !== "free") {
        this.setCameraView("free");
      }
    });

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

    this.importGroup = new THREE.Group();
    this.scene.add(this.importGroup);
    this.importBounds = null;
    this.importEntries = [];
    this.importOrientation = { forward: "+Y", up: "+Z" };
    this.importOrientationMatrix =
      this.computeOrientationMatrix(this.importOrientation) || new THREE.Matrix4().identity();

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
      const currentPosition = this.activeCamera.position.clone();
      const currentTarget = this.controls.target.clone();
      this.cameraView = "free";
      this.controls.enableRotate = true;
      if (this.cameraMode === "orthographic") {
        this.cameraMode = "perspective";
        this.activeCamera = this.perspectiveCamera;
        this.controls.object = this.activeCamera;
        this.perspectiveCamera.position.copy(currentPosition);
        this.controls.target.copy(currentTarget);
        this.perspectiveCamera.up.set(0, 1, 0);
        this.perspectiveCamera.lookAt(currentTarget);
        this.handleResize();
      }
      this.controls.update();
      this.saveCurrentCameraState();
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

  setBackgroundColor(hex) {
    try {
      this.backgroundColor = new THREE.Color(hex);
      this.scene.background = this.backgroundColor.clone();
    } catch (error) {
      // ignore invalid colors
    }
  }

  setGridColor(hex) {
    try {
      this.gridColor = new THREE.Color(hex);
      this.gridMajorColor = this.gridColor.clone().lerp(new THREE.Color(0xffffff), 0.35);
      if (this.lastBounds && this.lastRawExtents) {
        this.updateGroundPlane(this.lastBounds, this.lastRawExtents, this.lastFlipOptions, this.labelScaleFactor);
      }
    } catch (error) {
      // ignore invalid colors
    }
  }

  setGridSpacing(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      return;
    }
    if (Math.abs(numeric - this.gridSpacing) < 1e-6) {
      return;
    }
    this.gridSpacing = numeric;
    if (this.lastBounds && this.lastRawExtents) {
      this.updateGroundPlane(this.lastBounds, this.lastRawExtents, this.lastFlipOptions, this.labelScaleFactor);
    }
  }

  cloneRawExtents(raw) {
    if (!raw) return null;
    return {
      east: { min: raw.east.min, max: raw.east.max },
      north: { min: raw.north.min, max: raw.north.max },
      elevation: { min: raw.elevation.min, max: raw.elevation.max }
    };
  }

  rawExtentsFromBounds(bounds) {
    if (!bounds) return null;
    return {
      east: { min: bounds.min.x, max: bounds.max.x },
      north: { min: -bounds.max.z, max: -bounds.min.z },
      elevation: { min: bounds.min.y, max: bounds.max.y }
    };
  }

  mergeRawExtents(target, source) {
    if (!source) return target;
    if (!target) {
      return this.cloneRawExtents(source);
    }
    target.east.min = Math.min(target.east.min, source.east.min);
    target.east.max = Math.max(target.east.max, source.east.max);
    target.north.min = Math.min(target.north.min, source.north.min);
    target.north.max = Math.max(target.north.max, source.north.max);
    target.elevation.min = Math.min(target.elevation.min, source.elevation.min);
    target.elevation.max = Math.max(target.elevation.max, source.elevation.max);
    return target;
  }

  combineBounds(bounds) {
    let combined = bounds ? bounds.clone() : null;
    if (this.importBounds) {
      combined = combined ? combined.union(this.importBounds) : this.importBounds.clone();
    }
    return combined;
  }

  combineRawExtents(rawExtents) {
    let combined = rawExtents ? this.cloneRawExtents(rawExtents) : null;
    if (this.importBounds) {
      combined = this.mergeRawExtents(combined, this.rawExtentsFromBounds(this.importBounds));
    }
    return combined;
  }

  reframeToCombinedBounds() {
    const combinedBounds = this.combineBounds(null);
    const combinedRaw = this.combineRawExtents(null) || this.rawExtentsFromBounds(this.importBounds);
    if (!combinedBounds || !combinedRaw) return;
    this.lastBounds = combinedBounds.clone();
    this.lastRawExtents = combinedRaw;
    this.updateGroundPlane(combinedBounds, combinedRaw, this.lastFlipOptions, this.labelScaleFactor);
    this.updateCameraFrame(combinedBounds, { force: true });
    this.shouldFrameNextUpdate = false;
    this.cameraInitialized = true;
  }

  parseAxisSelection(value, fallbackAxis, fallbackSign = 1) {
    const fallback = {
      axis: fallbackAxis,
      sign: fallbackSign >= 0 ? 1 : -1
    };
    if (typeof value !== "string") {
      return fallback;
    }
    const trimmed = value.trim().toUpperCase();
    if (!trimmed) {
      return fallback;
    }
    let sign = 1;
    let axis = trimmed;
    if (trimmed.startsWith("-")) {
      sign = -1;
      axis = trimmed.slice(1);
    } else if (trimmed.startsWith("+")) {
      axis = trimmed.slice(1);
    }
    if (!axis || !"XYZ".includes(axis)) {
      return fallback;
    }
    return { axis, sign };
  }

  normalizeOrientation(options = {}, fallback = this.importOrientation) {
    const base = fallback || { forward: "+Y", up: "+Z" };
    const forwardInfo = this.parseAxisSelection(options.forwardAxis ?? options.forward ?? base.forward, "Y", 1);
    const upInfo = this.parseAxisSelection(options.upAxis ?? options.up ?? base.up, "Z", 1);
    if (forwardInfo.axis === upInfo.axis) {
      return null;
    }
    return {
      forward: `${forwardInfo.sign >= 0 ? "+" : "-"}${forwardInfo.axis}`,
      up: `${upInfo.sign >= 0 ? "+" : "-"}${upInfo.axis}`
    };
  }

  computeOrientationMatrix(orientation) {
    const normalized = orientation || this.importOrientation || { forward: "+Y", up: "+Z" };
    const forwardInfo = this.parseAxisSelection(normalized.forward, "Y", 1);
    const upInfo = this.parseAxisSelection(normalized.up, "Z", 1);
    if (forwardInfo.axis === upInfo.axis) {
      return null;
    }

    const worldForward = new THREE.Vector3(0, 0, -1);
    const worldUp = new THREE.Vector3(0, 1, 0);

    const axisMap = {
      X: null,
      Y: null,
      Z: null
    };

    axisMap[forwardInfo.axis] = worldForward.clone().multiplyScalar(forwardInfo.sign >= 0 ? 1 : -1);
    axisMap[upInfo.axis] = worldUp.clone().multiplyScalar(upInfo.sign >= 0 ? 1 : -1);

    const derivedAxis = ["X", "Y", "Z"].find((axis) => axis !== forwardInfo.axis && axis !== upInfo.axis);
    if (derivedAxis === "X") {
      if (!axisMap.Y || !axisMap.Z) {
        return null;
      }
      axisMap.X = axisMap.Y.clone().cross(axisMap.Z);
    } else if (derivedAxis === "Y") {
      if (!axisMap.Z || !axisMap.X) {
        return null;
      }
      axisMap.Y = axisMap.Z.clone().cross(axisMap.X);
    } else if (derivedAxis === "Z") {
      if (!axisMap.X || !axisMap.Y) {
        return null;
      }
      axisMap.Z = axisMap.X.clone().cross(axisMap.Y);
    }

    const vectors = [axisMap.X, axisMap.Y, axisMap.Z];
    if (vectors.some((vec) => !vec || vec.lengthSq() < 1e-8)) {
      return null;
    }

    vectors.forEach((vec) => vec.normalize());

    const handedness = new THREE.Vector3()
      .copy(axisMap.X)
      .cross(axisMap.Y)
      .dot(axisMap.Z);
    if (handedness < 0 && derivedAxis && axisMap[derivedAxis]) {
      // Flip the derived axis to preserve right-handed orientation.
      axisMap[derivedAxis].negate();
    }

    const matrix = new THREE.Matrix4();
    matrix.makeBasis(axisMap.X, axisMap.Y, axisMap.Z);
    return matrix;
  }

  rebuildImportedObjects() {
    const orientationMatrix = this.computeOrientationMatrix(this.importOrientation);
    if (!orientationMatrix) {
      return "invalid";
    }
    this.importOrientationMatrix = orientationMatrix;

    this.importGroup.clear();
    this.importBounds = null;

    if (!this.importEntries.length) {
      this.requestFrame();
      return "empty";
    }

    this.importEntries.forEach((entry) => {
      if (!entry?.original) return;
      const oriented = entry.original.clone(true);
      oriented.applyMatrix4(this.importOrientationMatrix);
      oriented.updateMatrixWorld(true);
      entry.oriented = oriented;
      this.importGroup.add(oriented);

      const bounds = new THREE.Box3().setFromObject(oriented);
      if (!bounds.isEmpty()) {
        this.importBounds = this.importBounds ? this.importBounds.union(bounds) : bounds.clone();
      }
    });

    if (this.importBounds) {
      this.reframeToCombinedBounds();
    }
    this.requestFrame();
    return "updated";
  }

  setImportOrientation(options, { force = false } = {}) {
    const normalized = this.normalizeOrientation(options);
    if (!normalized) {
      return "invalid";
    }
    const previousOrientation = { ...(this.importOrientation || { forward: "+Y", up: "+Z" }) };
    const same =
      normalized.forward === this.importOrientation.forward &&
      normalized.up === this.importOrientation.up;
    if (same && !force) {
      return "unchanged";
    }
    if (!same) {
      this.importOrientation = normalized;
    }
    const rebuildResult = this.rebuildImportedObjects();
    if (rebuildResult === "invalid") {
      if (!same) {
        this.importOrientation = previousOrientation;
      }
      return "invalid";
    }
    if (!same) {
      return rebuildResult === "empty" ? "no-import" : "updated";
    }
    if (rebuildResult === "empty") {
      return "no-import";
    }
    return "reapplied";
  }

  addImportedObject(object, orientationOptions = null) {
    if (!object) return;
    const normalized = orientationOptions ? this.normalizeOrientation(orientationOptions) : null;
    if (normalized) {
      this.importOrientation = normalized;
    }
    object.updateMatrixWorld(true);
    this.importEntries.push({ original: object, oriented: null });
    this.rebuildImportedObjects();
  }

  rebuildGridLines(minX, maxX, minZ, maxZ, baseY) {
    this.disposeGridLines();
    this.gridMajorLines = null;

    const baseSpacing = Math.max(this.gridSpacing, 0.0001);
    const rangeX = Math.max(maxX - minX, baseSpacing);
    const rangeZ = Math.max(maxZ - minZ, baseSpacing);

    const maxLines = 2000;
    let stepMultiplier = 1;
    while ((rangeX / (baseSpacing * stepMultiplier) + rangeZ / (baseSpacing * stepMultiplier)) > maxLines) {
      stepMultiplier *= 2;
    }
    const step = baseSpacing * stepMultiplier;
    this.appliedGridStep = step;
    const majorStep = step * 5;
    const epsilon = 1e-6;

    const startX = Math.floor(minX / step) * step;
    const endX = Math.ceil(maxX / step) * step;
    const startZ = Math.floor(minZ / step) * step;
    const endZ = Math.ceil(maxZ / step) * step;

    const positions = [];
    const xCount = Math.max(0, Math.ceil((endX - startX) / step));
    const zCount = Math.max(0, Math.ceil((endZ - startZ) / step));

    for (let i = 0; i <= xCount; i += 1) {
      const x = startX + i * step;
      positions.push(x, baseY, startZ, x, baseY, endZ);
    }
    for (let i = 0; i <= zCount; i += 1) {
      const z = startZ + i * step;
      positions.push(startX, baseY, z, endX, baseY, z);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));

    const color = this.gridColor.clone();
    const material = new THREE.LineBasicMaterial({
      color,
      transparent: true,
      opacity: 0.6
    });

    this.gridLines = new THREE.LineSegments(geometry, material);
    this.gridGroup.add(this.gridLines);

    const majorPositions = [];
    const isMajor = (value) => Math.abs((value / majorStep) - Math.round(value / majorStep)) < epsilon;

    for (let i = 0; i <= xCount; i += 1) {
      const x = startX + i * step;
      if (!isMajor(x)) continue;
      majorPositions.push(x, baseY, startZ, x, baseY, endZ);
    }
    for (let i = 0; i <= zCount; i += 1) {
      const z = startZ + i * step;
      if (!isMajor(z)) continue;
      majorPositions.push(startX, baseY, z, endX, baseY, z);
    }

    if (majorPositions.length > 0) {
      const majorGeometry = new THREE.BufferGeometry();
      majorGeometry.setAttribute("position", new THREE.Float32BufferAttribute(majorPositions, 3));
      const majorMaterial = new THREE.LineBasicMaterial({
        color: this.gridMajorColor.clone(),
        transparent: true,
        opacity: 0.85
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

    const spacing = Math.max(this.appliedGridStep || this.gridSpacing, 0.0001);
    const maxLabels = 200;
    const computeStep = (range) => {
      if (!Number.isFinite(range) || range <= 0) return spacing;
      let step = spacing;
      while (range / step > maxLabels) {
        step *= 2;
      }
      return step;
    };

    const formatValue = (value, step) => {
      if (!Number.isFinite(value)) return "0";
      const absStep = Math.max(Math.abs(step), spacing);
      if (absStep >= 500) return Math.round(value).toString();
      if (absStep >= 100) return value.toFixed(0);
      if (absStep >= 10) return value.toFixed(1);
      if (absStep >= 1) return value.toFixed(2);
      return value.toFixed(3);
    };

    const eastStep = computeStep(eastMax - eastMin);
    const northStep = computeStep(northMax - northMin);

    const labelFrontZ = bounds.max.z + labelOffset;
    const labelBackX = bounds.min.x - labelOffset;

    const toWorldX = (rawEast) => (options.flipEast ? -rawEast : rawEast);
    const toWorldZ = (rawNorth) => (options.flipNorth ? rawNorth : -rawNorth);

    const eastStart = Math.floor(eastMin / eastStep) * eastStep;
    const eastEnd = Math.ceil(eastMax / eastStep) * eastStep;
    const eastSteps = Math.max(0, Math.ceil((eastEnd - eastStart) / eastStep));
    for (let i = 0; i <= eastSteps; i += 1) {
      const value = eastStart + i * eastStep;
      if (value < eastMin - 1e-6 || value > eastMax + 1e-6) continue;
      const worldX = toWorldX(value);
      const formatted = formatValue(value, eastStep);
      const sprite = this.createTextSprite(`${value >= 0 ? "+" : ""}${formatted}`);
      sprite.scale.multiplyScalar(labelScale);
      sprite.position.set(worldX, baseY, labelFrontZ);
      this.gridLabels.add(sprite);
    }

    const northStart = Math.floor(northMin / northStep) * northStep;
    const northEnd = Math.ceil(northMax / northStep) * northStep;
    const northSteps = Math.max(0, Math.ceil((northEnd - northStart) / northStep));
    for (let i = 0; i <= northSteps; i += 1) {
      const value = northStart + i * northStep;
      if (value < northMin - 1e-6 || value > northMax + 1e-6) continue;
      const worldZ = toWorldZ(value);
      const formatted = formatValue(value, northStep);
      const sprite = this.createTextSprite(`${value >= 0 ? "+" : ""}${formatted}`);
      sprite.scale.multiplyScalar(labelScale);
      sprite.position.set(labelBackX, baseY, worldZ);
      this.gridLabels.add(sprite);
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

    const normalizedRaw = rawExtents ? this.cloneRawExtents(rawExtents) : this.rawExtentsFromBounds(bounds);
    if (!normalizedRaw) {
      return;
    }

    if (this.axesHelper) {
      const axisScale = Math.max(Math.max(spanX, spanZ) / SPREAD, 0.5);
      this.axesHelper.position.set(center.x, baseY, center.z);
      this.axesHelper.scale.setScalar(axisScale);
    }

    const spacing = Math.max(this.gridSpacing, 0.0001);
    let minX = Math.floor(bounds.min.x / spacing) * spacing;
    let maxX = Math.ceil(bounds.max.x / spacing) * spacing;
    let minZ = Math.floor(bounds.min.z / spacing) * spacing;
    let maxZ = Math.ceil(bounds.max.z / spacing) * spacing;

    if (maxX - minX < 1) {
      minX -= 1;
      maxX += 1;
    }
    if (maxZ - minZ < 1) {
      minZ -= 1;
      maxZ += 1;
    }

    this.rebuildGridLines(minX, maxX, minZ, maxZ, baseY);
    this.updateGridLabels(bounds, normalizedRaw, options, labelScaleFactor);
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
    this.lastFlipOptions = { flipEast, flipNorth, flipElevation };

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
      if (this.importBounds) {
        this.reframeToCombinedBounds();
      }
      return;
    }

    const combinedBounds = this.combineBounds(worldBounds);
    const combinedRawExtents = this.combineRawExtents(rawExtents);

    this.lastBounds = combinedBounds.clone();
    this.lastRawExtents = this.cloneRawExtents(combinedRawExtents);

    const shouldFrame = this.shouldFrameNextUpdate || !this.cameraInitialized;
    this.updateGroundPlane(combinedBounds, combinedRawExtents, this.lastFlipOptions, this.labelScaleFactor);
    this.updateCameraFrame(combinedBounds, { force: shouldFrame });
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
