// ---------- Tabs: Day 1-5, map, info (single level) ----------
let currentTab = 'schedule';
let currentDay = 'day1';

function updateNav() {
  document.querySelectorAll('.tab-btn').forEach(b => {
    const active = b.dataset.tab === currentTab && (!b.dataset.day || b.dataset.day === currentDay);
    b.classList.toggle('active', active);
    if (active) b.scrollIntoView({ block: 'nearest', inline: 'center' });
  });
}

function showTab(tabId) {
  currentTab = tabId;
  document.querySelectorAll('.tab-content').forEach(c => c.classList.toggle('active', c.id === tabId));
  updateNav();
  if (tabId === 'map') initMap();
}

function showDay(dayId) {
  currentDay = dayId;
  document.querySelectorAll('.day-content').forEach(c => c.classList.toggle('active', c.id === dayId));
  updateNav();
}

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.dataset.day) showDay(btn.dataset.day);
    showTab(btn.dataset.tab);
    window.scrollTo(0, 0);
  });
});

// During the trip, open on today's day
(function selectToday() {
  const start = new Date(2027, 2, 17);
  const now = new Date();
  const diff = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - start) / 86400000);
  if (diff >= 0 && diff <= 4) showDay('day' + (diff + 1));
})();

// ---------- Places (read from the schedule) ----------
const HK = [[22.272, 114.143], [22.347, 114.198]];
const MACAU = [[22.140, 113.535], [22.201, 113.593]];

const places = [];
document.querySelectorAll('details.schedule-item[data-lat]').forEach(el => {
  const transport = el.querySelector('.transport-tag.ferry');
  const place = {
    el,
    name: el.dataset.name,
    lat: parseFloat(el.dataset.lat),
    lng: parseFloat(el.dataset.lng),
    day: el.closest('.day-content').id,
    time: el.querySelector('.time').textContent,
    type: transport ? 'transport' : el.classList.contains('food-item') ? 'food' : 'attraction'
  };
  places.push(place);

  // "Show on map" button inside each expanded item
  const actions = el.querySelector('.detail-actions');
  if (actions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'show-on-map';
    btn.textContent = '在地圖上看';
    btn.addEventListener('click', () => focusPlace(place));
    actions.prepend(btn);
  }
});

// Extra points that are not expandable schedule items
const extraPlaces = [
  { name: '澳門外港碼頭', lat: 22.1977, lng: 113.5590, day: 'day3', time: '10:00 抵達', type: 'transport' },
  { name: '澳門國際機場', lat: 22.1560, lng: 113.5760, day: 'day5', time: '17:00 前抵達', type: 'transport' }
];
// Day 3 order: ferry terminal (HK) -> outer harbour -> old town; Day 5: airport last
const allPlaces = [];
places.forEach(p => {
  allPlaces.push(p);
  if (p.name === '港澳碼頭') allPlaces.push(extraPlaces[0]);
});
allPlaces.push(extraPlaces[1]);

// Number each place within its day
const dayCount = {};
allPlaces.forEach(p => {
  dayCount[p.day] = (dayCount[p.day] || 0) + 1;
  p.num = dayCount[p.day];
});

// ---------- Map ----------
let map, onlineLayer, routeLine, locationMarker;
let currentFilter = 'hk';

function inBox(p, box) {
  return p.lat >= box[0][0] && p.lat <= box[1][0] && p.lng >= box[0][1] && p.lng <= box[1][1];
}

function matches(p, filter) {
  if (filter === 'hk') return inBox(p, HK);
  if (filter === 'macau') return inBox(p, MACAU);
  return p.day === filter;
}

