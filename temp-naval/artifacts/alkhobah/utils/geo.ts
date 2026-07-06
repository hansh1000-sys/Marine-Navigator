const EARTH_RADIUS_NM = 3440.065;

export function haversineNM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return EARTH_RADIUS_NM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function bearing(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const y = Math.sin(dLon) * Math.cos((lat2 * Math.PI) / 180);
  const x =
    Math.cos((lat1 * Math.PI) / 180) * Math.sin((lat2 * Math.PI) / 180) -
    Math.sin((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.cos(dLon);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function formatLatDM(lat: number): string {
  const dir = lat >= 0 ? "N" : "S";
  const abs = Math.abs(lat);
  const deg = Math.floor(abs);
  const min = (abs - deg) * 60;
  return `${dir}${deg}°${min.toFixed(3)}'`;
}

export function formatLonDM(lon: number): string {
  const dir = lon >= 0 ? "E" : "W";
  const abs = Math.abs(lon);
  const deg = Math.floor(abs);
  const min = (abs - deg) * 60;
  return `${dir}${deg}°${min.toFixed(3)}'`;
}

export function formatCoordDM(lat: number, lon: number): string {
  return `${formatLatDM(lat)} ${formatLonDM(lon)}`;
}

export function parseDMCoord(str: string): number | null {
  if (!str) return null;
  str = str.trim();

  const decimal = parseFloat(str.replace(",", "."));
  if (!isNaN(decimal) && !/[°'"NSEWnsew]/.test(str) && str.split(".").length <= 2) {
    return decimal;
  }

  const patterns = [
    /^([NS])\s*(\d+)[°\s]+(\d+\.?\d*)['']?\s*$/i,
    /^(\d+)[°\s]+(\d+\.?\d*)['']?\s*([NS])\s*$/i,
    /^([EW])\s*(\d+)[°\s]+(\d+\.?\d*)['']?\s*$/i,
    /^(\d+)[°\s]+(\d+\.?\d*)['']?\s*([EW])\s*$/i,
  ];

  for (const pat of patterns) {
    const m = str.match(pat);
    if (m) {
      let deg: number, min: number, dir: string;
      if (/^[NSEWnsew]/.test(m[1])) {
        dir = m[1].toUpperCase();
        deg = parseInt(m[2]);
        min = parseFloat(m[3]);
      } else {
        deg = parseInt(m[1]);
        min = parseFloat(m[2]);
        dir = m[3].toUpperCase();
      }
      if (isNaN(deg) || isNaN(min) || min >= 60) return null;
      const val = deg + min / 60;
      return dir === "S" || dir === "W" ? -val : val;
    }
  }

  return null;
}

export function parseCompactDM(
  digits: string,
  isLon: boolean,
  hemi: "N" | "S" | "E" | "W"
): number | null {
  const d = digits.replace(/\D/g, "");
  let deg: number, minInt: number, minDec: number;

  if (isLon && d.length === 8) {
    deg = parseInt(d.slice(0, 3));
    minInt = parseInt(d.slice(3, 5));
    minDec = parseInt(d.slice(5, 8)) / 1000;
  } else if (d.length === 7) {
    deg = parseInt(d.slice(0, 2));
    minInt = parseInt(d.slice(2, 4));
    minDec = parseInt(d.slice(4, 7)) / 1000;
  } else {
    return null;
  }

  const totalMin = minInt + minDec;
  if (totalMin >= 60) return null;
  if (!isLon && deg > 90) return null;
  if (isLon && deg > 180) return null;

  const val = deg + totalMin / 60;
  return hemi === "S" || hemi === "W" ? -val : val;
}

export function previewCompactDM(
  digits: string,
  isLon: boolean,
  hemi: "N" | "S" | "E" | "W"
): string {
  const d = digits.replace(/\D/g, "");
  if (d.length === 0) return "";

  if (isLon && d.length === 8) {
    const deg = parseInt(d.slice(0, 3));
    const min = parseInt(d.slice(3, 5));
    const dec = d.slice(5, 8);
    return `${hemi}${deg}°${min}.${dec}'`;
  } else if (d.length === 7) {
    const deg = parseInt(d.slice(0, 2));
    const min = parseInt(d.slice(2, 4));
    const dec = d.slice(4, 7);
    return `${hemi}${deg}°${min}.${dec}'`;
  } else if (d.length >= 2) {
    return `${hemi}${d}...`;
  }
  return d;
}

export function formatDistance(nm: number): string {
  if (nm < 0.1) {
    return `${(nm * 1852).toFixed(0)} م`;
  }
  return `${nm.toFixed(2)} م.ب.`;
}

export function formatSpeed(ms: number): string {
  const knots = ms * 1.94384;
  return `${knots.toFixed(1)} عق`;
}

export function formatETA(distanceNM: number, speedKnots: number): string {
  if (speedKnots < 0.1) return "--:--";
  const hours = distanceNM / speedKnots;
  const h = Math.floor(hours);
  const m = Math.floor((hours - h) * 60);
  return `${h.toString().padStart(2, "0")}:${m.toString().padStart(2, "0")}`;
}

export function formatBearing(deg: number): string {
  return `${Math.round(deg)}°`;
}

export function generateId(): string {
  return Date.now().toString() + Math.random().toString(36).substr(2, 9);
}
