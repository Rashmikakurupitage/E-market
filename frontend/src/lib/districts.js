// Sri Lanka's 25 districts: names in each language and the main town's map position,
// used to show products from the shopper's own district first ("Near me").
export const DISTRICT_INFO = {
  Ampara: { si: 'අම්පාර', ta: 'அம்பாறை', lat: 7.30, lng: 81.67 },
  Anuradhapura: { si: 'අනුරාධපුරය', ta: 'அநுராதபுரம்', lat: 8.31, lng: 80.40 },
  Badulla: { si: 'බදුල්ල', ta: 'பதுளை', lat: 6.99, lng: 81.06 },
  Batticaloa: { si: 'මඩකලපුව', ta: 'மட்டக்களப்பு', lat: 7.72, lng: 81.70 },
  Colombo: { si: 'කොළඹ', ta: 'கொழும்பு', lat: 6.93, lng: 79.86 },
  Galle: { si: 'ගාල්ල', ta: 'காலி', lat: 6.05, lng: 80.22 },
  Gampaha: { si: 'ගම්පහ', ta: 'கம்பஹா', lat: 7.09, lng: 79.99 },
  Hambantota: { si: 'හම්බන්තොට', ta: 'அம்பாந்தோட்டை', lat: 6.12, lng: 81.12 },
  Jaffna: { si: 'යාපනය', ta: 'யாழ்ப்பாணம்', lat: 9.66, lng: 80.02 },
  Kalutara: { si: 'කළුතර', ta: 'களுத்துறை', lat: 6.58, lng: 79.96 },
  Kandy: { si: 'මහනුවර', ta: 'கண்டி', lat: 7.29, lng: 80.63 },
  Kegalle: { si: 'කෑගල්ල', ta: 'கேகாலை', lat: 7.25, lng: 80.35 },
  Kilinochchi: { si: 'කිලිනොච්චිය', ta: 'கிளிநொச்சி', lat: 9.39, lng: 80.40 },
  Kurunegala: { si: 'කුරුණෑගල', ta: 'குருநாகல்', lat: 7.49, lng: 80.36 },
  Mannar: { si: 'මන්නාරම', ta: 'மன்னார்', lat: 8.98, lng: 79.90 },
  Matale: { si: 'මාතලේ', ta: 'மாத்தளை', lat: 7.47, lng: 80.62 },
  Matara: { si: 'මාතර', ta: 'மாத்தறை', lat: 5.95, lng: 80.54 },
  Monaragala: { si: 'මොණරාගල', ta: 'மொனராகலை', lat: 6.87, lng: 81.35 },
  Mullaitivu: { si: 'මුලතිව්', ta: 'முல்லைத்தீவு', lat: 9.27, lng: 80.81 },
  'Nuwara Eliya': { si: 'නුවරඑළිය', ta: 'நுவரெலியா', lat: 6.97, lng: 80.78 },
  Polonnaruwa: { si: 'පොළොන්නරුව', ta: 'பொலன்னறுவை', lat: 7.94, lng: 81.00 },
  Puttalam: { si: 'පුත්තලම', ta: 'புத்தளம்', lat: 8.04, lng: 79.84 },
  Ratnapura: { si: 'රත්නපුර', ta: 'இரத்தினபுரி', lat: 6.68, lng: 80.40 },
  Trincomalee: { si: 'ත්‍රිකුණාමලය', ta: 'திருகோணமலை', lat: 8.57, lng: 81.23 },
  Vavuniya: { si: 'වව්නියාව', ta: 'வவுனியா', lat: 8.75, lng: 80.50 },
};

// "Kandy District" and "kandy" both become "Kandy"
export function canonicalDistrict(name) {
  const clean = String(name || '').replace(/\s+District$/i, '').trim().toLowerCase();
  return Object.keys(DISTRICT_INFO).find((key) => key.toLowerCase() === clean) || null;
}

export function districtName(name, lang = 'en') {
  const key = canonicalDistrict(name);
  if (!key) return name || '';
  return (lang !== 'en' && DISTRICT_INFO[key][lang]) || key;
}

// Straight-line km between two points
function km(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

// Rough road distance between two districts' main towns (0 for the same district), or null if unknown
export function districtDistance(from, to) {
  const a = DISTRICT_INFO[canonicalDistrict(from)];
  const b = DISTRICT_INFO[canonicalDistrict(to)];
  if (!a || !b) return null;
  if (a === b) return 0;
  return Math.round((km(a, b) * 1.3) / 5) * 5; // roads wind, so a little more than a straight line
}

// The district whose main town is closest to a GPS position
export function nearestDistrict(lat, lng) {
  let best = null;
  let bestKm = Infinity;
  for (const [name, info] of Object.entries(DISTRICT_INFO)) {
    const d = km({ lat, lng }, info);
    if (d < bestKm) {
      best = name;
      bestKm = d;
    }
  }
  return bestKm < 150 ? best : null; // far away means not in Sri Lanka
}

const HOME_KEY = 'lw-home-district';
export function loadHomeDistrict() {
  try {
    return canonicalDistrict(localStorage.getItem(HOME_KEY));
  } catch {
    return null;
  }
}
export function saveHomeDistrict(name) {
  try {
    if (name) localStorage.setItem(HOME_KEY, name);
    else localStorage.removeItem(HOME_KEY);
  } catch {
    // Private browsing: it just won't be remembered
  }
}
