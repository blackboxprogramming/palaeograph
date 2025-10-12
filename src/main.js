import * as THREE from "three";
import { OBJLoader } from "three/examples/jsm/loaders/OBJLoader.js";
import { MTLLoader } from "three/examples/jsm/loaders/MTLLoader.js";
import { parseCSV, inferBestNumericColumns, coerceNumber } from "./csvLoader.js";
import { SceneManager } from "./sceneManager.js";

const shapeOptions = [
  { value: "sphere", label: "Sphere" },
  { value: "cube", label: "Cube" },
  { value: "cone", label: "Cone" },
  { value: "pyramid", label: "Pyramid" }
];

const colorPalette = ["#6ea1ff", "#f47b67", "#f2d479", "#74d0a7", "#da8cff", "#b5f467"];

const dom = {
  fileInput: document.getElementById("csv-input"),
  objInput: document.getElementById("obj-input"),
  mtlInput: document.getElementById("mtl-input"),
  textureInput: document.getElementById("texture-input"),
  objForwardAxis: document.getElementById("obj-forward-axis"),
  objUpAxis: document.getElementById("obj-up-axis"),
  importObjButton: document.getElementById("import-obj"),
  dropzone: document.getElementById("dropzone"),
  status: document.getElementById("load-status"),
  xSelect: document.getElementById("x-column"),
  ySelect: document.getElementById("y-column"),
  zSelect: document.getElementById("z-column"),
  flipEast: document.getElementById("flip-east"),
  flipNorth: document.getElementById("flip-north"),
  flipElevation: document.getElementById("flip-elevation"),
  categorySelect: document.getElementById("category-column"),
  categoryConfig: document.getElementById("category-config"),
  categoryAll: document.getElementById("category-toggle-all"),
  colorMode: document.getElementById("color-mode"),
  layerSelect: document.getElementById("layer-column"),
  layerFilters: document.getElementById("layer-filters"),
  layerAll: document.getElementById("layer-toggle-all"),
  pointScale: document.getElementById("point-scale"),
  labelScale: document.getElementById("label-scale"),
  pointScaleMin: document.getElementById("point-scale-min"),
  pointScaleMax: document.getElementById("point-scale-max"),
  labelScaleMin: document.getElementById("label-scale-min"),
  labelScaleMax: document.getElementById("label-scale-max"),
  backgroundColor: document.getElementById("background-color"),
  gridColor: document.getElementById("grid-color"),
  gridSpacing: document.getElementById("grid-spacing"),
  exportVisiblePly: document.getElementById("export-ply-visible"),
  exportAllPly: document.getElementById("export-ply-all"),
  cameraModeButtons: Array.from(document.querySelectorAll("[data-camera-mode]")),
  cameraViewButtons: Array.from(document.querySelectorAll("[data-camera-view]"))
};

function createDefaultCategoryStyles() {
  return {
    __default__: { color: "#6ea1ff", geometry: "sphere" }
  };
}

const scene = new SceneManager();

const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

const axisVectors = {
  X: new THREE.Vector3(1, 0, 0),
  Y: new THREE.Vector3(0, 1, 0),
  Z: new THREE.Vector3(0, 0, 1)
};

