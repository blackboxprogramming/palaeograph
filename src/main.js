import { parseCSV, inferBestNumericColumns } from "./csvLoader.js";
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
  layerSelect: document.getElementById("layer-column"),
  layerFilters: document.getElementById("layer-filters"),
  layerAll: document.getElementById("layer-toggle-all"),
  pointScale: document.getElementById("point-scale"),
  labelScale: document.getElementById("label-scale"),
  cameraModeButtons: Array.from(document.querySelectorAll("[data-camera-mode]")),
  cameraViewButtons: Array.from(document.querySelectorAll("[data-camera-view]"))
};

function createDefaultCategoryStyles() {
  return {
    __default__: { color: "#6ea1ff", geometry: "sphere" }
  };
}

const scene = new SceneManager();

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
    visibleLayers: null,
    categoryUniverse: new Set(),
    visibleCategories: null,
    flipEast: false,
    flipNorth: false,
    flipElevation: false,
    pointScale: 1,
    labelScale: 1
  },
  cameraMode: "perspective",
  cameraView: "free"
};

function setStatus(message) {
  if (!dom.status) return;
  dom.status.textContent = message ?? "";
}

function resetUI() {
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
  state.mapping.pointScale = 1;
  state.mapping.labelScale = 1;
  if (dom.pointScale) {
    dom.pointScale.value = String(state.mapping.pointScale);
  }
  if (dom.labelScale) {
    dom.labelScale.value = String(state.mapping.labelScale);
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
      state.mapping.pointScale = 1;
      state.mapping.labelScale = 1;
      if (dom.pointScale) dom.pointScale.value = "1";
      if (dom.labelScale) dom.labelScale.value = "1";
      setStatus(`Loaded ${result.rows.length} rows, ${result.headers.length} columns.`);
      refreshColumnSelects();
      autoAssignAxes();
      renderCategoryConfig();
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

function renderCategoryConfig() {
  const columnName = state.mapping.categoryColumn;
  if (!columnName || !state.dataset) {
    dom.categoryConfig.innerHTML = "<p class=\"empty-hint\">Select a category column to style finds.</p>";
    if (dom.categoryAll) {
      dom.categoryAll.checked = true;
      dom.categoryAll.indeterminate = false;
      dom.categoryAll.disabled = true;
    }
    state.mapping.categoryUniverse = new Set();
    state.mapping.visibleCategories = null;
    renderScene();
    return;
  }

  const stat = state.columnStats.find((column) => column.name === columnName);
  const values = stat ? [...stat.uniqueValues].sort((a, b) => String(a).localeCompare(String(b))) : [];
  if (!values.length) {
    dom.categoryConfig.innerHTML = "<p class=\"empty-hint\">No category values detected.</p>";
    state.mapping.categoryUniverse = new Set();
    state.mapping.visibleCategories = null;
    if (dom.categoryAll) {
      dom.categoryAll.checked = true;
      dom.categoryAll.indeterminate = false;
      dom.categoryAll.disabled = true;
    }
    renderScene();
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
      renderCategoryConfig();
    };
  }

  dom.categoryConfig.innerHTML = "";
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
      renderCategoryConfig();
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

    dom.categoryConfig.appendChild(row);
  });

  if (values.length > 100) {
    const hint = document.createElement("p");
    hint.className = "empty-hint";
    hint.textContent = "Showing first 100 categories.";
    dom.categoryConfig.appendChild(hint);
  }

  renderScene();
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
    visibleLayers: state.mapping.visibleLayers ? new Set(state.mapping.visibleLayers) : null,
    visibleCategories: state.mapping.visibleCategories === null ? null : new Set(state.mapping.visibleCategories),
    flipEast: state.mapping.flipEast,
    flipNorth: state.mapping.flipNorth,
    flipElevation: state.mapping.flipElevation,
    pointScale: state.mapping.pointScale,
    labelScale: state.mapping.labelScale
  });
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

if (dom.pointScale) {
  dom.pointScale.addEventListener("input", () => {
    const value = parseFloat(dom.pointScale.value);
    state.mapping.pointScale = Number.isFinite(value) ? Math.max(0, value) : 1;
    scene.setPointScaleFactor(state.mapping.pointScale);
  });
}

if (dom.labelScale) {
  dom.labelScale.addEventListener("input", () => {
    const value = parseFloat(dom.labelScale.value);
    state.mapping.labelScale = Number.isFinite(value) ? Math.max(0, value) : 1;
    scene.setLabelScaleFactor(state.mapping.labelScale);
  });
}

dom.categorySelect.addEventListener("change", () => {
  state.mapping.categoryColumn = dom.categorySelect.value;
  state.mapping.categoryStyles = createDefaultCategoryStyles();
  state.mapping.categoryUniverse = new Set();
  state.mapping.visibleCategories = null;
  renderCategoryConfig();
});

dom.layerSelect.addEventListener("change", () => {
  state.mapping.layerColumn = dom.layerSelect.value;
  state.mapping.visibleLayers = null;
  renderLayerFilters();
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
scene.setCameraMode(state.cameraMode);
scene.setCameraView(state.cameraView);
