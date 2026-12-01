// multiplication-system.js — visual multiplication drawing + layout engine
// Depends on: p5.js, number-system.js (SWATCHES, PAL, reshuffleColors, drawNumber)
//             addition-system.js (drawBelt)

// ─── color globals ────────────────────────────────────────────────────────────
// hCol / vCol : p5 color objects used with fill() / stroke()
// chains      : CSS "rgb(r,g,b)" strings used by drawBelt()
const MUL_COL = {
  hCol:   null,
  vCol:   null,
  chains: ['rgb(180,180,180)', 'rgb(180,180,180)', 'rgb(180,180,180)', 'rgb(180,180,180)'],
};

function _p5ToCss(col) {
  return `rgb(${floor(red(col))},${floor(green(col))},${floor(blue(col))})`;
}

// Shuffles band + belt colors from SWATCHES.
// Also re-seeds any op-chain circles so Space gives a fully fresh look.
function mulShuffleColors(parsed) {
  if (!SWATCHES || !SWATCHES.length) return;
  const pool = shuffle(SWATCHES.slice());
  MUL_COL.hCol   = pool[0].col;
  MUL_COL.vCol   = pool[1 % pool.length].col;
  MUL_COL.chains = [2, 3, 4, 5].map(i => _p5ToCss(pool[i % pool.length].col));

  if (parsed) {
    for (const side of [parsed.sideA, parsed.sideB]) {
      if (side && side.tokens) {
        side.tokens.forEach(t => { t.colorSeed = floor(random(999983)); });
      }
    }
  }
}

// ─── expression parser ────────────────────────────────────────────────────────
// Accepts:  14x15 · (2+4-8)x15 · 14.2x3.6 · -14x(9-2) · (2+3)x(4+5) · etc.
// Returns { sideA, sideB, result } or null on failure.
function parseMultExpr(raw) {
  const str = raw.replace(/\s/g, '').toLowerCase()
                 .replace(/−/g, '-').replace(/×/g, 'x').replace(/\*/g, 'x');

  // Find the × that is NOT inside parentheses
  let depth = 0, splitIdx = -1;
  for (let i = 0; i < str.length; i++) {
    if      (str[i] === '(') depth++;
    else if (str[i] === ')') depth--;
    else if (str[i] === 'x' && depth === 0) { splitIdx = i; break; }
  }
  if (splitIdx === -1) return null;

  const rawA = str.slice(0, splitIdx);
  const rawB = str.slice(splitIdx + 1);

  // Build a 'simple' side object from a plain number (possibly decimal, negative)
  function makeSimple(v) {
    const absV  = Math.abs(v);
    const s     = String(absV);
    const dot   = s.indexOf('.');
    const intD  = (dot === -1 ? s : s.slice(0, dot)).split('').map(Number);
    const decD  = dot === -1 ? [] : s.slice(dot + 1).split('').map(Number);
    return { type: 'simple', value: v, intDigits: intD, decDigits: decD, negative: v < 0 };
  }

  // Build a 'chain' side object from an inner string like "2+8-15" or "-3+5"
  function parseChainSide(inner) {
    const matches = [...inner.matchAll(/([+\-]?\d+(?:\.\d+)?)/g)];
    if (matches.length < 2) return null;
    const tokens = matches.map(m => {
      const r    = m[1];
      const sign = r.startsWith('-') ? -1 : 1;
      const val  = Math.abs(parseFloat(r));
      return { val, sign, colorSeed: Math.floor(Math.random() * 999983) };
    });
    const value     = tokens.reduce((acc, t, i) => i === 0 ? t.val * t.sign : acc + t.val * t.sign, 0);
    const absResult = Math.abs(Math.round(value));
    const d         = String(absResult).split('').map(Number);
    const digits    = d.length === 1 ? [0, d[0]] : d;
    return { type: 'chain', value, tokens, digits, negative: value < 0 };
  }

  function parseSide(s) {
    if (s.startsWith('(') && s.endsWith(')')) {
      const inner = s.slice(1, -1);
      // Single number in parentheses → simple (e.g. (-15) or (5))
      if (/^-?\d+(?:\.\d+)?$/.test(inner)) return makeSimple(parseFloat(inner));
      const ch = parseChainSide(inner);
      // A chain that resolved to 1 token → simple
      if (ch && ch.tokens.length === 1) return makeSimple(ch.value);
      return ch;
    }
    const v = parseFloat(s);
    if (!isNaN(v)) return makeSimple(v);
    return null;
  }

  const sideA = parseSide(rawA);
  const sideB = parseSide(rawB);
  if (!sideA || !sideB) return null;

  return {
    sideA,
    sideB,
    result: Math.round(sideA.value * sideB.value * 1e10) / 1e10,
  };
}