function parseAxisOption(value, fallbackAxis = "Y", fallbackSign = 1) {
  const fallback = {
    axis: fallbackAxis,
    sign: fallbackSign >= 0 ? 1 : -1
  };
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim().toUpperCase();
  if (!trimmed) return fallback;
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

function computeOrientationQuaternion(forwardSelection, upSelection) {
  const forwardInfo = parseAxisOption(forwardSelection, "Y", 1);
  const upInfo = parseAxisOption(upSelection, "Z", 1);
  if (forwardInfo.axis === upInfo.axis) {
    return null;
  }

  const localForward = axisVectors[forwardInfo.axis].clone().multiplyScalar(forwardInfo.sign);
  const localUp = axisVectors[upInfo.axis].clone().multiplyScalar(upInfo.sign);

  if (Math.abs(localForward.dot(localUp)) > 0.999) {
    return null;
  }

  const targetForward = new THREE.Vector3(0, 0, -1);
  const targetUp = new THREE.Vector3(0, 1, 0);

  const alignForward = new THREE.Quaternion().setFromUnitVectors(localForward.clone().normalize(), targetForward);
  const rotatedUp = localUp.clone().normalize().applyQuaternion(alignForward);

  const axis = targetForward;
  const cross = new THREE.Vector3().copy(rotatedUp).cross(targetUp);
  const dot = THREE.MathUtils.clamp(rotatedUp.dot(targetUp), -1, 1);
  const angle = Math.acos(dot);
  const sign = cross.dot(axis) < 0 ? -1 : 1;
  const alignUp = new THREE.Quaternion().setFromAxisAngle(axis, angle * sign);

  return alignUp.multiply(alignForward).normalize();
}

function syncPointScaleControls() {
  let min = Number(state.mapping.pointScaleMin);
  let max = Number(state.mapping.pointScaleMax);
  if (!Number.isFinite(min)) min = 0;
  if (!Number.isFinite(max)) max = min + 1;
  if (min < 0) min = 0;
  if (max < min) {
    max = min;
  }
  state.mapping.pointScaleMin = min;
  state.mapping.pointScaleMax = max;
  if (dom.pointScaleMin) dom.pointScaleMin.value = String(min);
  if (dom.pointScaleMax) dom.pointScaleMax.value = String(max);
  if (dom.pointScale) {
    dom.pointScale.min = String(min);
    dom.pointScale.max = String(Math.max(max, min));
    const span = Math.max(Math.abs(max - min), 0);
    const step = span > 0 ? span / 100 : 0.01;
    dom.pointScale.step = step.toFixed(6);
    state.mapping.pointScale = clamp(
      Number(state.mapping.pointScale),
      min,
      Math.max(max, min)
    );
    dom.pointScale.value = String(state.mapping.pointScale);
    scene.setPointScaleFactor(state.mapping.pointScale);
  }
}

function syncLabelScaleControls() {
  let min = Number(state.mapping.labelScaleMin);
  let max = Number(state.mapping.labelScaleMax);
  if (!Number.isFinite(min)) min = 0;
  if (!Number.isFinite(max)) max = min + 1;
  if (min < 0) min = 0;
  if (max < min) {
    max = min;
  }
  state.mapping.labelScaleMin = min;
  state.mapping.labelScaleMax = max;
  if (dom.labelScaleMin) dom.labelScaleMin.value = String(min);
  if (dom.labelScaleMax) dom.labelScaleMax.value = String(max);
  if (dom.labelScale) {
    dom.labelScale.min = String(min);
    dom.labelScale.max = String(Math.max(max, min));
    const span = Math.max(Math.abs(max - min), 0);
    const step = span > 0 ? span / 100 : 0.01;
    dom.labelScale.step = step.toFixed(6);
    state.mapping.labelScale = clamp(
      Number(state.mapping.labelScale),
      min,
      Math.max(max, min)
    );
    dom.labelScale.value = String(state.mapping.labelScale);
    scene.setLabelScaleFactor(state.mapping.labelScale);
  }
}

const state = {
  dataset: null,
  columnStats: [],
  mapping: {
    xColumn: "",
    yColumn: "",
    zColumn: "",
    categoryColumn: "",
    layerColumn: "",
    categoryStyles: createDefaultCategoryStyles(),
    layerStyles: createDefaultCategoryStyles(),
    visibleLayers: null,
    categoryUniverse: new Set(),
    visibleCategories: null,
    flipEast: false,
    flipNorth: false,
    flipElevation: false,
    colorMode: "category",
    backgroundColor: "#787878",
    gridColor: "#b4ccff",
    gridSpacing: 1,
    pointScale: 1,
    pointScaleMin: 0,
    pointScaleMax: 1,
    labelScale: 1,
    labelScaleMin: 0,
    labelScaleMax: 1
  },
  cameraMode: "perspective",
  cameraView: "free",
  objImport: {
    forwardAxis: "+Y",
    upAxis: "+Z"
  }
};

if (dom.objForwardAxis) {
  dom.objForwardAxis.value = state.objImport.forwardAxis;
}
if (dom.objUpAxis) {
  dom.objUpAxis.value = state.objImport.upAxis;
}

function setStatus(message) {
  if (!dom.status) return;
  dom.status.textContent = message ?? "";
}

function resetUI() {
  state.mapping.colorMode = "category";
  state.mapping.categoryStyles = createDefaultCategoryStyles();
  state.mapping.layerStyles = createDefaultCategoryStyles();
  state.mapping.categoryUniverse = new Set();
  state.mapping.visibleCategories = null;
  state.mapping.xColumn = "";
  state.mapping.yColumn = "";
  state.mapping.zColumn = "";
  state.mapping.categoryColumn = "";
  state.mapping.layerColumn = "";
  state.mapping.visibleLayers = null;
  state.mapping.pointScaleMin = 0;
  state.mapping.pointScaleMax = 1;
  state.mapping.pointScale = 1;
  state.mapping.labelScaleMin = 0;
  state.mapping.labelScaleMax = 1;
  state.mapping.labelScale = 1;
  populateSelect(dom.xSelect, []);
  populateSelect(dom.ySelect, []);
  populateSelect(dom.zSelect, []);
  populateSelect(dom.categorySelect, []);
  populateSelect(dom.layerSelect, []);
  dom.categoryConfig.innerHTML = "<p class=\"empty-hint\">Load a dataset to configure categories.</p>";
  dom.layerFilters.innerHTML = "<p class=\"empty-hint\">Select a layer column to filter.</p>";
  if (dom.categoryAll) {
    dom.categoryAll.checked = true;
    dom.categoryAll.indeterminate = false;
    dom.categoryAll.disabled = true;
  }
  if (dom.layerAll) {
    dom.layerAll.checked = true;
    dom.layerAll.indeterminate = false;
    dom.layerAll.disabled = true;
  }
  state.mapping.pointScale = clamp(state.mapping.pointScale, state.mapping.pointScaleMin, state.mapping.pointScaleMax);
  state.mapping.labelScale = clamp(state.mapping.labelScale, state.mapping.labelScaleMin, state.mapping.labelScaleMax);
  if (dom.colorMode) dom.colorMode.value = state.mapping.colorMode;
  syncPointScaleControls();
  syncLabelScaleControls();
  if (dom.backgroundColor) dom.backgroundColor.value = state.mapping.backgroundColor;
  if (dom.gridColor) dom.gridColor.value = state.mapping.gridColor;
  if (dom.gridSpacing) dom.gridSpacing.value = String(state.mapping.gridSpacing);
  scene.setBackgroundColor(state.mapping.backgroundColor);
  scene.setGridColor(state.mapping.gridColor);
  scene.setGridSpacing(state.mapping.gridSpacing);
  if (dom.categoryAll) {
    dom.categoryAll.disabled = state.mapping.colorMode !== "category";
    if (dom.categoryAll.disabled) {
      dom.categoryAll.checked = true;
      dom.categoryAll.indeterminate = false;
    }
  }
  if (dom.flipEast) dom.flipEast.checked = state.mapping.flipEast;
  if (dom.flipNorth) dom.flipNorth.checked = state.mapping.flipNorth;
  if (dom.flipElevation) dom.flipElevation.checked = state.mapping.flipElevation;
  setStatus("");
  updateCameraButtons();
}

function populateSelect(selectEl, options, placeholder = "Select column") {
  if (!selectEl) return;
  const current = selectEl.value;
  selectEl.innerHTML = "";

  const defaultOption = document.createElement("option");
  defaultOption.value = "";
  defaultOption.textContent = placeholder;
  selectEl.appendChild(defaultOption);

  options.forEach((option) => {
    const opt = document.createElement("option");
    opt.value = option.value || option;
    opt.textContent = option.label || option;
    selectEl.appendChild(opt);
  });

  if (options.some((option) => (option.value || option) === current)) {
    selectEl.value = current;
  }
}

function autoAssignAxes() {
  const headers = state.dataset?.headers ?? [];
  const normalized = new Map();
  headers.forEach((header) => {
    const key = header.trim().toLowerCase();
    if (!normalized.has(key)) {
      normalized.set(key, header);
    }
  });

  const inferred = inferBestNumericColumns(state.columnStats).filter(Boolean);
  const available = [...inferred];
  const takeNext = () => (available.length ? available.shift() : "");
  const removeFromAvailable = (column) => {
    const index = available.indexOf(column);
    if (index !== -1) {
      available.splice(index, 1);
    }
  };

  const preferred = {
    x: normalized.get("x") || "",
    y: normalized.get("y") || "",
    z: normalized.get("z") || ""
  };

  removeFromAvailable(preferred.x);
  removeFromAvailable(preferred.y);
  removeFromAvailable(preferred.z);

  const pickColumn = (key) => {
    if (preferred[key]) return preferred[key];
    return takeNext();
  };

  state.mapping.xColumn = pickColumn("x");
  state.mapping.yColumn = pickColumn("y");
  state.mapping.zColumn = pickColumn("z");

  if (dom.xSelect) dom.xSelect.value = state.mapping.xColumn;
  if (dom.ySelect) dom.ySelect.value = state.mapping.yColumn;
  if (dom.zSelect) dom.zSelect.value = state.mapping.zColumn;
}

function handleFileList(fileList) {
  const file = fileList?.[0];
  if (!file) return;
  setStatus("Parsing CSV...");
  parseCSV(file)
    .then((result) => {
      state.dataset = {
        rows: result.rows,
        headers: result.headers
      };
      state.columnStats = result.columnStats;
      state.mapping.categoryStyles = createDefaultCategoryStyles();
      state.mapping.categoryColumn = "";
      state.mapping.layerColumn = "";
      state.mapping.visibleLayers = null;
      state.mapping.categoryUniverse = new Set();
      state.mapping.visibleCategories = null;
      state.mapping.layerStyles = createDefaultCategoryStyles();
      state.mapping.colorMode = "category";
      if (dom.colorMode) dom.colorMode.value = state.mapping.colorMode;
      state.mapping.pointScale = 1;
      state.mapping.pointScaleMin = 0;
      state.mapping.pointScaleMax = 1;
      state.mapping.labelScale = 1;
      state.mapping.labelScaleMin = 0;
      state.mapping.labelScaleMax = 1;
      syncPointScaleControls();
      syncLabelScaleControls();
      scene.requestFrame();
      setStatus(`Loaded ${result.rows.length} rows, ${result.headers.length} columns.`);
      refreshColumnSelects();
      autoAssignAxes();
      renderStyleConfig();
      renderLayerFilters();
      renderScene();
    })
    .catch((error) => {
      console.error(error);
      setStatus("Failed to parse CSV. Please check the file format.");
      resetUI();
    });
}

function refreshColumnSelects() {
  if (!state.dataset) {
    resetUI();
    return;
  }
  const options = state.dataset.headers.map((header) => ({ value: header, label: header }));
  populateSelect(dom.xSelect, options);
  populateSelect(dom.ySelect, options);
  populateSelect(dom.zSelect, options);
  populateSelect(dom.categorySelect, options, "Select category column");
  populateSelect(dom.layerSelect, options, "Select layer column");

  dom.categorySelect.value = state.mapping.categoryColumn || "";
  dom.layerSelect.value = state.mapping.layerColumn || "";
}

function renderStyleConfig() {
  const container = dom.categoryConfig;
  if (!container) return;

  const mode = state.mapping.colorMode;
  const dataset = state.dataset;

  if (dom.categoryAll) {
    const disabled = mode !== "category";
    dom.categoryAll.disabled = disabled;
    if (disabled) {
      dom.categoryAll.checked = true;
      dom.categoryAll.indeterminate = false;
      dom.categoryAll.onchange = null;
    }
  }

  if (!dataset) {
    container.innerHTML = "<p class=\"empty-hint\">Load a dataset to configure colors.</p>";
    return;
  }

  if (mode === "category") {
    const columnName = state.mapping.categoryColumn;
    if (!columnName) {
      container.innerHTML = "<p class=\"empty-hint\">Select a category column to style finds.</p>";
      state.mapping.categoryUniverse = new Set();
      state.mapping.visibleCategories = null;
      if (dom.categoryAll) {
        dom.categoryAll.disabled = true;
        dom.categoryAll.checked = true;
        dom.categoryAll.indeterminate = false;
      }
      return;
    }

    const stat = state.columnStats.find((column) => column.name === columnName);
    const values = stat ? [...stat.uniqueValues].sort((a, b) => String(a).localeCompare(String(b))) : [];
    if (!values.length) {
      container.innerHTML = "<p class=\"empty-hint\">No category values detected.</p>";
      state.mapping.categoryUniverse = new Set();
      state.mapping.visibleCategories = null;
      if (dom.categoryAll) {
        dom.categoryAll.disabled = true;
        dom.categoryAll.checked = true;
        dom.categoryAll.indeterminate = false;
      }
      return;
    }

    const allKeys = values.map((value) => String(value).trim());
    const previousUniverse = state.mapping.categoryUniverse;
    const previouslyHidden = new Set();
    if (previousUniverse && state.mapping.visibleCategories !== null) {
      previousUniverse.forEach((key) => {
        if (!state.mapping.visibleCategories.has(key)) {
          previouslyHidden.add(key);
        }
      });
    }

    state.mapping.categoryUniverse = new Set(allKeys);
    if (state.mapping.visibleCategories !== null) {
      state.mapping.visibleCategories = new Set(
        [...state.mapping.visibleCategories].filter((key) => state.mapping.categoryUniverse.has(key))
      );
      allKeys.forEach((key) => {
        if (!previouslyHidden.has(key)) {
          state.mapping.visibleCategories.add(key);
        }
      });
    }

    if (dom.categoryAll) {
      const visibleSet = state.mapping.visibleCategories;
      const total = allKeys.length;
      const allChecked = visibleSet === null ? true : allKeys.every((key) => visibleSet.has(key));
      const anyChecked = visibleSet === null ? total > 0 : allKeys.some((key) => visibleSet.has(key));
      dom.categoryAll.disabled = total === 0;
      dom.categoryAll.checked = allChecked;
      dom.categoryAll.indeterminate = !allChecked && anyChecked;
      dom.categoryAll.onchange = () => {
        if (dom.categoryAll.checked) {
          state.mapping.visibleCategories = null;
        } else {
          state.mapping.visibleCategories = new Set();
        }
        renderStyleConfig();
        renderScene();
      };
    }

    container.innerHTML = "";
    values.slice(0, 100).forEach((value, index) => {
      const key = String(value).trim();
      if (!state.mapping.categoryStyles[key]) {
        state.mapping.categoryStyles[key] = {
          geometry: shapeOptions[index % shapeOptions.length].value,
          color: colorPalette[index % colorPalette.length]
        };
      }

      const row = document.createElement("div");
      row.className = "category-row";

      const checkboxId = `category-${index}`;

      const toggle = document.createElement("input");
      toggle.type = "checkbox";
      toggle.id = checkboxId;
      toggle.checked = state.mapping.visibleCategories === null || state.mapping.visibleCategories.has(key);
      toggle.addEventListener("change", () => {
        if (state.mapping.visibleCategories === null) {
          state.mapping.visibleCategories = new Set(allKeys);
        }
        if (toggle.checked) {
          state.mapping.visibleCategories.add(key);
        } else {
          state.mapping.visibleCategories.delete(key);
        }
        renderStyleConfig();
        renderScene();
      });
      const toggleCell = document.createElement("div");
      toggleCell.className = "category-check";
      toggleCell.appendChild(toggle);
      row.appendChild(toggleCell);

      const label = document.createElement("label");
      label.className = "category-label";
      label.htmlFor = checkboxId;
      label.textContent = key || "(blank)";
      row.appendChild(label);

      const shapeSelect = document.createElement("select");
      shapeOptions.forEach((shape) => {
        const option = document.createElement("option");
        option.value = shape.value;
        option.textContent = shape.label;
        shapeSelect.appendChild(option);
      });
      shapeSelect.value = state.mapping.categoryStyles[key].geometry;
      shapeSelect.addEventListener("change", () => {
        state.mapping.categoryStyles[key].geometry = shapeSelect.value;
        renderScene();
      });
      row.appendChild(shapeSelect);

      const colorInput = document.createElement("input");
      colorInput.type = "color";
      colorInput.value = state.mapping.categoryStyles[key].color;
      colorInput.addEventListener("input", () => {
        state.mapping.categoryStyles[key].color = colorInput.value;
        renderScene();
      });
      row.appendChild(colorInput);

      container.appendChild(row);
    });

    if (values.length > 100) {
      const hint = document.createElement("p");
      hint.className = "empty-hint";
      hint.textContent = "Showing first 100 categories.";
      container.appendChild(hint);
    }

    return;
  }

  // Layer color mode
  const layerColumn = state.mapping.layerColumn;
  if (!layerColumn) {
    container.innerHTML = "<p class=\"empty-hint\">Select a layer column to colorize.</p>";
    return;
  }

  const layerStat = state.columnStats.find((column) => column.name === layerColumn);
  const layerValues = layerStat
    ? [...layerStat.uniqueValues].sort((a, b) => String(a).localeCompare(String(b)))
    : [];

  if (!layerValues.length) {
    container.innerHTML = "<p class=\"empty-hint\">No layer values detected.</p>";
    return;
  }

  const styleMap = state.mapping.layerStyles;
  layerValues.forEach((value, index) => {
    const key = String(value).trim();
    if (!styleMap[key]) {
      styleMap[key] = {
        geometry: shapeOptions[index % shapeOptions.length].value,
        color: colorPalette[index % colorPalette.length]
      };
    }
  });

  container.innerHTML = "";
  layerValues.slice(0, 150).forEach((value) => {
    const key = String(value).trim();

    const row = document.createElement("div");
    row.className = "category-row";

    const spacer = document.createElement("div");
    spacer.className = "category-check";
    row.appendChild(spacer);

    const label = document.createElement("span");
    label.className = "category-label";
    label.textContent = key || "(blank)";
    row.appendChild(label);

    const shapeSelect = document.createElement("select");
    shapeOptions.forEach((shape) => {
      const option = document.createElement("option");
      option.value = shape.value;
      option.textContent = shape.label;
      shapeSelect.appendChild(option);
    });
    shapeSelect.value = styleMap[key].geometry;
    shapeSelect.addEventListener("change", () => {
      styleMap[key].geometry = shapeSelect.value;
      renderScene();
    });
    row.appendChild(shapeSelect);

    const colorInput = document.createElement("input");
    colorInput.type = "color";
    colorInput.value = styleMap[key].color;
    colorInput.addEventListener("input", () => {
      styleMap[key].color = colorInput.value;
      renderScene();
    });
    row.appendChild(colorInput);

    container.appendChild(row);
  });

  if (layerValues.length > 150) {
    const hint = document.createElement("p");
    hint.className = "empty-hint";
    hint.textContent = "Showing first 150 entries.";
    container.appendChild(hint);
  }
}

function renderLayerFilters() {
  const columnName = state.mapping.layerColumn;
  if (!columnName || !state.dataset) {
    dom.layerFilters.innerHTML = "<p class=\"empty-hint\">Select a layer column to toggle strata.</p>";
    if (dom.layerAll) {
      dom.layerAll.checked = true;
      dom.layerAll.indeterminate = false;
      dom.layerAll.disabled = true;
    }
    state.mapping.visibleLayers = null;
    if (state.mapping.colorMode === "layer") {
      renderStyleConfig();
    }
    renderScene();
    return;
  }

  const stat = state.columnStats.find((column) => column.name === columnName);
  const values = stat ? [...stat.uniqueValues].sort((a, b) => String(a).localeCompare(String(b))) : [];
  if (!values.length) {
    dom.layerFilters.innerHTML = "<p class=\"empty-hint\">No layer values detected.</p>";
    if (dom.layerAll) {
      dom.layerAll.checked = true;
      dom.layerAll.indeterminate = false;
      dom.layerAll.disabled = true;
    }
    state.mapping.visibleLayers = null;
    if (state.mapping.colorMode === "layer") {
      renderStyleConfig();
    }
    renderScene();
    return;
  }

  const allKeys = values.map((value) => String(value).trim());

  if (dom.layerAll) {
    const visibleSet = state.mapping.visibleLayers;
    const total = allKeys.length;
    const allChecked = visibleSet === null ? true : allKeys.every((key) => visibleSet.has(key));
    const anyChecked = visibleSet === null ? total > 0 : allKeys.some((key) => visibleSet.has(key));
    dom.layerAll.disabled = total === 0;
    dom.layerAll.checked = allChecked;
    dom.layerAll.indeterminate = !allChecked && anyChecked;
    dom.layerAll.onchange = () => {
      if (dom.layerAll.checked) {
        state.mapping.visibleLayers = null;
      } else {
        state.mapping.visibleLayers = new Set();
      }
      renderLayerFilters();
    };
  }

  dom.layerFilters.innerHTML = "";
  values.slice(0, 200).forEach((value, index) => {
    const key = String(value).trim();
    const row = document.createElement("div");
    row.className = "layer-row";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked =
      state.mapping.visibleLayers === null || state.mapping.visibleLayers.has(key);
    const checkboxId = `layer-${index}`;
    checkbox.id = checkboxId;
    checkbox.addEventListener("change", () => {
      if (state.mapping.visibleLayers === null) {
        state.mapping.visibleLayers = new Set(allKeys);
      }
      if (checkbox.checked) {
        state.mapping.visibleLayers.add(key);
      } else {
        state.mapping.visibleLayers.delete(key);
      }
      renderLayerFilters();
    });

    const toggleWrapper = document.createElement("div");
    toggleWrapper.className = "layer-check";
    toggleWrapper.appendChild(checkbox);
    row.appendChild(toggleWrapper);

    const label = document.createElement("label");
    label.className = "layer-label";
    label.htmlFor = checkboxId;
    label.textContent = key || "(blank)";
    row.appendChild(label);

    dom.layerFilters.appendChild(row);
  });

  if (values.length > 200) {
    const hint = document.createElement("p");
    hint.className = "empty-hint";
    hint.textContent = "Showing first 200 layers.";
    dom.layerFilters.appendChild(hint);
  }

  if (state.mapping.colorMode === "layer") {
    renderStyleConfig();
  }
  renderScene();
}

function renderScene() {
  if (!state.dataset) {
    scene.clearPoints();
    return;
  }
  scene.updatePoints(state.dataset, {
    xColumn: state.mapping.xColumn,
    yColumn: state.mapping.yColumn,
    zColumn: state.mapping.zColumn,
    categoryColumn: state.mapping.categoryColumn,
    layerColumn: state.mapping.layerColumn,
    categoryStyles: state.mapping.categoryStyles,
    layerStyles: state.mapping.layerStyles,
    colorMode: state.mapping.colorMode,
    visibleLayers: state.mapping.visibleLayers ? new Set(state.mapping.visibleLayers) : null,
    visibleCategories: state.mapping.visibleCategories === null ? null : new Set(state.mapping.visibleCategories),
    flipEast: state.mapping.flipEast,
    flipNorth: state.mapping.flipNorth,
    flipElevation: state.mapping.flipElevation,
    pointScale: state.mapping.pointScale,
    labelScale: state.mapping.labelScale
  });
}

function ensureStyleEntry(map, key) {
  if (!key) {
    if (!map.__default__) {
      map.__default__ = {
        geometry: shapeOptions[0].value,
        color: colorPalette[0]
      };
    }
    return map.__default__;
  }
  if (!map[key]) {
    const existing = Object.keys(map).filter((k) => k !== "__default__");
    const index = existing.length;
    map[key] = {
      geometry: shapeOptions[index % shapeOptions.length].value,
      color: colorPalette[index % colorPalette.length]
    };
  }
  return map[key];
}

function hexToRgb(hex) {
  if (!hex) return { r: 255, g: 255, b: 255 };
  let value = hex.trim();
  if (value.startsWith("#")) value = value.slice(1);
  if (value.length === 3) {
    value = value.split("").map((c) => c + c).join("");
  }
  const int = parseInt(value, 16);
  if (Number.isNaN(int)) return { r: 255, g: 255, b: 255 };
  return {
    r: (int >> 16) & 255,
    g: (int >> 8) & 255,
    b: int & 255
  };
}

function formatFloat(value) {
  if (!Number.isFinite(value)) return "0";
  return Number(value).toFixed(6).replace(/\.0+$/, "").replace(/\.([0-9]*?)0+$/, ".$1");
}

function resolveRowStyle(row, index) {
  const { mapping } = state;
  const { colorMode, categoryColumn, layerColumn } = mapping;

  if (colorMode === "layer" && layerColumn) {
    const key = String(row[layerColumn] ?? "").trim();
    return ensureStyleEntry(mapping.layerStyles, key).color;
  }

  const categoryValue = categoryColumn ? String(row[categoryColumn] ?? "").trim() : "";
  return ensureStyleEntry(mapping.categoryStyles, categoryValue).color;
}

function collectPointsForExport({ visibleOnly }) {
  const dataset = state.dataset;
  if (!dataset) return [];

  const { mapping } = state;
  const {
    xColumn,
    yColumn,
    zColumn,
    categoryColumn,
    layerColumn,
    visibleCategories,
    visibleLayers,
    colorMode
  } = mapping;

  if (!xColumn || !yColumn || !zColumn) return [];

  const rows = dataset.rows;
  const results = [];
  const visibleLayerSet = visibleLayers && visibleOnly ? new Set(visibleLayers) : null;
  const visibleCategorySet = visibleCategories && visibleOnly ? new Set(visibleCategories) : null;

  rows.forEach((row, index) => {
    const east = coerceNumber(row[xColumn]);
    const north = coerceNumber(row[yColumn]);
    const elevation = coerceNumber(row[zColumn]);
    if (east === null || north === null || elevation === null) {
      return;
    }

    if (visibleOnly) {
      if (layerColumn && visibleLayerSet && !visibleLayerSet.has(String(row[layerColumn] ?? "").trim())) {
        return;
      }
      if (colorMode === "category" && visibleCategorySet) {
        const categoryValue = categoryColumn ? String(row[categoryColumn] ?? "").trim() : "";
        if (!visibleCategorySet.has(categoryValue)) {
          return;
        }
      }
    }

    const hexColor = resolveRowStyle(row, index) || "#ffffff";
    const { r, g, b } = hexToRgb(hexColor);

    results.push({
      x: east,
      y: north,
      z: elevation,
      r,
      g,
      b
    });
  });

  return results;
}

function exportPly({ visibleOnly }) {
  const points = collectPointsForExport({ visibleOnly });
  if (!points.length) {
    setStatus("No points available to export.");
    return;
  }

  const header = [
    "ply",
    "format ascii 1.0",
    `element vertex ${points.length}`,
    "property float x",
    "property float y",
    "property float z",
    "property uchar red",
    "property uchar green",
    "property uchar blue",
    "end_header"
  ].join("\n");

  const body = points
    .map((point) =>
      [formatFloat(point.x), formatFloat(point.y), formatFloat(point.z), point.r, point.g, point.b].join(" ")
    )
    .join("\n");

  const blob = new Blob([`${header}\n${body}\n`], { type: "model/x-ply" });
  const url = URL.createObjectURL(blob);
  const suffix = visibleOnly ? "visible" : "all";
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const filename = `paleograph-${suffix}-${timestamp}.ply`;

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 0);
  setStatus(`Exported ${visibleOnly ? "visible" : "all"} points to ${filename}`);
}

