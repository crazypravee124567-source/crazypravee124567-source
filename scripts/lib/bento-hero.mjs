import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import sharp from "sharp";
import { escapeXml } from "./xml.mjs";

const GENERATOR_VERSION = "bento-dashboard-v3-photo";

const palettes = {
  ocean: {
    dark: {
      bgStart: "#040D14",
      bgEnd: "#0B1524",
      card: "#0A1924",
      cardAlt: "#0D202E",
      portraitBg: "#061119",
      portraitInk: "#67E8F9",
      border: "#1E3A4C",
      borderHi: "#2DD4BF",
      text: "#F0FDFA",
      textMuted: "#8BA7B3",
      accent: "#2DD4BF",
      accent2: "#38BDF8",
      accent3: "#818CF8",
      live: "#34D399",
      chipBg: "#0F2936",
      dotGrid: "#1E3A4C"
    },
    light: {
      bgStart: "#F4FBFC",
      bgEnd: "#EEF2FF",
      card: "#FFFFFF",
      cardAlt: "#F8FAFC",
      portraitBg: "#F1F5F9",
      portraitInk: "#0F2933",
      border: "#CBD5E1",
      borderHi: "#0D9488",
      text: "#0F172A",
      textMuted: "#475569",
      accent: "#0F766E",
      accent2: "#0284C7",
      accent3: "#4F46E5",
      live: "#059669",
      chipBg: "#F0FDFA",
      dotGrid: "#CBD5E1"
    }
  },
  signal: {
    dark: {
      bgStart: "#020617",
      bgEnd: "#0F172A",
      card: "#0B1220",
      cardAlt: "#111B30",
      portraitBg: "#060B16",
      portraitInk: "#67E8F9",
      border: "#1E293B",
      borderHi: "#22D3EE",
      text: "#F8FAFC",
      textMuted: "#94A3B8",
      accent: "#22D3EE",
      accent2: "#818CF8",
      accent3: "#34D399",
      live: "#10B981",
      chipBg: "#111C32",
      dotGrid: "#1E293B"
    },
    light: {
      bgStart: "#F8FAFC",
      bgEnd: "#F5F3FF",
      card: "#FFFFFF",
      cardAlt: "#F8FAFC",
      portraitBg: "#F1F5F9",
      portraitInk: "#0F172A",
      border: "#CBD5E1",
      borderHi: "#0891B2",
      text: "#0F172A",
      textMuted: "#475569",
      accent: "#0891B2",
      accent2: "#6D28D9",
      accent3: "#059669",
      live: "#047857",
      chipBg: "#ECFEFF",
      dotGrid: "#CBD5E1"
    }
  },
  solar: {
    dark: {
      bgStart: "#090D14",
      bgEnd: "#1A141E",
      card: "#121620",
      cardAlt: "#191E2B",
      portraitBg: "#0C1018",
      portraitInk: "#FDE68A",
      border: "#2A2F3D",
      borderHi: "#F59E0B",
      text: "#F8FAFC",
      textMuted: "#9CA3AF",
      accent: "#F59E0B",
      accent2: "#22D3EE",
      accent3: "#FB7185",
      live: "#34D399",
      chipBg: "#1F2433",
      dotGrid: "#2A2F3D"
    },
    light: {
      bgStart: "#FFFBEB",
      bgEnd: "#F8FAFC",
      card: "#FFFFFF",
      cardAlt: "#FFFDF7",
      portraitBg: "#F5F5F4",
      portraitInk: "#292524",
      border: "#D6D3D1",
      borderHi: "#D97706",
      text: "#1C1917",
      textMuted: "#57534E",
      accent: "#B45309",
      accent2: "#0284C7",
      accent3: "#BE123C",
      live: "#047857",
      chipBg: "#FEF3C7",
      dotGrid: "#D6D3D1"
    }
  }
};

function extractAsciiLines(svgText) {
  const match = svgText.match(/<text class="ascii(?:-static)?"[^>]*>([\s\S]*?)<\/text>/);
  if (!match) return null;
  const lines = [];
  const tspanRegex = /<tspan[^>]*>([\s\S]*?)<\/tspan>/g;
  let tspanMatch;
  while ((tspanMatch = tspanRegex.exec(match[1])) !== null) {
    lines.push(tspanMatch[1]);
  }
  return lines.length > 0 ? lines : null;
}