// Extends parseMultExpr to handle chains: a×b×c×d
// Returns array of {sideA, sideB, result} steps (1 element for a simple a×b).
// Returns null on parse failure.
function parseMultChain(raw) {
  const str = raw.replace(/\s/g, '').toLowerCase()
                 .replace(/−/g, '-').replace(/×/g, 'x').replace(/\*/g, 'x');

  // Split at top-level 'x' characters into operand parts
  const parts = [];
  let depth = 0, last = 0;
  for (let i = 0; i < str.length; i++) {
    if      (str[i] === '(') depth++;
    else if (str[i] === ')') depth--;
    else if (str[i] === 'x' && depth === 0) { parts.push(str.slice(last, i)); last = i + 1; }
  }
  parts.push(str.slice(last));
  if (parts.length < 2) return null;

  // First step: parts[0] × parts[1]
  const first = parseMultExpr(parts[0] + 'x' + parts[1]);
  if (!first) return null;
  const steps = [first];

  // Each subsequent step: result_prev × parts[k]
  for (let k = 2; k < parts.length; k++) {
    const prev = steps[steps.length - 1].result;
    const next = parseMultExpr(String(prev) + 'x' + parts[k]);
    if (!next) return null;
    steps.push(next);
  }
  return steps;
}

// ─── private drawing helpers ──────────────────────────────────────────────────

// bw always sets the band's own footprint (needed so rows/cols still stack
// correctly regardless of sign). The outline's stroke weight is kept a fixed
// fraction of that footprint — scales with bw like the request asks, but
// stays well short of it so the outline never collapses into a solid block,
// even at bw's smallest slider value.
const OUTLINE_STROKE_RATIO = 0.25;

// Horizontal rectangle band spanning x1→x2 centered on y.
// Positive (filled): bw is the solid band's thickness.
// Negative (outline): bw scales the outline stroke's own thickness instead.
function _drawHBand(x1, y, x2, bw, col, filled) {
  push(); blendMode(BLEND); rectMode(CORNERS);
  if (filled) { fill(col); noStroke(); }
  else        { noFill(); stroke(col); strokeWeight(Math.max(0.3, bw * OUTLINE_STROKE_RATIO)); }
  rect(x1, y - bw / 2, x2, y + bw / 2, bw / 2);
  pop();
}

// Vertical rectangle band spanning y1→y2 centered on x. Same filled/outline
// thickness convention as _drawHBand.
function _drawVBand(x, y1, y2, bw, col, filled) {
  push(); blendMode(BLEND); rectMode(CORNERS);
  if (filled) { fill(col); noStroke(); }
  else        { noFill(); stroke(col); strokeWeight(Math.max(0.3, bw * OUTLINE_STROKE_RATIO)); }
  rect(x - bw / 2, y1, x + bw / 2, y2, bw / 2);
  pop();
}