async function importObj() {
  if (!dom.objInput || dom.objInput.files.length === 0) {
    setStatus("Select an OBJ file to import.");
    return;
  }

  const objFile = dom.objInput.files[0];
  const mtlFile = dom.mtlInput?.files?.[0] ?? null;
  const textureFiles = dom.textureInput ? Array.from(dom.textureInput.files) : [];

  const urlMap = new Map();
  const cleanupUrls = [];
  const addFileUrl = (file) => {
    const url = URL.createObjectURL(file);
    cleanupUrls.push(url);
    urlMap.set(file.name.toLowerCase(), url);
    return url;
  };

  const objUrl = addFileUrl(objFile);
  if (mtlFile) addFileUrl(mtlFile);
  textureFiles.forEach(addFileUrl);

  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => {
    if (!url) return url;

    const lookup = (candidate) => {
      if (!candidate) return null;
      const decoded = decodeURIComponent(candidate).toLowerCase();
      return urlMap.get(decoded) || null;
    };

    try {
      // Handle already-resolved URLs such as blob: URIs that include the file name.
      const parsed = new URL(url, window.location.href);
      const pathname = parsed.pathname?.split("/").pop();
      const mapped = lookup(pathname);
      if (mapped) return mapped;
    } catch (_) {
      // Fall back to string heuristics for non-URL inputs.
    }

    const normalized = url.replace(/^\.\//, "");
    const parts = normalized.split(/[\\/]/);
    const mapped = lookup(parts.pop() ?? normalized);
    return mapped || url;
  });

  const objLoader = new OBJLoader(manager);

  try {
    setStatus(`Importing OBJ “${objFile.name}”…`);
    if (mtlFile) {
      const mtlLoader = new MTLLoader(manager);
      const materialUrl = urlMap.get(mtlFile.name.toLowerCase());
      if (materialUrl) {
        const materials = await mtlLoader.loadAsync(materialUrl);
        materials.preload();
        objLoader.setMaterials(materials);
      }
    }

    const orientationQuat = computeOrientationQuaternion(
      state.objImport.forwardAxis,
      state.objImport.upAxis
    );
    if (!orientationQuat) {
      setStatus("Forward and up axes must be perpendicular.");
      return;
    }

    const object = await objLoader.loadAsync(objUrl);
    object.traverse((child) => {
      if (child.isMesh) {
        const existing = child.material;
        const map = existing?.map || null;
        const color = existing?.color || new THREE.Color(0xffffff);
        child.material = new THREE.MeshBasicMaterial({ map, color });
        child.material.side = THREE.DoubleSide;
        child.material.needsUpdate = true;
      }
    });

    object.applyQuaternion(orientationQuat);
    object.updateMatrixWorld(true);

    scene.clearImportedObjects();
    scene.addImportedObject(object);
    if (state.dataset) {
      renderScene();
    }
    setStatus(`Imported OBJ “${objFile.name}”.`);
  } catch (error) {
    console.error(error);
    setStatus(`Failed to import OBJ: ${error.message || error}`);
  } finally {
    cleanupUrls.forEach((url) => URL.revokeObjectURL(url));
  }
}