export async function loadExistingAsciiPortrait(heroDirectory) {
  const entries = await readdir(heroDirectory).catch(() => []);
  const desktopCandidates = entries.filter((name) => !name.includes("mobile") && name.endsWith("-dark.svg"));
  const mobileCandidates = entries.filter((name) => name.includes("mobile") && name.endsWith("-dark.svg"));

  let desktop = null;
  let mobile = null;

  for (const file of desktopCandidates) {
    const lines = extractAsciiLines(await readFile(resolve(heroDirectory, file), "utf8"));
    if (lines) {
      desktop = lines;
      break;
    }
  }
  for (const file of mobileCandidates) {
    const lines = extractAsciiLines(await readFile(resolve(heroDirectory, file), "utf8"));
    if (lines) {
      mobile = lines;
      break;
    }
  }

  if (!desktop) {
    throw new Error("Could not find an existing desktop ASCII portrait SVG in assets/hero/.");
  }
  return { desktop, mobile: mobile || desktop };
}

function renderStaticAsciiTspans(lines, { x, y, lineHeight }) {
  return lines
    .map((rawLine, index) => `<tspan x="${x}" y="${(y + index * lineHeight).toFixed(2)}" xml:space="preserve">${rawLine}</tspan>`)
    .join("\n");
}

function shortLocation(location) {
  const parts = location.split(",").map((part) => part.trim());
  if (parts.length >= 3) return `${parts[0]}, ${parts[parts.length - 1]}`;
  return location;
}

function extractEmbeddedPhoto(svgText) {
  const match = svgText.match(/<image[^>]*href="(data:image\/(?:jpeg|png);base64,[^"]+)"/);
  return match ? match[1] : null;
}

export async function loadPhotoDataUri(photoPath, heroDirectory) {
  if (photoPath) {
    const buffer = await sharp(resolve(photoPath))
      .rotate()
      .resize(752, 784, { fit: "cover", position: "top" })
      .jpeg({ quality: 90, mozjpeg: true })
      .toBuffer();
    return `data:image/jpeg;base64,${buffer.toString("base64")}`;
  }

  const entries = await readdir(heroDirectory).catch(() => []);
  for (const file of entries.filter((name) => name.endsWith("-dark.svg"))) {
    const dataUri = extractEmbeddedPhoto(await readFile(resolve(heroDirectory, file), "utf8"));
    if (dataUri) return dataUri;
  }
  return null;
}