// One horizontal op-chain band at y, circles evenly from cL to cR.
// beltColor ties the pill(s) to this row-group's own digit/tier color
// (same convention as the other operand's bands); outlineW matches the
// pill's outline stroke to the digit bands' own outline thickness.
function _drawOpHBand(y, tokens, cL, cR, CR, marginRatio, beltColor, outlineW) {
  const n   = tokens.length;
  const pos = tokens.map((_, i) => [
    n === 1 ? (cL + cR) / 2 : cL + (i / (n - 1)) * (cR - cL),
    y,
  ]);
  const beltR = CR * (1 + marginRatio);
  const col = _p5ToCss(beltColor || MUL_COL.hCol);

  // Pass 1 — belts (behind circles)
  for (let i = 0; i < n - 1; i++) {
    const local = tokens[i].val * tokens[i].sign + tokens[i + 1].val * tokens[i + 1].sign;
    drawBelt(pos[i][0], pos[i][1], beltR,
             pos[i+1][0], pos[i+1][1], beltR,
             local >= 0, col, null, outlineW);
  }

  // Pass 2 — circles (in front of belts)
  for (let i = 0; i < n; i++) {
    const [cx, cy] = pos[i];
    const numStr   = (tokens[i].sign < 0 ? '-' : '') + String(tokens[i].val);
    // Erase belt colour behind the circle
    push(); noStroke(); fill(0, 0, 100); ellipse(cx, cy, CR * 2, CR * 2); pop();
    // Draw number circle
    randomSeed(tokens[i].colorSeed);
    reshuffleColors();
    push(); translate(cx, cy); drawNumber(numStr, 0, 0, CR); pop();
  }
}

// One vertical op-chain band at x, circles evenly from cT to cB.
// beltColor/outlineW — see _drawOpHBand.
function _drawOpVBand(x, tokens, cT, cB, CR, marginRatio, beltColor, outlineW) {
  const n   = tokens.length;
  const pos = tokens.map((_, i) => [
    x,
    n === 1 ? (cT + cB) / 2 : cT + (i / (n - 1)) * (cB - cT),
  ]);
  const beltR = CR * (1 + marginRatio);
  const col = _p5ToCss(beltColor || MUL_COL.vCol);

  // Pass 1 — belts
  for (let i = 0; i < n - 1; i++) {
    const local = tokens[i].val * tokens[i].sign + tokens[i + 1].val * tokens[i + 1].sign;
    drawBelt(pos[i][0], pos[i][1], beltR,
             pos[i+1][0], pos[i+1][1], beltR,
             local >= 0, col, null, outlineW);
  }

  // Pass 2 — circles
  for (let i = 0; i < n; i++) {
    const [cx, cy] = pos[i];
    const numStr   = (tokens[i].sign < 0 ? '-' : '') + String(tokens[i].val);
    push(); noStroke(); fill(0, 0, 100); ellipse(cx, cy, CR * 2, CR * 2); pop();
    randomSeed(tokens[i].colorSeed);
    reshuffleColors();
    push(); translate(cx, cy); drawNumber(numStr, 0, 0, CR); pop();
  }
}