function updateCameraButtons() {
  dom.cameraModeButtons.forEach((button) => {
    button.classList.toggle("active", button.dataset.cameraMode === state.cameraMode);
  });
  dom.cameraViewButtons.forEach((button) => {
    button.classList.toggle("active", button.dataset.cameraView === state.cameraView);
  });
}

function applyCameraMode(mode) {
  if (!mode) return;
  state.cameraMode = mode;
  if (state.cameraMode === "perspective" && state.cameraView !== "free") {
    state.cameraView = "free";
  }
  scene.setCameraMode(state.cameraMode);
  scene.setCameraView(state.cameraView);
  updateCameraButtons();
}

function applyCameraView(view) {
  if (!view) return;
  if (view === "free") {
    state.cameraView = "free";
    scene.setCameraMode(state.cameraMode);
    scene.setCameraView("free");
  } else {
    state.cameraMode = "orthographic";
    state.cameraView = view;
    scene.setCameraMode("orthographic");
    scene.setCameraView(view);
  }
  updateCameraButtons();
}

dom.fileInput.addEventListener("change", (event) => {
  handleFileList(event.target.files);
});

dom.dropzone.addEventListener("dragenter", (event) => {
  event.preventDefault();
  dom.dropzone.classList.add("drag-enter");
});

dom.dropzone.addEventListener("dragover", (event) => {
  event.preventDefault();
});

