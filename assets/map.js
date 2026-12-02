/* Map page — Jewish India Digital Heritage Trail */

const COMMUNITY_COLORS = {
  bene_israel: "#2a6f97",
  baghdadi:    "#b8862f",
  cochini:     "#6a994e",
  kerala:      "#386641",
  diaspora:    "#9c4f3f",
  emerging:    "#6f4e7c",
  civic:       "#696357"
};

let MAP, ALL = [], LAYER;

const state = {
  communities: new Set(Object.keys(COMMUNITY_COLORS)),
  categories: null,  // null = all, empty set = none
  regions: null,
  yearMin: -500,
  yearMax: 2026,
  showUndated: true
};

function urlState() {
  const u = new URLSearchParams(location.search);
  if (Object.hasOwn(COMMUNITY_COLORS, u.get("community"))) {
    state.communities = new Set([u.get("community")]);
  }
  if (ALL.some(f => siteCategories(f).includes(u.get("category")))) {
    state.categories = new Set([u.get("category")]);
  }
}

function siteCategories(feature) {
  const category = feature.category;
  return Array.isArray(category) ? category : category ? [category] : [];
}

function siteRegion(feature) {
  return feature.city || feature.region || feature.state || 'Unknown';
}

function hasMapCoords(feature) {
  return Array.isArray(feature.coords) && feature.coords.length === 2 &&
    feature.coords.every(Number.isFinite) &&
    Math.abs(feature.coords[0]) <= 90 && Math.abs(feature.coords[1]) <= 180;
}

