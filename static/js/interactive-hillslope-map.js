import {csvParse} from 'https://cdn.jsdelivr.net/npm/d3-dsv@3/+esm';

const {Deck, GeoJsonLayer, MapView, WebMercatorViewport} = window.deck;

const COLORS = {
  untreated: [211, 211, 211, 200],
  tier1: [178, 223, 138, 220],
  tier2: [51, 160, 44, 220],
  tier3: [0, 100, 0, 220],
  outline: [0, 0, 0, 180],
  untreatable: [220, 32, 32, 220],
  channels: [80, 165, 214, 255]
};

function parseJsonish(value) {
  if (value == null) {
    return null;
  }
  if (Array.isArray(value)) {
    return value;
  }
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    try {
      return JSON.parse(trimmed);
    } catch (err) {
      return null;
    }
  }
  return null;
}

function parseNumberArray(value) {
  const parsed = parseJsonish(value);
  if (Array.isArray(parsed)) {
    return parsed.map(Number).filter(Number.isFinite);
  }
  if (typeof value === 'string') {
    const matches = value.match(/-?\\d+(?:\\.\\d+)?/g);
    if (!matches) {
      return [];
    }
    return matches.map(Number).filter(Number.isFinite);
  }
  return [];
}

function parseNestedNumberArray(value) {
  const parsed = parseJsonish(value);
  if (Array.isArray(parsed)) {
    return parsed.map(item => (Array.isArray(item) ? item.map(Number) : []));
  }
  return [];
}

function parseHillslopesSdyd(value) {
  const parsed = parseJsonish(value);
  if (Array.isArray(parsed)) {
    return parsed
      .filter(pair => Array.isArray(pair) && pair.length >= 2)
      .map(pair => ({ weppId: Number(pair[0]), finalSdyd: Number(pair[1]) }))
      .filter(h => Number.isFinite(h.weppId) && Number.isFinite(h.finalSdyd));
  }
  return [];
}

function getUntreatableFromHillslopes(hillslopesSdyd, sdydThreshold) {
  return hillslopesSdyd
    .filter(h => h.finalSdyd > sdydThreshold)
    .map(h => h.weppId);
}

function getFeatureWeppId(feature) {
  const props = feature?.properties || {};
  const raw = props.WeppID ?? props.wepp_id ?? props.weppId ?? props.WEPPID;
  const id = Number(raw);
  return Number.isFinite(id) ? id : null;
}

function getGeojsonBounds(geojson) {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;

  function visitCoords(coords) {
    if (!Array.isArray(coords)) {
      return;
    }
    if (typeof coords[0] === 'number' && typeof coords[1] === 'number') {
      const [lng, lat] = coords;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      return;
    }
    for (const item of coords) {
      visitCoords(item);
    }
  }

  if (geojson?.features) {
    for (const feature of geojson.features) {
      visitCoords(feature?.geometry?.coordinates);
    }
  }

  if (!Number.isFinite(minLng)) {
    return null;
  }
  return [
    [minLng, minLat],
    [maxLng, maxLat]
  ];
}

function normalizeRows(rows) {
  const selectionByKey = new Map();
  const sdydValues = new Set();
  const sddcValues = new Set();

  for (const row of rows) {
    const sdyd = Number(row.sdyd_threshold);
    const sddc = Number(row.sddc_threshold);
    if (!Number.isFinite(sdyd) || !Number.isFinite(sddc)) {
      continue;
    }

    const selected = parseNumberArray(row.selected_hillslopes);
    const treatments = parseNestedNumberArray(row.treatment_hillslopes);
    const hillslopesSdyd = parseHillslopesSdyd(row.hillslopes_sdyd);
    const untreatable = getUntreatableFromHillslopes(hillslopesSdyd, sdyd);

    const key = `${sdyd}_${sddc}`;
    selectionByKey.set(key, {
      sdyd,
      sddc,
      selected,
      treatments,
      untreatable,
      totalCost: Number(row.total_cost),
      finalSddc: Number(row.final_Sddc)
    });

    sdydValues.add(sdyd);
    sddcValues.add(sddc);
  }

  return {
    selectionByKey,
    sdydValues: Array.from(sdydValues).sort((a, b) => a - b),
    sddcValues: Array.from(sddcValues).sort((a, b) => a - b)
  };
}