function initMap() {
  if (map) {
    map.invalidateSize();
    return;
  }
  if (typeof L === 'undefined') {
    document.getElementById('leaflet-map').textContent = '地圖元件載入失敗，請連線後重新整理一次。';
    return;
  }

  map = L.map('leaflet-map', { minZoom: 9, maxZoom: 18, zoomControl: true });
  map.attributionControl.setPrefix(false);

  const blank = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
  const bundled = new Set(typeof OFFLINE_TILES !== 'undefined' ? OFFLINE_TILES : []);

  // Bundled tiles: always available, upscaled beyond zoom 15
  const OfflineLayer = L.TileLayer.extend({
    getTileUrl(coords) {
      const key = coords.z + '/' + coords.x + '/' + coords.y;
      return bundled.has(key) ? 'tiles/' + key + '.png' : blank;
    }
  });
  new OfflineLayer('', {
    minZoom: 9,
    maxZoom: 18,
    maxNativeZoom: 15,
    attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
  }).addTo(map);

  // Live tiles on top when online (sharper, and covers areas outside the bundle)
  onlineLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    minZoom: 9,
    maxZoom: 18,
    crossOrigin: true,
    errorTileUrl: blank
  });
  if (navigator.onLine) onlineLayer.addTo(map);

  allPlaces.forEach(p => {
    p.marker = L.marker([p.lat, p.lng], {
      icon: L.divIcon({
        className: '',
        html: '<span class="map-pin ' + p.type + '">' + p.num + '</span>',
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        popupAnchor: [0, -14]
      }),
      title: p.name
    });
    const box = document.createElement('div');
    box.className = 'map-popup';
    const title = document.createElement('strong');
    title.textContent = p.name;
    const meta = document.createElement('span');
    meta.textContent = 'Day ' + p.day.slice(3) + '・' + p.time;
    box.append(title, meta);
    if (p.el) {
      const go = document.createElement('button');
      go.type = 'button';
      go.textContent = '看行程與介紹';
      go.addEventListener('click', () => openInSchedule(p));
      box.append(go);
    }
    p.marker.bindPopup(box);
  });

  // "My location" button (GPS works without a data connection)
  const Locate = L.Control.extend({
    options: { position: 'topright' },
    onAdd() {
      const btn = L.DomUtil.create('button', 'locate-btn');
      btn.type = 'button';
      btn.textContent = '我的位置';
      L.DomEvent.disableClickPropagation(btn);
      btn.addEventListener('click', () => map.locate({ enableHighAccuracy: true, timeout: 15000 }));
      return btn;
    }
  });
  map.addControl(new Locate());
  map.on('locationfound', e => {
    if (!locationMarker) {
      locationMarker = L.circleMarker(e.latlng, { radius: 8, color: '#fff', weight: 3, fillColor: '#1a73e8', fillOpacity: 1 }).addTo(map);
    }
    locationMarker.setLatLng(e.latlng);
    map.setView(e.latlng, Math.max(map.getZoom(), 15));
  });
  map.on('locationerror', () => alert('無法取得目前位置，請確認已允許定位權限。'));

  applyFilter(currentFilter);
}

function applyFilter(filter, focus) {
  currentFilter = filter;
  document.querySelectorAll('.map-filter').forEach(b => b.classList.toggle('active', b.dataset.filter === filter));
  if (!map) return;

  const shown = allPlaces.filter(p => matches(p, filter));
  allPlaces.forEach(p => {
    if (shown.includes(p)) p.marker.addTo(map);
    else p.marker.remove();
  });

  if (routeLine) routeLine.remove();
  routeLine = null;
  if (filter.startsWith('day')) {
    routeLine = L.polyline(shown.map(p => [p.lat, p.lng]), { color: '#086e76', weight: 3, opacity: 0.7, dashArray: '6 8' }).addTo(map);
  }

  if (focus) {
    map.setView([focus.lat, focus.lng], 15);
    focus.marker.openPopup();
  } else if (shown.length) {
    map.fitBounds(L.latLngBounds(shown.map(p => [p.lat, p.lng])).pad(0.25), { maxZoom: 15 });
  }
}

document.querySelectorAll('.map-filter').forEach(btn => {
  btn.addEventListener('click', () => applyFilter(btn.dataset.filter));
});

function focusPlace(p) {
  currentFilter = p.day;
  showTab('map');
  applyFilter(p.day, p);
  window.scrollTo(0, 0);
}

function openInSchedule(p) {
  showTab('schedule');
  showDay(p.day);
  p.el.open = true;
  p.el.scrollIntoView({ block: 'start' });
}

window.addEventListener('online', () => { if (map && onlineLayer) onlineLayer.addTo(map); });
window.addEventListener('offline', () => { if (map && onlineLayer) onlineLayer.remove(); });

// ---------- Service Worker ----------
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .then(() => console.log('Service Worker registered'))
      .catch(err => console.log('Service Worker registration failed:', err));
  });
}

// ---------- Offline indicator ----------
const offlineBanner = document.createElement('div');
offlineBanner.className = 'offline-banner';
offlineBanner.textContent = '離線模式 - 行程、照片與地圖皆可正常瀏覽';
document.body.appendChild(offlineBanner);

window.addEventListener('online', () => offlineBanner.classList.remove('show'));
window.addEventListener('offline', () => offlineBanner.classList.add('show'));

if (!navigator.onLine) {
  offlineBanner.classList.add('show');
}

// ---------- Deep links: #map, #info, #day3 ----------
(function openFromHash() {
  const id = location.hash.slice(1);
  if (/^day[1-5]$/.test(id)) showDay(id);
  else if (id === 'map' || id === 'info') showTab(id);
  if (id) window.addEventListener('load', () => window.scrollTo(0, 0));
})();