dom.dropzone.addEventListener("dragleave", () => {
  dom.dropzone.classList.remove("drag-enter");
});

dom.dropzone.addEventListener("drop", (event) => {
  event.preventDefault();
  dom.dropzone.classList.remove("drag-enter");
  if (event.dataTransfer?.files?.length) {
    handleFileList(event.dataTransfer.files);
  }
});

dom.xSelect.addEventListener("change", () => {
  state.mapping.xColumn = dom.xSelect.value;
  renderScene();
});

dom.ySelect.addEventListener("change", () => {
  state.mapping.yColumn = dom.ySelect.value;
  renderScene();
});

dom.zSelect.addEventListener("change", () => {
  state.mapping.zColumn = dom.zSelect.value;
  renderScene();
});

if (dom.flipEast) {
  dom.flipEast.addEventListener("change", () => {
    state.mapping.flipEast = dom.flipEast.checked;
    renderScene();
  });
}

if (dom.flipNorth) {
  dom.flipNorth.addEventListener("change", () => {
    state.mapping.flipNorth = dom.flipNorth.checked;
    renderScene();
  });
}

if (dom.flipElevation) {
  dom.flipElevation.addEventListener("change", () => {
    state.mapping.flipElevation = dom.flipElevation.checked;
    renderScene();
  });
}