function createDesktopSvg(config, c, asciiLines, repoCount, photoDataUri) {
  const W = 1180;
  const H = 486;
  const portraitCard = { x: 20, y: 20, w: 404, h: 446, r: 20 };
  const portraitClip = { x: 34, y: 60, w: 376, h: 392, r: 14 };
  const portraitContent = photoDataUri
    ? `<rect x="${portraitClip.x}" y="${portraitClip.y}" width="${portraitClip.w}" height="${portraitClip.h}" rx="${portraitClip.r}" fill="#FFFFFF" stroke="${c.border}" stroke-width="1"/>
<image href="${photoDataUri}" x="${portraitClip.x}" y="${portraitClip.y}" width="${portraitClip.w}" height="${portraitClip.h}" preserveAspectRatio="xMidYMin slice" clip-path="url(#portrait-clip)"/>
<rect x="${portraitClip.x}" y="${portraitClip.y}" width="${portraitClip.w}" height="${portraitClip.h}" rx="${portraitClip.r}" fill="none" stroke="${c.border}" stroke-width="1"/>`
    : (() => {
        const asciiLineHeight = 5.95;
        const asciiBlockHeight = (asciiLines.length - 1) * asciiLineHeight;
        const asciiStartY = portraitClip.y + (portraitClip.h - asciiBlockHeight) / 2 + 2;
        const asciiX = portraitClip.x + portraitClip.w / 2;
        const asciiTspans = renderStaticAsciiTspans(asciiLines, {
          x: asciiX,
          y: asciiStartY,
          lineHeight: asciiLineHeight
        });
        return `<rect x="${portraitClip.x}" y="${portraitClip.y}" width="${portraitClip.w}" height="${portraitClip.h}" rx="${portraitClip.r}" fill="${c.portraitBg}" stroke="${c.border}" stroke-width="1"/>
<g clip-path="url(#portrait-clip)">
  <text class="ascii-static">
${asciiTspans}
  </text>
</g>`;
      })();

  const rightX = 442;
  const rightW = 718;
  const topCard = { x: rightX, y: 20, w: rightW, h: 174, r: 20 };
  const metricY = 210;
  const metricH = 98;
  const metricGap = 14;
  const metricW = (rightW - metricGap * 2) / 3;
  const buildsCard = { x: rightX, y: 324, w: rightW, h: 142, r: 20 };

  const projects = config.projects.slice(0, 4);
  const pillW = (buildsCard.w - 48 - 14) / 2;
  const pillH = 42;
  const buildPills = projects.map((project, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const px = buildsCard.x + 24 + col * (pillW + 14);
    const py = buildsCard.y + 44 + row * (pillH + 10);
    const dotColors = [c.accent, c.accent2, c.accent3, c.live];
    return `<g>
      <rect x="${px}" y="${py}" width="${pillW}" height="${pillH}" rx="10" fill="${c.chipBg}" stroke="${c.border}" stroke-width="1"/>
      <circle cx="${px + 18}" cy="${py + pillH / 2}" r="4" fill="${dotColors[i % dotColors.length]}"/>
      <text x="${px + 32}" y="${py + 19}" class="pill-title" fill="${c.text}">${escapeXml(project.name)}</text>
      <text x="${px + 32}" y="${py + 33}" class="pill-sub" fill="${c.textMuted}">${escapeXml(project.heroLabel)}</text>
      <text x="${px + pillW - 14}" y="${py + 25}" text-anchor="end" class="pill-arrow" fill="${c.textMuted}">↗</text>
    </g>`;
  }).join("\n");

  const metrics = [
    { label: "PRIMARY STACK", value: "MERN · TS · Java", sub: "Full-stack & REST APIs", accent: c.accent },
    { label: "DOMAIN FOCUS", value: "3D UI · HealthTech", sub: "UX & Performance", accent: c.accent2 },
    { label: "PUBLIC REPOS", value: `${repoCount}+`, sub: "Shipped on GitHub", accent: c.accent3 }
  ];

  const metricCards = metrics.map((m, i) => {
    const mx = rightX + i * (metricW + metricGap);
    return `<g>
      <rect x="${mx}" y="${metricY}" width="${metricW}" height="${metricH}" rx="16" fill="${c.card}" stroke="${c.border}" stroke-width="1"/>
      <rect x="${mx + 18}" y="${metricY}" width="44" height="3" rx="1.5" fill="${m.accent}"/>
      <text x="${mx + 18}" y="${metricY + 28}" class="eyebrow" fill="${c.textMuted}">${escapeXml(m.label)}</text>
      <text x="${mx + 18}" y="${metricY + 58}" class="metric-val" fill="${c.text}">${escapeXml(m.value)}</text>
      <text x="${mx + 18}" y="${metricY + 78}" class="metric-sub" fill="${c.textMuted}">${escapeXml(m.sub)}</text>
    </g>`;
  }).join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="title desc">
<title id="title">${escapeXml(config.profile.name)} - ${escapeXml(config.profile.headline)}</title>
<desc id="desc">Modern bento dashboard profile card with a static ASCII portrait and live-styled developer highlights.</desc>
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="${c.bgStart}"/>
    <stop offset="100%" stop-color="${c.bgEnd}"/>
  </linearGradient>
  <linearGradient id="accent-bar" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0%" stop-color="${c.accent}">
      <animate attributeName="stop-color" values="${c.accent};${c.accent2};${c.accent3};${c.accent}" dur="8s" repeatCount="indefinite"/>
    </stop>
    <stop offset="50%" stop-color="${c.accent2}">
      <animate attributeName="stop-color" values="${c.accent2};${c.accent3};${c.accent};${c.accent2}" dur="8s" repeatCount="indefinite"/>
    </stop>
    <stop offset="100%" stop-color="${c.accent3}">
      <animate attributeName="stop-color" values="${c.accent3};${c.accent};${c.accent2};${c.accent3}" dur="8s" repeatCount="indefinite"/>
    </stop>
  </linearGradient>
  <linearGradient id="shimmer" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0%" stop-color="${c.accent}" stop-opacity="0"/>
    <stop offset="50%" stop-color="${c.accent}" stop-opacity="0.35"/>
    <stop offset="100%" stop-color="${c.accent2}" stop-opacity="0"/>
  </linearGradient>
  <pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse">
    <circle cx="2" cy="2" r="0.9" fill="${c.dotGrid}" opacity="0.45"/>
  </pattern>
  <clipPath id="portrait-clip">
    <rect x="${portraitClip.x}" y="${portraitClip.y}" width="${portraitClip.w}" height="${portraitClip.h}" rx="${portraitClip.r}"/>
  </clipPath>
  <clipPath id="top-card-clip">
    <rect x="${topCard.x}" y="${topCard.y}" width="${topCard.w}" height="${topCard.h}" rx="${topCard.r}"/>
  </clipPath>
  <style>
    .sans { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif; }
    .mono { font-family: 'JetBrains Mono', 'Fira Code', 'Cascadia Code', Consolas, 'Courier New', monospace; }
    .ascii-static { font-family: Consolas, 'Courier New', monospace; font-size: 6.1px; fill: ${c.portraitInk}; letter-spacing: -0.2px; text-anchor: middle; }
    .eyebrow { font-family: Consolas, 'Courier New', monospace; font-size: 10.5px; font-weight: 700; letter-spacing: 1.6px; }
    .name { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif; font-size: 38px; font-weight: 800; letter-spacing: -0.6px; }
    .headline { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif; font-size: 17px; font-weight: 600; }
    .meta { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif; font-size: 13px; font-weight: 500; }
    .status-text { font-family: Consolas, 'Courier New', monospace; font-size: 10.5px; font-weight: 700; letter-spacing: 0.9px; }
    .metric-val { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif; font-size: 20px; font-weight: 700; letter-spacing: -0.3px; }
    .metric-sub { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif; font-size: 12px; }
    .pill-title { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif; font-size: 13px; font-weight: 700; }
    .pill-sub { font-family: Consolas, 'Courier New', monospace; font-size: 10.5px; }
    .pill-arrow { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 13px; font-weight: 600; }
    text, tspan { white-space: pre; }
  </style>
</defs>

<!-- Background canvas -->
<rect width="${W}" height="${H}" rx="24" fill="url(#bg)"/>
<rect width="${W}" height="${H}" rx="24" fill="url(#dots)"/>
<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="23" fill="none" stroke="${c.border}" stroke-width="1.5"/>

<!-- LEFT BENTO: STATIC PORTRAIT CARD (NO ANIMATION OVER PORTRAIT) -->
<rect x="${portraitCard.x}" y="${portraitCard.y}" width="${portraitCard.w}" height="${portraitCard.h}" rx="${portraitCard.r}" fill="${c.card}" stroke="${c.border}" stroke-width="1.2"/>
<text x="${portraitCard.x + 22}" y="${portraitCard.y + 27}" class="eyebrow" fill="${c.textMuted}">PORTRAIT // ${escapeXml(config.profile.name.split(" ")[0])}</text>
<circle cx="${portraitCard.x + portraitCard.w - 24}" cy="${portraitCard.y + 22}" r="4" fill="${c.accent}"/>
${portraitContent}

<!-- RIGHT TOP BENTO: IDENTITY & LIVE STATUS (ANIMATED CHROME) -->
<rect x="${topCard.x}" y="${topCard.y}" width="${topCard.w}" height="${topCard.h}" rx="${topCard.r}" fill="${c.card}" stroke="${c.border}" stroke-width="1.2"/>
<g clip-path="url(#top-card-clip)">
  <rect x="${topCard.x}" y="${topCard.y}" width="${topCard.w}" height="4" fill="url(#accent-bar)"/>
  <rect x="${topCard.x - 180}" y="${topCard.y}" width="180" height="4" fill="url(#shimmer)">
    <animateTransform attributeName="transform" type="translate" from="0 0" to="${topCard.w + 360} 0" dur="3.6s" repeatCount="indefinite"/>
  </rect>
</g>

<text x="${topCard.x + 28}" y="${topCard.y + 38}" class="eyebrow" fill="${c.accent}">DEVELOPER PROFILE // 2026</text>

<!-- Animated live status pill -->
<g>
  <rect x="${topCard.x + topCard.w - 196}" y="${topCard.y + 20}" width="168" height="26" rx="13" fill="${c.chipBg}" stroke="${c.borderHi}" stroke-opacity="0.45" stroke-width="1"/>
  <circle cx="${topCard.x + topCard.w - 180}" cy="${topCard.y + 33}" r="4" fill="${c.live}">
    <animate attributeName="opacity" values="1;0.3;1" dur="1.8s" repeatCount="indefinite"/>
  </circle>
  <circle cx="${topCard.x + topCard.w - 180}" cy="${topCard.y + 33}" r="4" fill="none" stroke="${c.live}" stroke-width="1.2">
    <animate attributeName="r" values="4;9;4" dur="1.8s" repeatCount="indefinite"/>
    <animate attributeName="opacity" values="0.7;0;0.7" dur="1.8s" repeatCount="indefinite"/>
  </circle>
  <text x="${topCard.x + topCard.w - 166}" y="${topCard.y + 37}" class="status-text" fill="${c.live}">ACTIVE · BUILDING</text>
</g>

<text x="${topCard.x + 28}" y="${topCard.y + 88}" class="name" fill="${c.text}">${escapeXml(config.profile.name)}</text>
<text x="${topCard.x + 28}" y="${topCard.y + 116}" class="headline" fill="${c.accent}">${escapeXml(config.profile.headline)}<tspan fill="${c.textMuted}" dx="10">·</tspan><tspan fill="${c.textMuted}" dx="10">@${escapeXml(config.profile.username)}</tspan></text>

<!-- Location & Affiliation chips -->
<line x1="${topCard.x + 28}" y1="${topCard.y + 134}" x2="${topCard.x + topCard.w - 28}" y2="${topCard.y + 134}" stroke="${c.border}" stroke-width="1"/>
<g transform="translate(${topCard.x + 28}, ${topCard.y + 145})">
  <path d="M8 2L1 5.5L8 9L15 5.5L8 2Z M4 7.5V11C4 12.1 5.8 13 8 13C10.2 13 12 12.1 12 11V7.5" fill="none" stroke="${c.accent}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
</g>
<text x="${topCard.x + 50}" y="${topCard.y + 157}" class="meta" fill="${c.text}">${escapeXml(config.profile.affiliation)}</text>
<g transform="translate(${topCard.x + 258}, ${topCard.y + 145})">
  <path d="M8 1.5C5.2 1.5 3 3.7 3 6.5C3 10.2 8 14.5 8 14.5C8 14.5 13 10.2 13 6.5C13 3.7 10.8 1.5 8 1.5Z" fill="none" stroke="${c.accent2}" stroke-width="1.4" stroke-linejoin="round"/>
  <circle cx="8" cy="6.5" r="1.7" fill="${c.accent2}"/>
</g>
<text x="${topCard.x + 279}" y="${topCard.y + 157}" class="meta" fill="${c.text}">${escapeXml(shortLocation(config.profile.location))}</text>

<!-- RIGHT MIDDLE BENTO: 3 METRIC TILES -->
${metricCards}

<!-- RIGHT BOTTOM BENTO: 2026 SHIPPED BUILDS -->
<rect x="${buildsCard.x}" y="${buildsCard.y}" width="${buildsCard.w}" height="${buildsCard.h}" rx="${buildsCard.r}" fill="${c.card}" stroke="${c.border}" stroke-width="1.2"/>
<text x="${buildsCard.x + 24}" y="${buildsCard.y + 28}" class="eyebrow" fill="${c.textMuted}">FEATURED BUILDS // 2026</text>
<rect x="${buildsCard.x + buildsCard.w - 110}" y="${buildsCard.y + 16}" width="86" height="2" rx="1" fill="url(#accent-bar)" opacity="0.85"/>
${buildPills}
</svg>`;
}

function createMobileSvg(config, c, asciiLines, repoCount, photoDataUri) {
  const W = 720;
  const H = 980;
  const topCard = { x: 24, y: 24, w: 672, h: 196, r: 20 };
  const portraitCard = { x: 24, y: 238, w: 672, h: 356, r: 20 };
  const portraitClip = photoDataUri
    ? { x: 206, y: 274, w: 308, h: 304, r: 16 }
    : { x: 184, y: 280, w: 352, h: 294, r: 12 };
  const portraitContent = photoDataUri
    ? `<rect x="${portraitClip.x}" y="${portraitClip.y}" width="${portraitClip.w}" height="${portraitClip.h}" rx="${portraitClip.r}" fill="#FFFFFF" stroke="${c.border}" stroke-width="1"/>
<image href="${photoDataUri}" x="${portraitClip.x}" y="${portraitClip.y}" width="${portraitClip.w}" height="${portraitClip.h}" preserveAspectRatio="xMidYMin slice" clip-path="url(#portrait-clip)"/>
<rect x="${portraitClip.x}" y="${portraitClip.y}" width="${portraitClip.w}" height="${portraitClip.h}" rx="${portraitClip.r}" fill="none" stroke="${c.border}" stroke-width="1"/>`
    : (() => {
        const asciiLineHeight = 5.15;
        const asciiBlockHeight = (asciiLines.length - 1) * asciiLineHeight;
        const asciiStartY = portraitClip.y + (portraitClip.h - asciiBlockHeight) / 2 + 2;
        const asciiX = portraitClip.x + portraitClip.w / 2;
        const asciiTspans = renderStaticAsciiTspans(asciiLines, {
          x: asciiX,
          y: asciiStartY,
          lineHeight: asciiLineHeight
        });
        return `<rect x="${portraitClip.x}" y="${portraitClip.y}" width="${portraitClip.w}" height="${portraitClip.h}" rx="${portraitClip.r}" fill="${c.portraitBg}" stroke="${c.border}" stroke-width="1"/>
<g clip-path="url(#portrait-clip)">
  <text class="ascii-static">
${asciiTspans}
  </text>
</g>`;
      })();

  const metricY = 612;
  const metricH = 98;
  const metricGap = 12;
  const metricW = (672 - metricGap * 2) / 3;
  const metrics = [
    { label: "STACK", value: "MERN · TS · Java", sub: "Full-stack APIs", accent: c.accent },
    { label: "FOCUS", value: "3D · HealthTech", sub: "UX & Perf", accent: c.accent2 },
    { label: "REPOS", value: `${repoCount}+`, sub: "Public GitHub", accent: c.accent3 }
  ];
  const metricCards = metrics.map((m, i) => {
    const mx = 24 + i * (metricW + metricGap);
    return `<g>
      <rect x="${mx}" y="${metricY}" width="${metricW}" height="${metricH}" rx="16" fill="${c.card}" stroke="${c.border}" stroke-width="1"/>
      <rect x="${mx + 16}" y="${metricY}" width="40" height="3" rx="1.5" fill="${m.accent}"/>
      <text x="${mx + 16}" y="${metricY + 28}" class="eyebrow" fill="${c.textMuted}">${escapeXml(m.label)}</text>
      <text x="${mx + 16}" y="${metricY + 58}" class="metric-val" fill="${c.text}">${escapeXml(m.value)}</text>
      <text x="${mx + 16}" y="${metricY + 78}" class="metric-sub" fill="${c.textMuted}">${escapeXml(m.sub)}</text>
    </g>`;
  }).join("\n");

  const buildsCard = { x: 24, y: 728, w: 672, h: 228, r: 20 };
  const pillW = (buildsCard.w - 40 - 12) / 2;
  const pillH = 68;
  const dotColors = [c.accent, c.accent2, c.accent3, c.live];
  const buildPills = config.projects.slice(0, 4).map((project, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const px = buildsCard.x + 20 + col * (pillW + 12);
    const py = buildsCard.y + 54 + row * (pillH + 12);
    return `<g>
      <rect x="${px}" y="${py}" width="${pillW}" height="${pillH}" rx="12" fill="${c.chipBg}" stroke="${c.border}" stroke-width="1"/>
      <circle cx="${px + 18}" cy="${py + 25}" r="4" fill="${dotColors[i % dotColors.length]}"/>
      <text x="${px + 32}" y="${py + 30}" class="pill-title" fill="${c.text}">${escapeXml(project.name)}</text>
      <text x="${px + 32}" y="${py + 50}" class="pill-sub" fill="${c.textMuted}">${escapeXml(project.heroLabel)}</text>
    </g>`;
  }).join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="title desc">
<title id="title">${escapeXml(config.profile.name)} - ${escapeXml(config.profile.headline)}</title>
<desc id="desc">Mobile bento dashboard profile card with a static ASCII portrait and developer highlights.</desc>
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="${c.bgStart}"/>
    <stop offset="100%" stop-color="${c.bgEnd}"/>
  </linearGradient>
  <linearGradient id="accent-bar" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0%" stop-color="${c.accent}">
      <animate attributeName="stop-color" values="${c.accent};${c.accent2};${c.accent3};${c.accent}" dur="8s" repeatCount="indefinite"/>
    </stop>
    <stop offset="100%" stop-color="${c.accent3}">
      <animate attributeName="stop-color" values="${c.accent3};${c.accent};${c.accent2};${c.accent3}" dur="8s" repeatCount="indefinite"/>
    </stop>
  </linearGradient>
  <pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse">
    <circle cx="2" cy="2" r="0.9" fill="${c.dotGrid}" opacity="0.45"/>
  </pattern>
  <clipPath id="portrait-clip">
    <rect x="${portraitClip.x}" y="${portraitClip.y}" width="${portraitClip.w}" height="${portraitClip.h}" rx="${portraitClip.r}"/>
  </clipPath>
  <clipPath id="top-card-clip">
    <rect x="${topCard.x}" y="${topCard.y}" width="${topCard.w}" height="${topCard.h}" rx="${topCard.r}"/>
  </clipPath>
  <style>
    .ascii-static { font-family: Consolas, 'Courier New', monospace; font-size: 5.4px; fill: ${c.portraitInk}; letter-spacing: -0.2px; text-anchor: middle; }
    .eyebrow { font-family: Consolas, 'Courier New', monospace; font-size: 11px; font-weight: 700; letter-spacing: 1.5px; }
    .name { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif; font-size: 36px; font-weight: 800; letter-spacing: -0.5px; }
    .headline { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif; font-size: 18px; font-weight: 600; }
    .meta { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif; font-size: 13px; font-weight: 500; }
    .status-text { font-family: Consolas, 'Courier New', monospace; font-size: 10.5px; font-weight: 700; letter-spacing: 0.8px; }
    .metric-val { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif; font-size: 18px; font-weight: 700; }
    .metric-sub { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif; font-size: 12px; }
    .pill-title { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Roboto, sans-serif; font-size: 15px; font-weight: 700; }
    .pill-sub { font-family: Consolas, 'Courier New', monospace; font-size: 11.5px; }
    text, tspan { white-space: pre; }
  </style>
</defs>

<rect width="${W}" height="${H}" rx="24" fill="url(#bg)"/>
<rect width="${W}" height="${H}" rx="24" fill="url(#dots)"/>
<rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="23" fill="none" stroke="${c.border}" stroke-width="1.5"/>

<!-- IDENTITY CARD -->
<rect x="${topCard.x}" y="${topCard.y}" width="${topCard.w}" height="${topCard.h}" rx="${topCard.r}" fill="${c.card}" stroke="${c.border}" stroke-width="1.2"/>
<g clip-path="url(#top-card-clip)">
  <rect x="${topCard.x}" y="${topCard.y}" width="${topCard.w}" height="4" fill="url(#accent-bar)"/>
</g>
<text x="${topCard.x + 26}" y="${topCard.y + 38}" class="eyebrow" fill="${c.accent}">DEVELOPER PROFILE // 2026</text>
<rect x="${topCard.x + topCard.w - 178}" y="${topCard.y + 20}" width="154" height="26" rx="13" fill="${c.chipBg}" stroke="${c.borderHi}" stroke-opacity="0.45" stroke-width="1"/>
<circle cx="${topCard.x + topCard.w - 162}" cy="${topCard.y + 33}" r="4" fill="${c.live}">
  <animate attributeName="opacity" values="1;0.3;1" dur="1.8s" repeatCount="indefinite"/>
</circle>
<text x="${topCard.x + topCard.w - 148}" y="${topCard.y + 37}" class="status-text" fill="${c.live}">ACTIVE · 2026</text>
<text x="${topCard.x + 26}" y="${topCard.y + 92}" class="name" fill="${c.text}">${escapeXml(config.profile.name)}</text>
<text x="${topCard.x + 26}" y="${topCard.y + 124}" class="headline" fill="${c.accent}">${escapeXml(config.profile.headline)}</text>
<line x1="${topCard.x + 26}" y1="${topCard.y + 144}" x2="${topCard.x + topCard.w - 26}" y2="${topCard.y + 144}" stroke="${c.border}" stroke-width="1"/>
<g transform="translate(${topCard.x + 26}, ${topCard.y + 158})">
  <path d="M8 2L1 5.5L8 9L15 5.5L8 2Z M4 7.5V11C4 12.1 5.8 13 8 13C10.2 13 12 12.1 12 11V7.5" fill="none" stroke="${c.accent}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
</g>
<text x="${topCard.x + 48}" y="${topCard.y + 170}" class="meta" fill="${c.text}">${escapeXml(config.profile.affiliation)}</text>
<g transform="translate(${topCard.x + 256}, ${topCard.y + 158})">
  <path d="M8 1.5C5.2 1.5 3 3.7 3 6.5C3 10.2 8 14.5 8 14.5C8 14.5 13 10.2 13 6.5C13 3.7 10.8 1.5 8 1.5Z" fill="none" stroke="${c.accent2}" stroke-width="1.4" stroke-linejoin="round"/>
  <circle cx="8" cy="6.5" r="1.7" fill="${c.accent2}"/>
</g>
<text x="${topCard.x + 277}" y="${topCard.y + 170}" class="meta" fill="${c.text}">${escapeXml(shortLocation(config.profile.location))}</text>

<!-- STATIC PORTRAIT CARD (NO ANIMATION OVER PORTRAIT) -->
<rect x="${portraitCard.x}" y="${portraitCard.y}" width="${portraitCard.w}" height="${portraitCard.h}" rx="${portraitCard.r}" fill="${c.card}" stroke="${c.border}" stroke-width="1.2"/>
<text x="${portraitCard.x + 26}" y="${portraitCard.y + 27}" class="eyebrow" fill="${c.textMuted}">PORTRAIT // ${escapeXml(config.profile.name.split(" ")[0])}</text>
<circle cx="${portraitCard.x + portraitCard.w - 26}" cy="${portraitCard.y + 22}" r="4" fill="${c.accent}"/>
${portraitContent}

<!-- METRIC TILES -->
${metricCards}

<!-- FEATURED BUILDS -->
<rect x="${buildsCard.x}" y="${buildsCard.y}" width="${buildsCard.w}" height="${buildsCard.h}" rx="${buildsCard.r}" fill="${c.card}" stroke="${c.border}" stroke-width="1.2"/>
<text x="${buildsCard.x + 22}" y="${buildsCard.y + 32}" class="eyebrow" fill="${c.textMuted}">FEATURED BUILDS // 2026</text>
${buildPills}
</svg>`;
}