function formatNumber(value, digits = 0) {
  if (!Number.isFinite(value)) {
    return 'N/A';
  }
  return value.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  });
}

function createSlider(values, initialValue, labelText) {
  const wrapper = document.createElement('div');
  wrapper.className = 'hillmap-control hillmap-slider-control';

  const header = document.createElement('div');
  header.className = 'hillmap-slider-header';

  const label = document.createElement('span');
  label.className = 'hillmap-slider-label';
  label.textContent = labelText;

  const valueDisplay = document.createElement('span');
  valueDisplay.className = 'hillmap-slider-value';

  header.appendChild(label);
  header.appendChild(valueDisplay);

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = 'hillmap-slider';
  slider.min = String(values[0]);
  slider.max = String(values[values.length - 1]);
  slider.step = '1';

  const initialIndex = values.indexOf(initialValue);
  let currentValue = initialIndex >= 0 ? initialValue : values[0];
  slider.value = String(currentValue);
  valueDisplay.textContent = String(currentValue);

  function findNearest(target) {
    let nearest = values[0];
    let minDiff = Math.abs(target - nearest);
    for (const v of values) {
      const diff = Math.abs(target - v);
      if (diff < minDiff) {
        minDiff = diff;
        nearest = v;
      }
    }
    return nearest;
  }

  slider.addEventListener('input', () => {
    const rawValue = Number(slider.value);
    const snapped = findNearest(rawValue);
    currentValue = snapped;
    valueDisplay.textContent = String(snapped);
  });

  slider.addEventListener('change', () => {
    slider.value = String(currentValue);
  });

  wrapper.appendChild(header);
  wrapper.appendChild(slider);

  return {
    wrapper,
    get value() {
      return currentValue;
    },
    set value(v) {
      const snapped = findNearest(v);
      currentValue = snapped;
      slider.value = String(snapped);
      valueDisplay.textContent = String(snapped);
    },
    addEventListener: (event, handler) => slider.addEventListener(event, handler)
  };
}

function renderLegend(container, selection) {
  container.innerHTML = '';
  const section = document.createElement('div');
  section.className = 'gl-legend-section';
  const title = document.createElement('div');
  title.className = 'gl-legend-section__title';
  title.textContent = 'Legend';
  section.appendChild(title);

  const items = [
    {label: 'Untreated', color: COLORS.untreated},
    {label: '0.5 tons/acre', color: COLORS.tier1},
    {label: '1 tons/acre', color: COLORS.tier2},
    {label: '2 tons/acre', color: COLORS.tier3},
    {label: 'Sdyd threshold not met', color: COLORS.untreatable, outlineOnly: true}
  ];

  const categorical = document.createElement('div');
  categorical.className = 'gl-legend-categorical';
  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'gl-legend-categorical__item';
    const swatch = document.createElement('span');
    swatch.className = 'gl-legend-categorical__swatch';
    swatch.style.backgroundColor = item.outlineOnly ? 'transparent' : `rgba(${item.color.join(',')})`;
    if (item.outlineOnly) {
      swatch.style.borderColor = `rgba(${COLORS.untreatable.join(',')})`;
    }
    const label = document.createElement('span');
    label.textContent = item.label;
    row.appendChild(swatch);
    row.appendChild(label);
    categorical.appendChild(row);
  }

  section.appendChild(categorical);
  container.appendChild(section);

  const metrics = document.createElement('div');
  metrics.className = 'hillmap-legend-metrics';
  metrics.innerHTML = `
    <div>Total Cost ($): <strong>${formatNumber(selection?.totalCost, 0)}</strong></div>
    <div>Final Sddc (t): <strong>${formatNumber(selection?.finalSddc, 2)}</strong></div>
  `;
  container.appendChild(metrics);
}