function communityIcon(community) {
  const c = (community && community.find(x => COMMUNITY_COLORS[x])) || "bene_israel";
  const color = COMMUNITY_COLORS[c] || "#888";
  return L.divIcon({
    className: "ji-marker",
    html: `<div style="width:18px;height:18px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,0.4)"></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9]
  });
}

function buildFilters() {
  // Communities
  const comm = document.getElementById("community-filters");
  comm.innerHTML = Object.keys(COMMUNITY_COLORS).map(k => `
    <label>
      <input type="checkbox" data-community="${k}" ${state.communities.has(k) ? 'checked' : ''}>
      <span class="legend-swatch" style="background:${COMMUNITY_COLORS[k]}"></span>
      ${COMMUNITY_LABELS[k]}
    </label>
  `).join("");

  const categories = [...new Set(ALL.flatMap(siteCategories))].sort();
  buildGroupFilter('categories', 'category-filters', 'All', categories.map(category =>
    [category, CATEGORY_LABELS[category] || category]
  ));

  const regions = new Map();
  ALL.forEach(f => {
    const r = siteRegion(f);
    regions.set(r, (regions.get(r) || 0) + 1);
  });
  const sortedRegions = [...regions].sort((a, b) => b[1] - a[1]);
  buildGroupFilter('regions', 'region-filters', 'All regions', sortedRegions.map(([region, count]) =>
    [region, region, count]
  ));

  bindFilterEvents();
  updateTimelineLabels();
}

function buildGroupFilter(key, containerId, allLabel, choices) {
  const container = document.getElementById(containerId);
  function addOption(value, text, count) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.value = value;
    label.append(input, text);
    if (count !== undefined) {
      const total = document.createElement('span');
      total.className = 'muted small';
      total.textContent = `(${count})`;
      label.append(total);
    }
    container.append(label);
    return input;
  }

  const all = addOption('', allLabel);
  all.id = `all-${key}`;
  const options = choices.map(([value, label, count]) => {
    const option = addOption(value, label, count);
    option.checked = state[key] === null || state[key].has(value);
    return option;
  });
  all.checked = options.every(option => option.checked);
  all.indeterminate = !all.checked && options.some(option => option.checked);

  container.addEventListener('change', event => {
    if (event.target === all) {
      options.forEach(option => { option.checked = all.checked; });
    }
    const selected = options.filter(option => option.checked);
    all.checked = selected.length === options.length;
    all.indeterminate = !all.checked && selected.length > 0;
    state[key] = all.checked ? null : new Set(selected.map(option => option.value));
    render();
  });
}

function bindFilterEvents() {
  document.querySelectorAll('input[data-community]').forEach(el => {
    el.addEventListener('change', () => {
      if (el.checked) state.communities.add(el.dataset.community);
      else state.communities.delete(el.dataset.community);
      render();
    });
  });
  // Timeline
  const tmin = document.getElementById('timeline-min');
  const tmax = document.getElementById('timeline-max');
  const upd = () => {
    let lo = +tmin.value, hi = +tmax.value;
    if (lo > hi) { [lo, hi] = [hi, lo]; }
    state.yearMin = lo;
    state.yearMax = hi;
    updateTimelineLabels();
    render();
  };
  tmin.addEventListener('input', upd);
  tmax.addEventListener('input', upd);
  document.getElementById('show-undated').addEventListener('change', e => {
    state.showUndated = e.target.checked;
    render();
  });
}

function fmtYear(y) {
  if (y < 0) return `${-y} BCE`;
  if (y < 1000) return `${y} CE`;
  return `${y}`;
}
function updateTimelineLabels() {
  const out = document.getElementById('timeline-output');
  out.innerHTML = `<span>${fmtYear(state.yearMin)}</span><span>${fmtYear(state.yearMax)}</span>`;
  const fill = document.getElementById('timeline-fill');
  if (fill) {
    const tmin = document.getElementById('timeline-min');
    const lo = +tmin.min, hi = +tmin.max;
    const a = Math.max(0, Math.min(1, (state.yearMin - lo) / (hi - lo)));
    const b = Math.max(0, Math.min(1, (state.yearMax - lo) / (hi - lo)));
    fill.style.left  = (a * 100) + '%';
    fill.style.right = ((1 - b) * 100) + '%';
  }
}

function passesFilters(f) {
  if (state.communities.size < Object.keys(COMMUNITY_COLORS).length &&
      !(f.community || []).some(c => state.communities.has(c))) {
    return false;
  }
  if (state.categories && !siteCategories(f).some(cat => state.categories.has(cat))) return false;
  if (state.regions && !state.regions.has(siteRegion(f))) return false;

  const year = f.date_start ?? f.era_start;
  return year == null ? state.showUndated : year >= state.yearMin && year <= state.yearMax;
}

function render() {
  LAYER.clearLayers();
  let shown = 0;
  ALL.forEach(f => {
    if (!hasMapCoords(f) || !passesFilters(f)) return;
    const m = L.marker(f.coords, { icon: communityIcon(f.community), title: f.name });
    m.on('click', () => {
      showDetail(f);
      if (matchMedia('(max-width: 1024px)').matches) {
        document.getElementById('detail').scrollIntoView({ block: 'nearest' });
      }
    });
    LAYER.addLayer(m);
    shown++;
  });
  document.getElementById('counts').innerHTML = `<strong>${shown}</strong> of ${ALL.length} sites shown`;
}

async function showDetail(f) {
  const panel = document.getElementById('detail');

  const desc = f.description
    ? `<div class="description">${f.description}</div>`
    : `<div class="description placeholder">Description not yet written.</div>`;

  const permalinkUrl = new URL(location.pathname, location.href);
  permalinkUrl.searchParams.set('id', f.id);

  panel.innerHTML = `
    <div class="panel-content">
      <h2>${f.name}</h2>
      <div class="chips chips-row">${communityChips(f)}</div>
      <div class="panel-media" aria-live="polite">Loading images…</div>
      ${desc}
      ${f.address ? `<div class="panel-address"><strong>Address:</strong> ${f.address}</div>` : ''}
      ${featureLinks(f)}

      <div style="margin: 1.5rem 0 1rem 0; padding: 0.75rem; background: var(--bg-alt, #f4f4f4); border-radius: 6px;">
        <label style="display: block; font-size: 0.8em; font-weight: 600; margin-bottom: 0.3rem; color: var(--muted, #666); text-transform: uppercase; letter-spacing: 0.5px;">Map Permalink</label>
        <input
          type="text"
          readonly
          value="${permalinkUrl}"
          onclick="this.select(); navigator.clipboard.writeText(this.value);"
          style="width: 100%; padding: 0.5rem; border: 1px solid var(--border, #ccc); border-radius: 4px; background: #fff; color: #333; cursor: copy; font-family: monospace; font-size: 0.85em;"
          title="Click to copy to clipboard"
        >
      </div>

      <a class="full-link" href="feature.html?id=${encodeURIComponent(f.id)}">View full page →</a>
    </div>
  `;
  panel.scrollTop = 0;

  const media = panel.querySelector('.panel-media');
  const gallery = await collectImages(f);
  if (!media.isConnected) return;

  if (!gallery.length) {
    media.innerHTML = '<div class="no-images">No images yet</div>';
    return;
  }

  const preview = document.createElement('div');
  preview.className = 'gallery';
  for (const entry of gallery.slice(0, 6)) {
    const img = document.createElement('img');
    img.src = entry.thumb;
    img.alt = f.name;
    img.loading = 'lazy';
    img.addEventListener('click', () => openLightbox(entry.full || img.src));
    preview.append(img);
  }
  if (gallery.length > 6) {
    const more = document.createElement('div');
    more.className = 'more';
    more.textContent = `+${gallery.length - 6} more`;
    preview.append(more);
  }
  media.textContent = '';
  media.append(preview);
}

function setupSidebarToggle() {
  const layout  = document.querySelector('.map-layout');
  const toggle  = document.getElementById('sidebar-toggle');
  if (!layout || !toggle) return;

  try {
    if (localStorage.getItem('jih-sidebar-collapsed') === '1') {
      layout.classList.add('sidebar-collapsed');
    }
  } catch {
    // The filters still work when browser storage is unavailable.
  }

  function syncLabel() {
    const collapsed = layout.classList.contains('sidebar-collapsed');
    document.getElementById('controls').inert = collapsed;
    toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    toggle.title = collapsed ? 'Show filters' : 'Hide filters';
  }
  syncLabel();

  toggle.addEventListener('click', () => {
    const collapsed = layout.classList.toggle('sidebar-collapsed');
    syncLabel();
    try {
      localStorage.setItem('jih-sidebar-collapsed', collapsed ? '1' : '0');
    } catch {
      // Keep the current layout for this visit.
    }
  });
}

(async function() {
  const container = document.getElementById('map');
  if (!window.L) {
    container.innerHTML = '<p class="map-status" role="status">The map could not load. Browse <a href="synagogues.html">synagogues</a> or <a href="cemeteries.html">cemeteries</a>.</p>';
    return;
  }

  setupSidebarToggle();
  // Initial map view: India
  MAP = L.map(container, {
    center: [21, 78], zoom: 5, scrollWheelZoom: true,
    zoomControl: false   // we add it on the right so it doesn't collide with the sidebar toggle
  });
  L.control.zoom({ position: 'topright' }).addTo(MAP);

  addBasemap(MAP);
  new ResizeObserver(() => MAP.invalidateSize({ debounceMoveend: true })).observe(container);
  LAYER = typeof L.markerClusterGroup === 'function'
    ? L.markerClusterGroup({ maxClusterRadius: 40, disableClusteringAtZoom: 14 })
    : L.layerGroup();
  LAYER.addTo(MAP);

  ALL = await loadFeatures();
  urlState();
  buildFilters();
  render();

  // --- DYNAMIC VIEWPORT SYNC ---
  // Allow initial page load animations (like fitBounds) to finish before tracking movement
  let isMapReady = false;
  setTimeout(() => isMapReady = true, 1000);

  MAP.on('moveend', () => {
    if (!isMapReady) return;

    const currentUrl = new URL(window.location);
    const center = MAP.getCenter();
    const zoom = MAP.getZoom();
    
    // Always track the viewport
    currentUrl.searchParams.set('lat', center.lat.toFixed(4));
    currentUrl.searchParams.set('lng', center.lng.toFixed(4));
    currentUrl.searchParams.set('z', zoom);
    
    // Drop the ID so the URL strictly represents the geographic view
    currentUrl.searchParams.delete('id');
    
    window.history.replaceState({}, '', currentUrl);
  });

  // --- URL ROUTING LOGIC ---
  const u = new URLSearchParams(location.search);

  // 1. Zoom to a specific feature (e.g., ?id=haffkine-institute)
  if (u.has("id")) {
    const targetId = u.get("id");
    const feature = ALL.find(f => f.id === targetId);
    
    if (feature && hasMapCoords(feature)) {
      // Zoom close up to the feature
      MAP.setView(feature.coords, 16); 
      // Open the sidebar detail panel automatically
      showDetail(feature); 
    }
  } 
  // 2. Center on specific coordinates (e.g., ?lat=18.96&lng=72.83&z=14)
  else if (u.has("lat") && u.has("lng")) {
    const lat = parseFloat(u.get("lat"));
    const lng = parseFloat(u.get("lng"));
    const z = parseInt(u.get("z"), 10);

    if (Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng)) {
      MAP.setView([lat, lng], Number.isFinite(z) ? z : 12);
    }
  } 
  // 3. Your existing logic: zoom to fit filtered communities/categories
  else if (state.communities.size < Object.keys(COMMUNITY_COLORS).length || state.categories) {
    const visibleCoords = ALL.filter(f => hasMapCoords(f) && passesFilters(f)).map(f => f.coords);
    if (visibleCoords.length > 1) {
      MAP.fitBounds(L.latLngBounds(visibleCoords).pad(0.1), { maxZoom: 16 });
    } else if (visibleCoords.length === 1) {
      MAP.setView(visibleCoords[0], 14);
    }
  }
})();