if (dom.objForwardAxis) {
  dom.objForwardAxis.addEventListener("change", () => {
    state.objImport.forwardAxis = dom.objForwardAxis.value;
    setStatus("Change axes and click Import OBJ to apply the new orientation.");
  });
}

if (dom.objUpAxis) {
  dom.objUpAxis.addEventListener("change", () => {
    state.objImport.upAxis = dom.objUpAxis.value;
    setStatus("Change axes and click Import OBJ to apply the new orientation.");
  });
}

if (dom.pointScale) {
  dom.pointScale.addEventListener("input", () => {
    const value = parseFloat(dom.pointScale.value);
    const min = Number(state.mapping.pointScaleMin);
    const max = Number(state.mapping.pointScaleMax);
    state.mapping.pointScale = clamp(Number.isFinite(value) ? value : min, min, Math.max(max, min));
    scene.setPointScaleFactor(state.mapping.pointScale);
  });
}

if (dom.labelScale) {
  dom.labelScale.addEventListener("input", () => {
    const value = parseFloat(dom.labelScale.value);
    const min = Number(state.mapping.labelScaleMin);
    const max = Number(state.mapping.labelScaleMax);
    state.mapping.labelScale = clamp(Number.isFinite(value) ? value : min, min, Math.max(max, min));
    scene.setLabelScaleFactor(state.mapping.labelScale);
  });
}

