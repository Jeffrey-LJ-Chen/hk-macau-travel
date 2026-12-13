// ---------- Tabs: info, Day 1-5 (single level) ----------
let currentTab = 'info';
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
  if (tabId === 'schedule') placeMap();
}

function showDay(dayId) {
  currentDay = dayId;
  document.querySelectorAll('.day-content').forEach(c => c.classList.toggle('active', c.id === dayId));
  updateNav();
  if (currentTab === 'schedule') placeMap();
}

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    if (btn.dataset.day) showDay(btn.dataset.day);
    showTab(btn.dataset.tab);
    window.scrollTo(0, 0);
  });
});

// ---------- Organic Maps ----------
// Opens the app at the place when installed (offline too); otherwise falls back to the omaps.app web page.
// Parameter order matters to the app's parser: v, ll, then n.
function organicMapsUrl(p) {
  return 'https://omaps.app/map?v=1&ll=' + p.lat + ',' + p.lng + '&n=' + encodeURIComponent(p.name);
}

function organicMapsLink(p, text) {
  const a = document.createElement('a');
  a.href = organicMapsUrl(p);
  a.target = '_blank';
  a.rel = 'noopener';
  a.className = 'om-link';
  a.textContent = text;
  return a;
}

// ---------- Places (read from the schedule) ----------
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
    btn.after(organicMapsLink(place, 'Organic Maps'));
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
    box.append(organicMapsLink(p, '用 Organic Maps 導航'));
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

}

// The single map lives at the top of whichever day is open
function placeMap() {
  const box = document.getElementById('day-map-box');
  const day = document.getElementById(currentDay);
  if (box.parentNode !== day) day.prepend(box);
  initMap();
  if (map) showDayOnMap(currentDay);
}

function showDayOnMap(dayId, focus) {
  const shown = allPlaces.filter(p => p.day === dayId);
  allPlaces.forEach(p => {
    if (shown.includes(p)) p.marker.addTo(map);
    else p.marker.remove();
  });

  if (routeLine) routeLine.remove();
  routeLine = L.polyline(shown.map(p => [p.lat, p.lng]), { color: '#086e76', weight: 3, opacity: 0.7, dashArray: '6 8' }).addTo(map);

  map.closePopup();
  if (focus) {
    map.setView([focus.lat, focus.lng], 15, { animate: false });
    focus.marker.openPopup();
  } else if (shown.length) {
    // Ferry day covers both cities: frame the Macau stops, the Hong Kong pier is a pan away
    const macau = shown.filter(p => p.lng < 113.8);
    const frame = macau.length && macau.length < shown.length ? macau : shown;
    map.fitBounds(L.latLngBounds(frame.map(p => [p.lat, p.lng])).pad(0.2), { maxZoom: 15, animate: false });
  }
}

function focusPlace(p) {
  showDayOnMap(p.day, p);
  document.getElementById('day-map-box').scrollIntoView({ block: 'start' });
}

function openInSchedule(p) {
  p.el.open = true;
  p.el.scrollIntoView({ block: 'start' });
}

window.addEventListener('online', () => { if (map && onlineLayer) onlineLayer.addTo(map); });
window.addEventListener('offline', () => { if (map && onlineLayer) onlineLayer.remove(); });

// ---------- Export every place as Organic Maps bookmarks (KML) ----------
const DAY_COLOURS = { day1: 'red', day2: 'blue', day3: 'green', day4: 'orange', day5: 'purple' };

function xmlEscape(text) {
  return String(text).replace(/[<>&'"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' }[c]));
}

function buildKml() {
  const styles = Object.values(DAY_COLOURS).map(c =>
    '  <Style id="placemark-' + c + '"><IconStyle><Icon><href>https://omaps.app/placemarks/placemark-' + c + '.png</href></Icon></IconStyle></Style>'
  );
  const marks = allPlaces.map(p => {
    const day = p.day.slice(3);
    const date = document.querySelector('#' + p.day + ' .day-date');
    return [
      '  <Placemark>',
      '    <name>D' + day + '-' + p.num + ' ' + xmlEscape(p.name) + '</name>',
      '    <description>' + xmlEscape((date ? date.textContent + '｜' : '') + p.time.trim()) + '</description>',
      '    <styleUrl>#placemark-' + DAY_COLOURS[p.day] + '</styleUrl>',
      '    <Point><coordinates>' + p.lng + ',' + p.lat + ',0</coordinates></Point>',
      '  </Placemark>'
    ].join('\n');
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<kml xmlns="http://www.opengis.net/kml/2.2">',
    '<Document>',
    '  <name>港澳行程 2027</name>',
    styles.join('\n'),
    marks.join('\n'),
    '</Document>',
    '</kml>',
    ''
  ].join('\n');
}

const exportBtn = document.getElementById('export-kml');
if (exportBtn) {
  exportBtn.addEventListener('click', async () => {
    const name = 'hk-macau-trip.kml';
    const type = 'application/vnd.google-earth.kml+xml';
    const kml = buildKml();

    // Phones: hand the file to the share sheet so it can go straight to Organic Maps
    try {
      const file = new File([kml], name, { type });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: '港澳行程 2027' });
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return; // user closed the share sheet
    }

    // Otherwise download it
    const url = URL.createObjectURL(new Blob([kml], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  });
}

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

// ---------- Start-up ----------
// During the trip, open on today's day
(function selectToday() {
  const start = new Date(2027, 2, 17);
  const now = new Date();
  const diff = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - start) / 86400000);
  if (diff >= 0 && diff <= 4) {
    showDay('day' + (diff + 1));
    showTab('schedule');
  }
})();

// Deep links: #info, #day3
(function openFromHash() {
  const id = location.hash.slice(1);
  if (/^day[1-5]$/.test(id)) {
    showDay(id);
    showTab('schedule');
  } else if (id === 'info') showTab(id);
  if (id) window.addEventListener('load', () => window.scrollTo(0, 0));
})();