async function cleanOldAssets(outputDirectory, currentFiles) {
  const entries = await readdir(outputDirectory).catch(() => []);
  const pattern = /^(?:agent-console|bento-hero)-[a-f0-9]{8}-(?:mobile-)?(?:dark|light)\.svg$/;
  await Promise.all(
    entries
      .filter((entry) => pattern.test(entry) && !currentFiles.includes(entry))
      .map((entry) => unlink(resolve(outputDirectory, entry)))
  );
}

export async function generateBentoHeroAssets({ config, outputDirectory, repoCount = 60, asciiPortrait, photoPath }) {
  const photoDataUri = await loadPhotoDataUri(photoPath, outputDirectory);
  const portrait = photoDataUri ? { desktop: [], mobile: [] } : asciiPortrait || (await loadExistingAsciiPortrait(outputDirectory));
  const palette = palettes[config.appearance.palette] || palettes.ocean;
  const version = createHash("sha256")
    .update(GENERATOR_VERSION)
    .update(JSON.stringify(config))
    .update(String(repoCount))
    .update(photoDataUri || portrait.desktop.join("\n"))
    .digest("hex")
    .slice(0, 8);

  const assets = {
    desktopDark: `bento-hero-${version}-dark.svg`,
    desktopLight: `bento-hero-${version}-light.svg`,
    mobileDark: `bento-hero-${version}-mobile-dark.svg`,
    mobileLight: `bento-hero-${version}-mobile-light.svg`
  };

  await mkdir(outputDirectory, { recursive: true });
  await Promise.all([
    writeFile(resolve(outputDirectory, assets.desktopDark), createDesktopSvg(config, palette.dark, portrait.desktop, repoCount, photoDataUri)),
    writeFile(resolve(outputDirectory, assets.desktopLight), createDesktopSvg(config, palette.light, portrait.desktop, repoCount, photoDataUri)),
    writeFile(resolve(outputDirectory, assets.mobileDark), createMobileSvg(config, palette.dark, portrait.mobile, repoCount, photoDataUri)),
    writeFile(resolve(outputDirectory, assets.mobileLight), createMobileSvg(config, palette.light, portrait.mobile, repoCount, photoDataUri))
  ]);
  await cleanOldAssets(outputDirectory, Object.values(assets));

  const manifest = { generator: GENERATOR_VERSION, version, assets };
  await writeFile(resolve(outputDirectory, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}
