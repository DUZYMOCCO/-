// Dependency-free SVG drafts for the handwritten bounty and the public WANTED
// notice. No DOM, canvas, image loads or external assets: the output is a plain
// string of shapes built only from the silhouette data it is given.
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const num = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);
const round = value => Math.round(value * 10) / 10;

export function escapeXml(value) {
  return String(value ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

const DEFAULTS = Object.freeze({
  ink: '#111516', body: '#3a4441', trim: '#9c7c46', accent: '#d8ba78'
});

// Draw one upright silhouette on a 240 x 360 stage. The figure is deliberately
// ink-first: covering, mask and held prop are the three readable differences.
function silhouetteShapes(art) {
  const s = (art && art.silhouette) ? art.silhouette : (art || {});
  const pal = s.palette || {};
  const ink = pal.ink || DEFAULTS.ink;
  const body = pal.body || DEFAULTS.body;
  const trim = pal.trim || DEFAULTS.trim;
  const accent = pal.accent || DEFAULTS.accent;
  const build = clamp(num(s.build, 1), .7, 1.4);
  const tall = clamp((num(s.height, 1.7) - 1.5) / .6, 0, 1);
  const shoulder = 60 + 14 * build + tall * 4;
  const hem = 54 + 20 * build;
  const headCy = 72 - tall * 6;
  const headRx = s.head === 'long' ? 19 : s.head === 'square' ? 22 : s.head === 'round' ? 24 : 21;
  const headRy = s.head === 'long' ? 30 : s.head === 'square' ? 24 : s.head === 'round' ? 23 : 26;
  const coatTop = 96 - tall * 4;
  const handY = 236;
  const leftHand = 120 - shoulder + 2;
  const rightHand = 120 + shoulder - 2;
  const gap = s.stance === 'wide' ? 30 : s.stance === 'forward' ? 22 : 14;
  const out = [];

  out.push(`<ellipse cx="120" cy="331" rx="${round(hem * .9)}" ry="9" fill="${ink}" opacity=".18"/>`);

  // Arms first so the coat reads as one unbroken silhouette over them.
  for (const [handX, shoulderX] of [[leftHand, 120 - shoulder + 8], [rightHand, 120 + shoulder - 8]]) {
    out.push(`<path d="M${round(shoulderX)},${round(coatTop + 14)} Q${round(handX + (handX < 120 ? -8 : 8))},${round(coatTop + 98)} ${round(handX)},${handY}" fill="none" stroke="${body}" stroke-width="17" stroke-linecap="round"/>`);
  }
  // Boots peek from under the hem; the stance is the lowest read.
  out.push(`<rect x="${round(120 - gap - 17)}" y="312" width="30" height="20" rx="7" fill="${ink}"/>`);
  out.push(`<rect x="${round(120 + gap - 13)}" y="312" width="30" height="20" rx="7" fill="${ink}"/>`);
  out.push(`<path d="M${round(120 - shoulder)},${round(coatTop + 18)} Q120,${round(coatTop - 10)} ${round(120 + shoulder)},${round(coatTop + 18)} L${round(120 + hem)},316 Q120,330 ${round(120 - hem)},316 Z" fill="${body}" stroke="${ink}" stroke-width="3"/>`);
  out.push(`<path d="M120,${round(coatTop + 30)} L120,308" stroke="${ink}" stroke-width="2" opacity=".55"/>`);
  for (let i = 0; i < 3; i++) {
    out.push(`<circle cx="120" cy="${round(coatTop + 62 + i * 38)}" r="3.4" fill="${accent}"/>`);
  }

  // Covering sits behind the head so the face or mask stays on top.
  if (s.covering === 'hood') {
    out.push(`<path d="M${round(120 - headRx - 12)},${round(headCy + 10)} Q${round(120 - headRx - 15)},${round(headCy - headRy - 16)} 120,${round(headCy - headRy - 23)} Q${round(120 + headRx + 15)},${round(headCy - headRy - 16)} ${round(120 + headRx + 12)},${round(headCy + 10)} L${round(120 + headRx + 17)},${round(coatTop + 26)} Q120,${round(coatTop + 9)} ${round(120 - headRx - 17)},${round(coatTop + 26)} Z" fill="${body}" stroke="${ink}" stroke-width="3"/>`);
  }
  out.push(`<rect x="112" y="${round(headCy + headRy - 6)}" width="16" height="22" fill="${body}" stroke="${ink}" stroke-width="2"/>`);
  if (s.covering === 'kerchief') {
    out.push(`<rect x="${round(120 - headRx - 2)}" y="${round(headCy - headRy + 5)}" width="${round(2 * headRx + 4)}" height="10" rx="4" fill="${trim}"/>`);
    out.push(`<path d="M${round(120 - headRx - 2)},${round(headCy - headRy + 10)} L${round(120 - headRx - 18)},${round(headCy - headRy + 24)} L${round(120 - headRx - 4)},${round(headCy - headRy + 28)} Z" fill="${trim}"/>`);
  } else if (s.covering === 'cap') {
    out.push(`<path d="M${round(120 - headRx)},${round(headCy - headRy + 4)} Q120,${round(headCy - headRy - 12)} ${round(120 + headRx)},${round(headCy - headRy + 4)} L${round(120 + headRx + 10)},${round(headCy - headRy + 10)} L${round(120 - headRx - 4)},${round(headCy - headRy + 10)} Z" fill="${trim}"/>`);
  }
  if (s.head === 'square') {
    out.push(`<rect x="${round(120 - headRx)}" y="${round(headCy - headRy)}" width="${round(2 * headRx)}" height="${round(2 * headRy)}" rx="7" fill="${body}" stroke="${ink}" stroke-width="3"/>`);
  } else {
    out.push(`<ellipse cx="120" cy="${round(headCy)}" rx="${round(headRx)}" ry="${round(headRy)}" fill="${body}" stroke="${ink}" stroke-width="3"/>`);
  }

  if (s.mask === 'band') {
    out.push(`<rect data-mask="band" x="${round(120 - headRx - 1)}" y="${round(headCy - 5)}" width="${round(2 * headRx + 2)}" height="10" rx="4" fill="${accent}" stroke="${ink}" stroke-width="1.5"/>`);
    out.push(`<rect x="${round(120 - headRx + 5)}" y="${round(headCy - 2)}" width="8" height="4" rx="2" fill="${ink}"/>`);
    out.push(`<rect x="${round(120 + headRx - 13)}" y="${round(headCy - 2)}" width="8" height="4" rx="2" fill="${ink}"/>`);
  } else if (s.mask === 'veil' || s.mask === 'full') {
    const veilRy = s.mask === 'full' ? headRy + 6 : headRy + 2;
    out.push(`<path data-mask="${s.mask}" d="M${round(120 - headRx - 2)},${round(headCy - headRy + 2)} Q120,${round(headCy - headRy - 8)} ${round(120 + headRx + 2)},${round(headCy - headRy + 2)} L${round(120 + headRx + 5)},${round(headCy + veilRy - 2)} Q120,${round(headCy + veilRy + 8)} ${round(120 - headRx - 5)},${round(headCy + veilRy - 2)} Z" fill="${trim}" stroke="${ink}" stroke-width="2"/>`);
    out.push(`<rect x="${round(120 - headRx + 6)}" y="${round(headCy - 5)}" width="9" height="4" rx="2" fill="${ink}"/>`);
    out.push(`<rect x="${round(120 + headRx - 15)}" y="${round(headCy - 5)}" width="9" height="4" rx="2" fill="${ink}"/>`);
    out.push(`<path d="M120,${round(headCy + 4)} L120,${round(headCy + veilRy - 4)}" stroke="${ink}" stroke-width="1.6" opacity=".7"/>`);
  }

  if (s.prop === 'seal') {
    out.push(`<rect x="${round(rightHand - 4)}" y="${round(handY + 4)}" width="8" height="20" rx="3" fill="${trim}"/>`);
    out.push(`<rect x="${round(rightHand - 13)}" y="${round(handY + 20)}" width="26" height="26" rx="5" fill="${trim}" stroke="${ink}" stroke-width="2"/>`);
    out.push(`<rect x="${round(rightHand - 6)}" y="${round(handY + 27)}" width="12" height="12" rx="2" fill="${accent}"/>`);
  } else if (s.prop === 'hook') {
    out.push(`<path d="M${round(rightHand)},${handY} Q${round(rightHand + 16)},${handY + 26} ${round(rightHand + 8)},${handY + 46} Q${round(rightHand - 4)},${handY + 62} ${round(rightHand - 16)},${handY + 52}" fill="none" stroke="${trim}" stroke-width="7" stroke-linecap="round"/>`);
  } else if (s.prop === 'lantern') {
    out.push(`<path d="M${round(rightHand)},${handY} L${round(rightHand)},${handY + 16}" stroke="${trim}" stroke-width="4"/>`);
    out.push(`<rect x="${round(rightHand - 11)}" y="${round(handY + 16)}" width="22" height="26" rx="4" fill="${trim}" stroke="${ink}" stroke-width="2"/>`);
    out.push(`<rect x="${round(rightHand - 5)}" y="${round(handY + 22)}" width="10" height="14" rx="2" fill="${accent}"/>`);
  } else if (s.prop === 'staff') {
    out.push(`<path d="M${round(rightHand)},${handY - 14} L${round(rightHand + 8)},330" stroke="${trim}" stroke-width="6" stroke-linecap="round"/>`);
  }
  // Hands sit over the prop handle.
  out.push(`<circle cx="${round(leftHand)}" cy="${handY}" r="7" fill="${ink}"/>`);
  out.push(`<circle cx="${round(rightHand)}" cy="${handY}" r="7" fill="${ink}"/>`);
  return out.join('');
}

export function silhouetteSvg(art, { width = 240, height = 360, label = '肖像' } = {}) {
  return `<svg class="ih-silhouette" viewBox="0 0 240 360" width="${round(width)}" height="${round(height)}" role="img" aria-label="${escapeXml(label)}" xmlns="http://www.w3.org/2000/svg">${silhouetteShapes(art)}</svg>`;
}

// A public notice: masked portrait, alias and danger rank. Nothing else is drawn
// because nothing else is public.
export function wantedPosterSvg(poster, { width = 420, height = 594, wallBill = false } = {}) {
  const p = poster || {};
  const paper = '#d8d0b8';
  const ink = '#20231f';
  const faded = '#6d6a5b';
  const stamp = wallBill ? '#732d24' : '#8e3a2b';
  const inset = '#bfb69e';
  const alias = escapeXml(p.alias || '');
  const rank = escapeXml(p.dangerRank || '');
  const office = escapeXml(p.office || '');
  const posterNo = escapeXml(p.posterNo || '');
  const notice = Array.isArray(p.notice) ? p.notice.slice(0, 3) : [];
  const lines = notice.map((line, i) => (
    `<text x="210" y="${520 + i * 24}" text-anchor="middle" font-size="14" fill="${faded}">${escapeXml(line)}</text>`
  )).join('');
  return `<svg class="ih-wanted" viewBox="0 0 420 594" width="${round(width)}" height="${round(height)}" role="img" aria-label="${alias} 危険度 ${rank}" xmlns="http://www.w3.org/2000/svg">`
    + `<rect width="420" height="594" fill="${paper}"/>`
    + `<rect x="13" y="13" width="394" height="568" fill="none" stroke="${ink}" stroke-width="3"/>`
    + `<rect x="21" y="21" width="378" height="552" fill="none" stroke="${ink}" stroke-width="1" stroke-dasharray="6 5"/>`
    + `<text x="207" y="76" text-anchor="middle" font-size="32" font-weight="800" letter-spacing="7" fill="${ink}">WANTED</text>`
    + `<text x="207" y="101" text-anchor="middle" font-size="13" letter-spacing="8" fill="${faded}">賞 金 首</text>`
    + `<circle cx="352" cy="86" r="34" fill="none" stroke="${stamp}" stroke-width="4"/>`
    + `<text x="352" y="98" text-anchor="middle" font-size="36" font-weight="800" fill="${stamp}">${rank}</text>`
    + `<text x="352" y="116" text-anchor="middle" font-size="9" letter-spacing="2" fill="${stamp}">危険度</text>`
    + `<rect x="88" y="140" width="244" height="${wallBill ? 292 : 312}" fill="${inset}" stroke="${ink}" stroke-width="3"/>`
    + `<svg x="94" y="146" width="232" height="${wallBill ? 278 : 300}" viewBox="0 0 240 360" preserveAspectRatio="xMidYMid meet">${silhouetteShapes(p)}</svg>`
    + `<path d="M40,${wallBill ? 442 : 466} H380" stroke="${ink}" stroke-width="1.5"/>`
    + `<text x="210" y="${wallBill ? 507 : 501}" text-anchor="middle" font-size="${wallBill ? 58 : 38}" font-weight="800" letter-spacing="6" fill="${ink}">${alias}</text>`
    + lines
    + `<text x="32" y="571" font-size="11" letter-spacing="1" fill="${faded}">${office}</text>`
    + `<text x="388" y="571" text-anchor="end" font-size="11" letter-spacing="1" fill="${faded}">${posterNo}</text>`
    + `</svg>`;
}