// ─── shared geometry core ───────────────────────────────────────────────────
// Everything about a multiplication's layout that does NOT depend on where
// it's centered on the canvas — digit decomposition, section sizes, and the
// resulting square size. Used both to render (drawMultiplication) and to
// measure a step before placing it in a chain (_multSquareSize).
function _multGeometryCore(parsed) {
  const { sideA, sideB, result } = parsed;
  const positive = result >= 0;
  const { bw, obw, beltMarginRatio: pad, lgap, dgap, oh, decExt } = CONFIG;
  // CR is decoupled from band thickness: circleScale lets circles be smaller than the band
  const CR = (obw / 2) * CONFIG.circleScale;
  // bandMargin insets the circle span from the band edges
  const bm = CONFIG.bandMargin;

  // Band thickness depends on whether the side is a chain or a simple number
  const bandHH = sideA.type === 'chain' ? obw : bw;
  const bandVW = sideB.type === 'chain' ? obw : bw;

  // ── Build sections for each operand ────────────────────────────────────────
  function buildSections(side) {
    if (side.type === 'chain') {
      // Chain: use the digit decomposition of abs(round(result)), padded to ≥2
      const d = side.digits;
      const counts = d.length === 1 ? [0, d[0]] : d;
      // A chain's sum can land on exactly 0 (e.g. 6+2-8) — still show the
      // addition/subtraction circles+belts at least once, otherwise the
      // whole chain visually disappears instead of just its digit bands.
      if (counts.every(c => c === 0)) return [{ count: 1, isDecimal: false }];
      return counts.map(c => ({ count: c, isDecimal: false }));
    }
    // Simple: integer digits inside square, decimal digits extend outside
    const intPad = side.intDigits.length === 1 ? [0, side.intDigits[0]] : side.intDigits;
    // A plain value can land on exactly 0 too (e.g. a chained step whose
    // running result is 0) — still show one band instead of leaving the
    // whole operand blank.
    const intCounts = intPad.every(c => c === 0) ? [1] : intPad;
    const secs = intCounts.map(c => ({ count: c, isDecimal: false }));
    (side.decDigits || []).forEach(c => secs.push({ count: c, isDecimal: true }));
    return secs;
  }

  // sectsA/sectsB keep integer sections first, then decimal sections, in
  // order — decimals are now just more sections, sized and stacked the same
  // way as integer digits, so they live INSIDE the square instead of
  // extending past its edges. decSecsA/decSecsB are kept only to know
  // whether a side HAS decimals (for the separator dash) and where they start.
  const sectsA  = buildSections(sideA);
  const sectsB  = buildSections(sideB);
  const decSecsA = sectsA.filter(s =>  s.isDecimal);
  const decSecsB = sectsB.filter(s =>  s.isDecimal);
  const firstDecIdxA = sectsA.findIndex(s => s.isDecimal);
  const firstDecIdxB = sectsB.findIndex(s => s.isDecimal);
  const nSecA = sectsA.length;
  const nSecB = sectsB.length;

  // ── Section sizing ──────────────────────────────────────────────────────────
  // sectionSize = count × bandThickness + (count−1) × lineGap + thickness × 0.5
  // Decimal sections get the same formula plus decExt% extra breathing room.
  const secSzH = sec => {
    const n = Math.max(1, sec.count);
    const base = n * bandHH + Math.max(0, n-1) * lgap + bandHH * 0.5;
    return sec.isDecimal ? base * (1 + decExt / 100) : base;
  };
  const secSzV = sec => {
    const n = Math.max(1, sec.count);
    const base = n * bandVW + Math.max(0, n-1) * lgap + bandVW * 0.5;
    return sec.isDecimal ? base * (1 + decExt / 100) : base;
  };

  const secHszArr = sectsA.map(secSzH);
  const secVszArr = sectsB.map(secSzV);

  const totalSecH = secHszArr.reduce((s, v) => s + v, 0) + Math.max(0, nSecA - 1) * dgap;
  const totalSecV = secVszArr.reduce((s, v) => s + v, 0) + Math.max(0, nSecB - 1) * dgap;

  // Square must fit all content — integer AND decimal sections alike; enforce
  // a sane minimum so it never collapses. Using the same value for both axes
  // is what keeps this an actual SQUARE (never a rectangle).
  const sqSize = Math.max(totalSecH, totalSecV, bandHH * 3, bandVW * 3);

  return {
    sideA, sideB, result, positive, bw, obw, pad, lgap, dgap, oh, decExt, CR, bm,
    bandHH, bandVW, sectsA, sectsB, decSecsA, decSecsB, firstDecIdxA, firstDecIdxB,
    nSecA, nSecB, secHszArr, secVszArr, totalSecH, totalSecV, sqSize,
  };
}

// Square size only — used to measure a chain step before it's positioned.
function _multSquareSize(parsed) {
  return _multGeometryCore(parsed).sqSize;
}

// Looks up a digit's (1–9) color from palette2.csv, same source the number
// circles use — same tier convention as the Numbers page: units=1-10,
// tens=10-100, hundreds+=100-1000. Falls back to MUL_COL when the digit has
// no entry (e.g. 0).
function _digitBandColor(digit, tier) {
  const t = NUMBER_COLORS[digit] && NUMBER_COLORS[digit][tier];
  return t ? color(t.H, t.S, t.B) : null;
}

// Integer section index g (0 = most significant) → place-value tier, mirroring
// number-system.js's repeating "units=1-10, tens=10-100, hundreds=100-1000"
// sequence (TIER_NAMES[placeFromEnd % 3], so a thousands place reuses 1-10
// same as units). Decimal sections (g >= nIntSecs) always get '10-100' —
// place value below the decimal point isn't part of this convention.
function _placeTier(g, nIntSecs) {
  if (g >= nIntSecs) return '10-100';
  const placeFromEnd = nIntSecs - 1 - g;
  return TIER_NAMES[placeFromEnd % 3];
}