if (dom.pointScaleMin) {
  dom.pointScaleMin.addEventListener("change", () => {
    const value = parseFloat(dom.pointScaleMin.value);
    if (Number.isFinite(value)) {
      state.mapping.pointScaleMin = value;
      if (state.mapping.pointScaleMax < value) {
        state.mapping.pointScaleMax = value;
      }
      syncPointScaleControls();
    }
  });
}

if (dom.pointScaleMax) {
  dom.pointScaleMax.addEventListener("change", () => {
    const value = parseFloat(dom.pointScaleMax.value);
    if (Number.isFinite(value)) {
      state.mapping.pointScaleMax = value;
      if (state.mapping.pointScaleMin > value) {
        state.mapping.pointScaleMin = value;
      }
      syncPointScaleControls();
    }
  });
}

if (dom.labelScaleMin) {
  dom.labelScaleMin.addEventListener("change", () => {
    const value = parseFloat(dom.labelScaleMin.value);
    if (Number.isFinite(value)) {
      state.mapping.labelScaleMin = value;
      if (state.mapping.labelScaleMax < value) {
        state.mapping.labelScaleMax = value;
      }
      syncLabelScaleControls();
    }
  });
}

if (dom.labelScaleMax) {
  dom.labelScaleMax.addEventListener("change", () => {
    const value = parseFloat(dom.labelScaleMax.value);
    if (Number.isFinite(value)) {
      state.mapping.labelScaleMax = value;
      if (state.mapping.labelScaleMin > value) {
        state.mapping.labelScaleMin = value;
      }
      syncLabelScaleControls();
    }
  });
}