export async function initInteractiveHillslopeMap(options) {
  const {
    containerId,
    container,
    csvUrl = 'gatecreek_threshold_analysis_results_50.csv',
    hillslopesUrl = 'subcatchments.WGS.geojson',
    channelsUrl = 'channels.WGS.geojson',
    initialSdyd = 200,
    initialSddc = 200,
    height = 520
  } = options || {};

  const root =
    container ||
    (containerId ? document.getElementById(containerId) : null) ||
    document.body;

  root.classList.add('hillmap-root');
  root.innerHTML = '';

  const controls = document.createElement('div');
  controls.className = 'hillmap-controls';
  const mapEl = document.createElement('div');
  mapEl.className = 'hillmap-map';
  mapEl.style.height = `${height}px`;
  const legend = document.createElement('div');
  legend.className = 'hillmap-legend';
  const tooltip = document.createElement('div');
  tooltip.className = 'hillmap-tooltip';
  tooltip.style.display = 'none';

  root.appendChild(controls);
  root.appendChild(mapEl);
  root.appendChild(legend);
  root.appendChild(tooltip);

  const [csvText, hillslopes, channels] = await Promise.all([
    fetch(csvUrl).then(res => res.text()),
    fetch(hillslopesUrl).then(res => res.json()),
    channelsUrl ? fetch(channelsUrl).then(res => res.json()) : Promise.resolve(null)
  ]);

  const rows = csvParse(csvText);
  const {selectionByKey, sdydValues, sddcValues} = normalizeRows(rows);

  const sdydDefault = sdydValues.includes(initialSdyd) ? initialSdyd : sdydValues[0];
  const sddcDefault = sddcValues.includes(initialSddc) ? initialSddc : sddcValues[0];

  const sdydSlider = createSlider(sdydValues, sdydDefault, 'Sdyd Threshold');
  const sddcSlider = createSlider(sddcValues, sddcDefault, 'Sddc Threshold');
  controls.appendChild(sdydSlider.wrapper);
  controls.appendChild(sddcSlider.wrapper);

  const bounds = getGeojsonBounds(hillslopes);
  const width = mapEl.clientWidth || 800;
  const viewport = new WebMercatorViewport({width, height});
  const {longitude, latitude, zoom} = bounds
    ? viewport.fitBounds(bounds, {padding: 40})
    : {longitude: 0, latitude: 0, zoom: 2};

  const deckInstance = new Deck({
    parent: mapEl,
    views: new MapView({repeat: false}),
    initialViewState: {longitude, latitude, zoom},
    controller: true,
    layers: []
  });

  let currentSelection = null;

  function getCategoryLabel(weppId, selection) {
    if (!selection || weppId == null) {
      return 'Untreated';
    }
    if (selection.untreatableSet?.has(weppId)) {
      return 'Sdyd threshold not met';
    }
    if (selection.tier3Set?.has(weppId)) {
      return '2 tons/acre';
    }
    if (selection.tier2Set?.has(weppId)) {
      return '1 tons/acre';
    }
    if (selection.tier1Set?.has(weppId)) {
      return '0.5 tons/acre';
    }
    return 'Untreated';
  }

  function updateTooltip(info) {
    if (!info?.object) {
      tooltip.style.display = 'none';
      return;
    }
    const weppId = getFeatureWeppId(info.object);
    if (weppId == null) {
      tooltip.style.display = 'none';
      return;
    }
    const category = getCategoryLabel(weppId, currentSelection);
    tooltip.innerHTML = `
      <div class="hillmap-tooltip__title">WeppID ${weppId}</div>
      <div class="hillmap-tooltip__row">${category}</div>
      <div class="hillmap-tooltip__row">Sdyd: ${currentSelection?.sdyd ?? 'N/A'}</div>
      <div class="hillmap-tooltip__row">Sddc: ${currentSelection?.sddc ?? 'N/A'}</div>
    `;
    tooltip.style.display = 'block';
    tooltip.style.left = `${info.x + 12}px`;
    tooltip.style.top = `${info.y + 12}px`;
  }

  function buildLayers(selection) {
    if (selection) {
      selection.tier1Set = new Set(selection.treatments?.[0] || []);
      selection.tier2Set = new Set(selection.treatments?.[1] || []);
      selection.tier3Set = new Set(selection.treatments?.[2] || []);
      selection.untreatableSet = new Set(selection.untreatable || []);
    }

    const treatmentTier1 = new Set(selection?.treatments?.[0] || []);
    const treatmentTier2 = new Set(selection?.treatments?.[1] || []);
    const treatmentTier3 = new Set(selection?.treatments?.[2] || []);
    const untreatable = new Set(selection?.untreatable || []);

    function getCategoryColor(weppId) {
      if (weppId == null) {
        return COLORS.untreated;
      }
      if (treatmentTier3.has(weppId)) {
        return COLORS.tier3;
      }
      if (treatmentTier2.has(weppId)) {
        return COLORS.tier2;
      }
      if (treatmentTier1.has(weppId)) {
        return COLORS.tier1;
      }
      return COLORS.untreated;
    }

    const selectionKey = selection ? `${selection.sdyd}_${selection.sddc}` : 'none';

    const baseLayer = new GeoJsonLayer({
      id: 'hillslopes-base',
      data: hillslopes,
      filled: true,
      stroked: true,
      lineWidthUnits: 'pixels',
      lineWidthMinPixels: 0.6,
      getLineColor: COLORS.outline,
      getFillColor: feature => getCategoryColor(getFeatureWeppId(feature)),
      updateTriggers: {
        getFillColor: selectionKey
      },
      pickable: true,
      autoHighlight: true,
      highlightColor: [255, 255, 255, 120],
      onHover: updateTooltip
    });

    const untreatableLayer = new GeoJsonLayer({
      id: 'hillslopes-untreatable',
      data: hillslopes,
      filled: false,
      stroked: true,
      lineWidthUnits: 'pixels',
      lineWidthMinPixels: 0,
      getLineColor: COLORS.untreatable,
      getLineWidth: feature => (untreatable.has(getFeatureWeppId(feature)) ? 3 : 0),
      updateTriggers: {
        getLineWidth: selectionKey
      },
      pickable: false
    });

    const layers = [];

    if (channels) {
      layers.push(
        new GeoJsonLayer({
          id: 'channels',
          data: channels,
          filled: false,
          stroked: true,
          lineWidthUnits: 'pixels',
          lineWidthMinPixels: 1.5,
          getLineColor: COLORS.channels,
          pickable: false
        })
      );
    }

    layers.push(baseLayer, untreatableLayer);

    return layers;
  }

  function updateSelection() {
    const sdyd = sdydSlider.value;
    const sddc = sddcSlider.value;
    const key = `${sdyd}_${sddc}`;
    const selection = selectionByKey.get(key);
    currentSelection = selection;
    deckInstance.setProps({layers: buildLayers(selection)});
    renderLegend(legend, selection);
  }

  sdydSlider.addEventListener('input', updateSelection);
  sddcSlider.addEventListener('input', updateSelection);

  updateSelection();

  const resizeObserver = new ResizeObserver(() => {
    deckInstance.setProps({
      width: mapEl.clientWidth || width,
      height: mapEl.clientHeight || height
    });
  });
  resizeObserver.observe(mapEl);

  return {
    deck: deckInstance,
    updateSelection,
    destroy: () => {
      resizeObserver.disconnect();
      deckInstance.finalize();
    }
  };
}