// ─── main draw ────────────────────────────────────────────────────────────────
function drawMultiplication(parsed, cx, cy) {
  if (!parsed || !MUL_COL.hCol) return;

  const geo = _multGeometryCore(parsed);
  const {
    sideA, sideB, positive, bw, pad, lgap, dgap, oh, CR, bm,
    bandHH, bandVW, sectsA, sectsB, decSecsA, decSecsB, firstDecIdxA, firstDecIdxB,
    nSecA, nSecB, secHszArr, secVszArr, totalSecH, totalSecV, sqSize,
  } = geo;

  cx = cx ?? width  / 2;
  cy = cy ?? height / 2;
  const sqL = cx - sqSize / 2,  sqR = cx + sqSize / 2;
  const sqT = cy - sqSize / 2,  sqB = cy + sqSize / 2;

  // Stretch each axis's sections across the full square — integer AND
  // decimal sections together — instead of packing them tightly and
  // centering the block. Any slack (when the OTHER axis is what's actually
  // sizing the square, e.g. a short simple number against a tall op-chain)
  // is spread evenly between sections instead of sitting as outer margin,
  // so the first/last section always reach the square's own edges, close to
  // the op-chain circles there instead of clustering far from them.
  const extraH = Math.max(0, sqSize - totalSecH);
  const gapExtraH = nSecA > 1 ? extraH / (nSecA - 1) : 0;
  const secHstarts = []; let yy = sqT + (nSecA > 1 ? 0 : extraH / 2);
  for (let g = 0; g < nSecA; g++) { secHstarts.push(yy); yy += secHszArr[g] + dgap + gapExtraH; }

  const extraV = Math.max(0, sqSize - totalSecV);
  const gapExtraV = nSecB > 1 ? extraV / (nSecB - 1) : 0;
  const secVstarts = []; let xx = sqL + (nSecB > 1 ? 0 : extraV / 2);
  for (let g = 0; g < nSecB; g++) { secVstarts.push(xx); xx += secVszArr[g] + dgap + gapExtraV; }

  // Full band spans — both axes are already equal-length (sqSize is a true
  // square), so overhang just extends both ends evenly, no equalizing needed.
  const hBandL = sqL - oh, hBandR = sqR + oh;
  const vBandT = sqT - oh, vBandB = sqB + oh;

  // Op-chain circle span: capped to the square + overhang, inset by bandMargin
  const cL = sqL - oh + CR + bm,   cR_op = sqR + oh - CR - bm;
  const cT = sqT - oh + CR + bm,   cB_op = sqB + oh - CR - bm;

  // ── Compute Y positions for horizontal bands (operand A) ───────────────────
  // One pass over ALL sections (integer + decimal) — decimals are sized and
  // stacked exactly like integer digit-groups, just flagged isDecimal.
  const nIntSecsA = nSecA - decSecsA.length;
  const nIntSecsB = nSecB - decSecsB.length;

  const rowGroups = [];
  for (let g = 0; g < nSecA; g++) {
    const sec = sectsA[g], count = sec.count, ys = [];
    if (count > 0) {
      const secTop = secHstarts[g], secSz = secHszArr[g];
      const maxLg  = count > 1 ? Math.max(0, (secSz - count * bandHH) / (count - 1)) : 0;
      const lg     = Math.min(lgap, maxLg);
      const grpH   = count * bandHH + (count - 1) * lg;
      const sy     = secTop + (secSz - grpH) / 2;
      for (let k = 0; k < count; k++) ys.push(sy + bandHH / 2 + k * (bandHH + lg));
    }
    rowGroups.push({ ys, isDecimal: sec.isDecimal, digit: sec.count, tier: _placeTier(g, nIntSecsA) });
  }

  // ── Compute X positions for vertical bands (operand B) ─────────────────────
  const colGroups = [];
  for (let g = 0; g < nSecB; g++) {
    const sec = sectsB[g], count = sec.count, xs = [];
    if (count > 0) {
      const secLeft = secVstarts[g], secSz = secVszArr[g];
      const maxLg   = count > 1 ? Math.max(0, (secSz - count * bandVW) / (count - 1)) : 0;
      const lg      = Math.min(lgap, maxLg);
      const grpW    = count * bandVW + (count - 1) * lg;
      const sx      = secLeft + (secSz - grpW) / 2;
      for (let k = 0; k < count; k++) xs.push(sx + bandVW / 2 + k * (bandVW + lg));
    }
    colGroups.push({ xs, isDecimal: sec.isDecimal, digit: sec.count, tier: _placeTier(g, nIntSecsB) });
  }

  // ── Dashed separator line parameters ───────────────────────────────────────
  const dashSeg = bw * 2.5;
  const dashOn  = dashSeg * CONFIG.decimalDashRatio;
  const dashOff = dashSeg * (1 - CONFIG.decimalDashRatio);

  // ── Drawing order: vertical bands → horizontal bands → dashes on top ────────
  // Dashes are drawn LAST so they are always visible. Drawing them after the
  // crossing bands (V dash after H bands, H dash after V bands) also gives the
  // bands a chance to visually "break" the dashes, reinforcing the effect.
  // Using lineCap='butt' prevents SQUARE-cap segment overlap (which made dashes
  // look solid when strokeCap(SQUARE) was set).

  // 1. All vertical bands (integer + decimal sections) — each digit-group is
  //    colored by its own value (1–10 digit palette), not one uniform color
  // Outline stroke weight the op-chain pills are matched to — same formula
  // _drawHBand/_drawVBand use for their own outline, so a negative chain's
  // pill reads at the same "trazo" thickness as the other operand's bands.
  const outlineW = Math.max(0.3, bw * OUTLINE_STROKE_RATIO);

  for (const grp of colGroups) {
    const vCol = _digitBandColor(grp.digit, grp.tier) || MUL_COL.vCol;
    for (const bx of grp.xs) {
      if (sideB.type === 'chain') {
        _drawOpVBand(bx, sideB.tokens, cT, cB_op, CR, pad, vCol, outlineW);
      } else {
        _drawVBand(bx, vBandT, vBandB, bw, vCol, positive);
      }
    }
  }

  // 2. All horizontal bands on top (integer + decimal sections)
  for (const grp of rowGroups) {
    const hCol = _digitBandColor(grp.digit, grp.tier) || MUL_COL.hCol;
    for (const ry of grp.ys) {
      if (sideA.type === 'chain') {
        _drawOpHBand(ry, sideA.tokens, cL, cR_op, CR, pad, hCol, outlineW);
      } else {
        _drawHBand(hBandL, ry, hBandR, bw, hCol, positive);
      }
    }
  }

  // 3. Vertical decimal dashed line — now marks the boundary INSIDE the
  //    square where B's integer sections end and its decimal sections begin
  //    (instead of the square's own right edge), since decimals live inside
  //    the square now. Drawn after H bands so they visually break the dash.
  if (decSecsB.length > 0) {
    const xDash = secVstarts[firstDecIdxB];
    push(); blendMode(BLEND);
    stroke(MUL_COL.vCol); strokeWeight(bw); noFill();
    drawingContext.lineCap = 'butt';
    drawingContext.setLineDash([dashOn, dashOff]);
    line(xDash, vBandT, xDash, vBandB);
    drawingContext.setLineDash([]);
    drawingContext.lineCap = 'round'; // restore p5 default
    pop();
  }

  // 4. Horizontal decimal dashed line — same idea, marks where A's integer
  //    sections end and its decimal sections begin, inside the square.
  if (decSecsA.length > 0) {
    const yDash = secHstarts[firstDecIdxA];
    push(); blendMode(BLEND);
    stroke(MUL_COL.hCol); strokeWeight(bw); noFill();
    drawingContext.lineCap = 'butt';
    drawingContext.setLineDash([dashOn, dashOff]);
    line(hBandL, yDash, hBandR, yDash);
    drawingContext.setLineDash([]);
    drawingContext.lineCap = 'round';
    pop();
  }

  // 5. Debug: thin black outline around this step's square — lets us see
  //    exactly where each square's bounds fall as chains grow/fuse.
  if (CONFIG.showSquareOutline !== false) {
    push();
    noFill();
    stroke(0, 0, 0);
    strokeWeight(1);
    rectMode(CORNERS);
    rect(sqL, sqT, sqR, sqB);
    pop();
  }

  randomSeed(); // reset p5 random state
}