if (dom.colorMode) {
  dom.colorMode.addEventListener("change", () => {
    state.mapping.colorMode = dom.colorMode.value;
    if (state.mapping.colorMode === "category") {
      state.mapping.visibleCategories = null;
    }
    renderStyleConfig();
    renderScene();
  });
}

if (dom.backgroundColor) {
  dom.backgroundColor.addEventListener("input", () => {
    const value = dom.backgroundColor.value;
    state.mapping.backgroundColor = value;
    scene.setBackgroundColor(value);
  });
}

if (dom.gridColor) {
  dom.gridColor.addEventListener("input", () => {
    const value = dom.gridColor.value;
    state.mapping.gridColor = value;
    scene.setGridColor(value);
  });
}

if (dom.gridSpacing) {
  dom.gridSpacing.addEventListener("change", () => {
    const value = parseFloat(dom.gridSpacing.value);
    if (!Number.isFinite(value) || value <= 0) {
      dom.gridSpacing.value = String(state.mapping.gridSpacing);
      return;
    }
    state.mapping.gridSpacing = value;
    scene.setGridSpacing(value);
    renderScene();
  });
}

if (dom.exportVisiblePly) {
  dom.exportVisiblePly.addEventListener("click", () => {
    exportPly({ visibleOnly: true });
  });
}

if (dom.exportAllPly) {
  dom.exportAllPly.addEventListener("click", () => {
    exportPly({ visibleOnly: false });
  });
}

dom.categorySelect.addEventListener("change", () => {
  state.mapping.categoryColumn = dom.categorySelect.value;
  state.mapping.categoryStyles = createDefaultCategoryStyles();
  state.mapping.categoryUniverse = new Set();
  state.mapping.visibleCategories = null;
  renderStyleConfig();
  renderScene();
});

dom.layerSelect.addEventListener("change", () => {
  state.mapping.layerColumn = dom.layerSelect.value;
  state.mapping.visibleLayers = null;
  state.mapping.layerStyles = createDefaultCategoryStyles();
  renderLayerFilters();
  if (state.mapping.colorMode === "layer") {
    renderStyleConfig();
    renderScene();
  }
});

// Tab switching
Array.from(document.querySelectorAll(".tab-button")).forEach((button) => {
  button.addEventListener("click", () => {
    const targetId = button.dataset.tab;
    Array.from(document.querySelectorAll(".tab-button")).forEach((btn) =>
      btn.classList.toggle("active", btn === button)
    );
    Array.from(document.querySelectorAll(".tab-panel")).forEach((panel) => {
      const isActive = panel.id === targetId;
      panel.classList.toggle("active", isActive);
      panel.toggleAttribute("hidden", !isActive);
    });
  });
});

dom.cameraModeButtons.forEach((button) => {
  button.addEventListener("click", () => {
    applyCameraMode(button.dataset.cameraMode);
  });
});

dom.cameraViewButtons.forEach((button) => {
  button.addEventListener("click", () => {
    applyCameraView(button.dataset.cameraView);
  });
});

resetUI();
renderStyleConfig();
scene.setCameraMode(state.cameraMode);
scene.setCameraView(state.cameraView);
if (dom.importObjButton) {
  dom.importObjButton.addEventListener("click", () => {
    importObj().catch((error) => {
      console.error(error);
      setStatus("Failed to import OBJ. See console for details.");
    });
  });
}
