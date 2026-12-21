(function(root){
'use strict';

const CARTOON_HIDDEN_STORAGE_KEY = 'elec_pea_voice_cartoon_hidden_v1';
const CARTOON_MODE_STORAGE_KEY = 'elec_pea_voice_cartoon_mode_v1';
const VALID_MODES = ['duo','lineman','nong_pr'];

// Palette map for crisp isometric pixel-art PEA characters
// Keys are single-char pixel codes inside sprite matrices
const PALETTE = {
  '.': null,
  // Lineman (ช่างไฟ กฟภ.)
  'H': '#facc15', // safety hard hat yellow
  'h': '#eab308', // hard hat shade
  'W': '#fef08a', // hard hat specular highlight
  'S': '#fed7aa', // skin tone
  's': '#fdba74', // skin shade
  'E': '#0f172a', // eyes / dark visor / outline
  'U': '#1e3a8a', // PEA navy uniform
  'u': '#172554', // navy shade
  'V': '#a3e635', // high-vis safety vest lime
  'v': '#f59e0b', // high-vis reflective stripe amber
  'P': '#334155', // utility pants
  'B': '#1e293b', // safety boots
  'R': '#fb923c', // hot-stick fiberglass orange
  'G': '#fde047', // glowing voltage tip / spark gold
  // AI Nong PR (น้องพีอา)
  'K': '#3b0764', // deep violet-dark hair
  'k': '#581c87', // hair highlight
  'M': '#ec4899', // PEA magenta ribbon / skirt accent
  'm': '#db2777', // magenta shade
  'C': '#f8fafc', // crisp white collar / scarf
  'L': '#a855f7', // PEA purple blazer
  'l': '#7e22ce', // purple blazer shade
  'F': '#fda4af', // rosy cheeks
  // Kite & accents
  'T': '#38bdf8', // icy cyan kite panel
  't': '#0284c7', // cyan shade
  'Z': '#fef08a', // lightning bolt bright gold
  'Q': '#fb7185'  // kite tail coral
};

// 11x14 pixel-art PEA Lineman walking right (2 walk frames + 1 inspect-up frame)
const LINEMAN_FRAMES = [
  [
    '...WWWWW...',
    '..HHHHHHH..',
    '..hhhhhhh..',
    '..ESSSSSE..',
    '...SSSSS...',
    '..UVVVVVU..',
    '.UVvVVVvUR.',
    '.uUVVVVUuR.',
    '..uUUUUu.G.',
    '...PP.PP...',
    '..PP...PP..',
    '..BB...BB..'
  ],
  [
    '...........',
    '...WWWWW...',
    '..HHHHHHH..',
    '..hhhhhhh..',
    '..ESSSSSE..',
    '...SSSSS...',
    '..UVVVVVUR.',
    '.UVvVVVvUG.',
    '.uUVVVVUu..',
    '...PPPPP...',
    '...PP.PP...',
    '...BB.BB...'
  ],
  [
    '...WWWWW.G.',
    '..HHHHHHHR.',
    '..hhhhhhhR.',
    '..ESSSSSE..',
    '...SSSSS...',
    '..UVVVVVU..',
    '.UVvVVVvU..',
    '..UVVVVU...',
    '...UUUU....',
    '...PP.PP...',
    '...PP.PP...',
    '...BB.BB...'
  ]
];

// 11x12 pixel-art AI Nong PR walking / bouncing with ribbon & PEA blazer (2 frames)
const NONG_PR_FRAMES = [
  [
    '..MM...MM..',
    '..KKKKKKK..',
    '.KkKKKKKkK.',
    '.KESSFSSEK.',
    '.KKSSSSSKK.',
    '...LCCCL...',
    '..LLLmLLL..',
    '..lLLLLLl..',
    '...MMMMM...',
    '..mMMMMMm..',
    '...SS.SS...',
    '..BB...BB..'
  ],
  [
    '...........',
    '..MM...MM..',
    '..KKKKKKK..',
    '.KkKKKKKkK.',
    '.KESSFSSEK.',
    '.KKSSSSSKK.',
    '..LLCCCL...',
    '.LLLmLLLL..',
    '..lLLLLl...',
    '...MMMMM...',
    '...SS.SS...',
    '...BB.BB...'
  ]
];

// 9x9 pixel-art PEA Lightning Kite (2 flutter frames)
const KITE_FRAMES = [
  [
    '....Q....',
    '...TZT...',
    '..TTZTT..',
    '.TTZZZTT.',
    '..ttZtt..',
    '...tZt...',
    '....Q....',
    '...Q.....',
    '..Q......'
  ],
  [
    '....Q....',
    '...TZT...',
    '..TTZTT..',
    '.TTZZZTT.',
    '..ttZtt..',
    '...tZt...',
    '...Q.....',
    '....Q....',
    '.....Q...'
  ]
];

function normalizeCartoonMode(mode){
  const m = String(mode || '').trim().toLowerCase();
  return VALID_MODES.includes(m) ? m : 'duo';
}

function getNextCartoonMode(mode){
  const cur = normalizeCartoonMode(mode);
  const idx = VALID_MODES.indexOf(cur);
  return VALID_MODES[(idx + 1) % VALID_MODES.length];
}

function getCartoonModeLabelTh(mode){
  const m = normalizeCartoonMode(mode);
  if(m === 'lineman') return '⚡ ช่างไฟตรวจสาย';
  if(m === 'nong_pr') return '🌸 น้องพีอาเล่นว่าว';
  return '⚡ ช่างไฟ + น้องพีอา';
}

function readCartoonHiddenPref(storage){
  try{
    const s = storage || (typeof window !== 'undefined' ? window.localStorage : null);
    if(!s || typeof s.getItem !== 'function') return false;
    return s.getItem(CARTOON_HIDDEN_STORAGE_KEY) === '1';
  }catch(e){
    return false;
  }
}

function writeCartoonHiddenPref(storage, hidden){
  try{
    const s = storage || (typeof window !== 'undefined' ? window.localStorage : null);
    if(!s || typeof s.setItem !== 'function') return;
    if(hidden) s.setItem(CARTOON_HIDDEN_STORAGE_KEY, '1');
    else s.removeItem(CARTOON_HIDDEN_STORAGE_KEY);
  }catch(e){}
}

function readCartoonModePref(storage, defaultMode){
  try{
    const s = storage || (typeof window !== 'undefined' ? window.localStorage : null);
    if(!s || typeof s.getItem !== 'function') return normalizeCartoonMode(defaultMode);
    const saved = s.getItem(CARTOON_MODE_STORAGE_KEY);
    return saved ? normalizeCartoonMode(saved) : normalizeCartoonMode(defaultMode);
  }catch(e){
    return normalizeCartoonMode(defaultMode);
  }
}

function writeCartoonModePref(storage, mode){
  try{
    const s = storage || (typeof window !== 'undefined' ? window.localStorage : null);
    if(!s || typeof s.setItem !== 'function') return;
    s.setItem(CARTOON_MODE_STORAGE_KEY, normalizeCartoonMode(mode));
  }catch(e){}
}

function createSceneState(width, height, options){
  const opts = options || {};
  const w = Math.max(180, Number(width) || 320);
  const h = Math.max(68, Number(height) || 96);
  const mode = normalizeCartoonMode(opts.mode || 'duo');
  const groundY = Math.round(h * 0.78);

  const actors = [];
  if(mode === 'duo' || mode === 'lineman'){
    actors.push({
      id: 'lineman',
      kind: 'lineman',
      x: Math.round(w * (mode === 'lineman' ? 0.28 : 0.28)),
      y: groundY,
      vx: 20,
      dir: 1,
      minX: Math.round(w * 0.14),
      maxX: Math.round(w * (mode === 'lineman' ? 0.56 : 0.48)),
      phase: 0,
      hopVel: 0,
      hopY: 0,
      inspectTimer: 0,
      inspectCooldown: 1.8,
      hasKite: false
    });
  }
  if(mode === 'lineman'){
    actors.push({
      id: 'lineman2',
      kind: 'lineman',
      x: Math.round(w * 0.72),
      y: groundY + 2,
      vx: -18,
      dir: -1,
      minX: Math.round(w * 0.52),
      maxX: Math.round(w * 0.86),
      phase: 1.7,
      hopVel: 0,
      hopY: 0,
      inspectTimer: 0,
      inspectCooldown: 3.1,
      hasKite: false
    });
  }
  if(mode === 'duo' || mode === 'nong_pr'){
    actors.push({
      id: 'nong_pr',
      kind: 'nong_pr',
      x: Math.round(w * (mode === 'nong_pr' ? 0.54 : 0.68)),
      y: groundY + 2,
      vx: -15,
      dir: -1,
      minX: Math.round(w * (mode === 'nong_pr' ? 0.22 : 0.54)),
      maxX: Math.round(w * 0.84),
      phase: 0.9,
      hopVel: 0,
      hopY: 0,
      inspectTimer: 0,
      inspectCooldown: 99,
      hasKite: true
    });
  }

  // Deterministic ambient frost/spark particles
  const particles = [];
  const ambientCount = 16;
  for(let i = 0; i < ambientCount; i++){
    particles.push({
      type: i % 4 === 0 ? 'spark' : 'frost',
      x: ((i * 73 + 19) % Math.max(10, w)),
      y: ((i * 37 + 11) % Math.max(10, h)),
      vx: -6 - (i % 5) * 2.2,
      vy: 7 + (i % 4) * 3.1,
      size: (i % 3 === 0) ? 2.5 : 1.5,
      alpha: 0.35 + (i % 5) * 0.12,
      life: 999
    });
  }

  return {
    width: w,
    height: h,
    groundY,
    mode,
    time: 0,
    actors,
    particles,
    bursts: [],
    wireSpark: { x: Math.round(w * 0.50), y: Math.round(h * 0.22), glow: 0 }
  };
}

function triggerTapBurst(state, tapX, tapY){
  if(!state) return state;
  const x = Math.max(8, Math.min(state.width - 8, Number(tapX) || state.width * 0.5));
  const y = Math.max(8, Math.min(state.height - 8, Number(tapY) || state.height * 0.5));

  for(let i = 0; i < 12; i++){
    const angle = (Math.PI * 2 * i) / 12 + (i % 2) * 0.18;
    const speed = 26 + (i % 4) * 14;
    state.bursts.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 12,
      life: 0.65 + (i % 3) * 0.12,
      maxLife: 0.77,
      color: i % 3 === 0 ? '#fde047' : (i % 3 === 1 ? '#38bdf8' : '#f472b6'),
      size: i % 2 === 0 ? 3 : 2
    });
  }

  // Cheerful hop on nearest actor (or all if close)
  for(const actor of state.actors){
    if(actor.hopY >= -1){
      actor.hopVel = -78;
      if(Math.abs(actor.x - x) > 12){
        actor.dir = x >= actor.x ? 1 : -1;
        actor.vx = Math.abs(actor.vx || 18) * actor.dir;
      }
    }
  }
  state.wireSpark.x = x;
  state.wireSpark.glow = 1;
  return state;
}

function stepSceneState(state, rawDt, signals){
  if(!state) return state;
  const dt = Math.max(0.001, Math.min(0.06, Number(rawDt) || 0.016));
  const sig = signals || {};
  const isSpeaking = Boolean(sig.isSpeaking);
  state.time += dt;

  // Update wire inspection glow
  if(state.wireSpark.glow > 0){
    state.wireSpark.glow = Math.max(0, state.wireSpark.glow - dt * 1.4);
  }

  // Update actors
  for(const actor of state.actors){
    actor.phase += dt * (isSpeaking ? 8.2 : 5.2);

    // Hop physics
    if(actor.hopY < 0 || actor.hopVel !== 0){
      actor.hopY += actor.hopVel * dt;
      actor.hopVel += 260 * dt;
      if(actor.hopY >= 0){
        actor.hopY = 0;
        actor.hopVel = 0;
      }
    } else if(isSpeaking && Math.sin(state.time * 5.2 + (actor.id === 'nong_pr' ? 0 : 1.6)) > 0.96){
      actor.hopVel = -52;
    }

    // Lineman periodic overhead-wire inspection stop with electric spark!
    if(actor.kind === 'lineman'){
      if(actor.inspectTimer > 0){
        actor.inspectTimer = Math.max(0, actor.inspectTimer - dt);
        if(actor.inspectTimer === 0){
          actor.inspectCooldown = 3.4 + (Math.abs(Math.sin(state.time)) * 2.0);
        }
        continue;
      }
      actor.inspectCooldown -= dt;
      if(actor.inspectCooldown <= 0 && actor.x > state.width * 0.22 && actor.x < state.width * 0.78){
        actor.inspectTimer = 1.25;
        state.wireSpark.x = actor.x + actor.dir * 8;
        state.wireSpark.glow = 1;
        // Emit 4 tiny golden inspection sparks near tip of hot-stick
        for(let k = 0; k < 4; k++){
          state.bursts.push({
            x: actor.x + actor.dir * 9,
            y: actor.y - 24,
            vx: (k - 1.5) * 18,
            vy: -20 - k * 6,
            life: 0.48,
            maxLife: 0.48,
            color: k % 2 === 0 ? '#fde047' : '#38bdf8',
            size: 2
          });
        }
        continue;
      }
    }

    // Horizontal patrol walk
    const speedScale = isSpeaking ? 1.18 : 1;
    actor.x += actor.vx * speedScale * dt;
    if(actor.x <= actor.minX){
      actor.x = actor.minX;
      actor.dir = 1;
      actor.vx = Math.abs(actor.vx || 18);
    } else if(actor.x >= actor.maxX){
      actor.x = actor.maxX;
      actor.dir = -1;
      actor.vx = -Math.abs(actor.vx || 18);
    }
  }

  // Update ambient frost & spark particles
  for(const p of state.particles){
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if(p.x < -4) p.x = state.width + 3;
    if(p.x > state.width + 4) p.x = -3;
    if(p.y > state.height + 4){
      p.y = -3;
      p.x = (p.x + 41) % Math.max(10, state.width);
    }
  }

  // Update burst particles
  for(let i = state.bursts.length - 1; i >= 0; i--){
    const b = state.bursts[i];
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.vy += 65 * dt;
    b.life -= dt;
    if(b.life <= 0){
      state.bursts.splice(i, 1);
    }
  }
  if(state.bursts.length > 48){
    state.bursts.splice(0, state.bursts.length - 48);
  }

  return state;
}

function drawPixelMatrix(ctx, matrix, originX, originY, pxSize, flipX){
  const rows = matrix.length;
  const cols = matrix[0].length;
  for(let r = 0; r < rows; r++){
    const rowStr = matrix[r];
    for(let c = 0; c < cols; c++){
      const ch = rowStr[c];
      const color = PALETTE[ch];
      if(!color) continue;
      const drawCol = flipX ? (cols - 1 - c) : c;
      ctx.fillStyle = color;
      ctx.fillRect(
        Math.round(originX + drawCol * pxSize),
        Math.round(originY + r * pxSize),
        pxSize,
        pxSize
      );
    }
  }
}

function drawPixelLine(ctx, x0, y0, x1, y1, color, pxSize){
  ctx.fillStyle = color;
  let ix0 = Math.round(x0 / pxSize);
  let iy0 = Math.round(y0 / pxSize);
  const ix1 = Math.round(x1 / pxSize);
  const iy1 = Math.round(y1 / pxSize);
  const dx = Math.abs(ix1 - ix0);
  const dy = Math.abs(iy1 - iy0);
  const sx = ix0 < ix1 ? 1 : -1;
  const sy = iy0 < iy1 ? 1 : -1;
  let err = dx - dy;
  let guard = 0;
  while(guard++ < 300){
    ctx.fillRect(ix0 * pxSize, iy0 * pxSize, pxSize, pxSize);
    if(ix0 === ix1 && iy0 === iy1) break;
    const e2 = 2 * err;
    if(e2 > -dy){ err -= dy; ix0 += sx; }
    if(e2 < dx){ err += dx; iy0 += sy; }
  }
}

function renderSceneToCanvas(ctx, state){
  if(!ctx || !state) return;
  const w = state.width;
  const h = state.height;
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = false;

  // 1) Delicate frosted ice/energy veins at corners (inspired by frosted glass chat overlay)
  ctx.save();
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.28)';
  ctx.lineWidth = 1;
  // Top-right frost corner crystalline filaments
  ctx.beginPath();
  ctx.moveTo(w - 58, 0);
  ctx.lineTo(w - 30, 14);
  ctx.lineTo(w, 24);
  ctx.moveTo(w - 30, 14);
  ctx.lineTo(w - 18, 28);
  ctx.moveTo(w - 22, 0);
  ctx.lineTo(w - 8, 16);
  // Bottom-left frost corner filaments
  ctx.moveTo(0, h - 22);
  ctx.lineTo(28, h - 12);
  ctx.lineTo(54, h);
  ctx.moveTo(28, h - 12);
  ctx.lineTo(16, h - 3);
  ctx.stroke();

  // Subtle top specular ice sheen
  const sheenGrad = ctx.createLinearGradient(0, 0, 0, h * 0.42);
  sheenGrad.addColorStop(0, 'rgba(224, 242, 254, 0.18)');
  sheenGrad.addColorStop(1, 'rgba(224, 242, 254, 0)');
  ctx.fillStyle = sheenGrad;
  ctx.fillRect(0, 0, w, h * 0.42);
  ctx.restore();

  // 2) Subtle miniature 22kV overhead line + pole silhouettes on edges
  const poleLeftX = 24;
  const poleRightX = w - 34;
  const wireTopY = Math.round(h * 0.22);
  const wireSagY = Math.round(h * 0.30);

  ctx.save();
  ctx.fillStyle = 'rgba(148, 163, 184, 0.35)';
  // Left miniature concrete pole + crossarm
  ctx.fillRect(poleLeftX - 1, wireTopY - 4, 3, h - wireTopY - 6);
  ctx.fillRect(poleLeftX - 9, wireTopY, 19, 2);
  // Right miniature concrete pole + crossarm
  ctx.fillRect(poleRightX - 1, wireTopY - 4, 3, h - wireTopY - 6);
  ctx.fillRect(poleRightX - 9, wireTopY, 19, 2);

  // Tiny ceramic insulators
  ctx.fillStyle = 'rgba(125, 211, 252, 0.55)';
  ctx.fillRect(poleLeftX - 7, wireTopY - 2, 2, 2);
  ctx.fillRect(poleLeftX + 6, wireTopY - 2, 2, 2);
  ctx.fillRect(poleRightX - 7, wireTopY - 2, 2, 2);
  ctx.fillRect(poleRightX + 6, wireTopY - 2, 2, 2);

  // Dual sagging 22kV catenary lines
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.32)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(poleLeftX - 6, wireTopY - 1);
  ctx.quadraticCurveTo(w * 0.5, wireSagY, poleRightX - 6, wireTopY - 1);
  ctx.moveTo(poleLeftX + 7, wireTopY - 1);
  ctx.quadraticCurveTo(w * 0.5, wireSagY + 5, poleRightX + 7, wireTopY - 1);
  ctx.stroke();

  // Traveling tiny power pulse dot along wire
  const pulseT = (state.time * 0.26) % 1;
  const invT = 1 - pulseT;
  const pulseX = invT * invT * (poleLeftX + 7) + 2 * invT * pulseT * (w * 0.5) + pulseT * pulseT * (poleRightX + 7);
  const pulseY = invT * invT * (wireTopY - 1) + 2 * invT * pulseT * (wireSagY + 5) + pulseT * pulseT * (wireTopY - 1);
  ctx.fillStyle = 'rgba(253, 224, 71, 0.85)';
  ctx.fillRect(Math.round(pulseX) - 1, Math.round(pulseY) - 1, 3, 2);
  ctx.restore();

  // 3) Ambient drifting snow/frost & golden sparks
  for(const p of state.particles){
    ctx.fillStyle = p.type === 'spark'
      ? `rgba(253, 224, 71, ${(p.alpha * 0.9).toFixed(2)})`
      : `rgba(224, 242, 254, ${p.alpha.toFixed(2)})`;
    ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.round(p.size), Math.round(p.size));
  }

  // 4) Characters + ground shadows + pixel kite & tether string
  const px = 2; // crisp 2px pixel scale
  for(const actor of state.actors){
    const spriteW = 11 * px;
    const spriteH = 12 * px;
    const drawX = Math.round(actor.x - spriteW / 2);
    const drawY = Math.round(actor.y - spriteH + actor.hopY);

    // Soft elliptical shadow beneath feet (scales slightly when hopping)
    const shadowScale = Math.max(0.55, 1 + actor.hopY / 42);
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
    ctx.beginPath();
    ctx.ellipse(
      Math.round(actor.x),
      Math.round(actor.y + 1),
      Math.round(10 * shadowScale),
      Math.round(3.2 * shadowScale),
      0, 0, Math.PI * 2
    );
    ctx.fill();
    ctx.restore();

    // Diagonal pixel tether + fluttering PEA lightning kite (echoes screenshot!)
    if(actor.hasKite){
      const handX = actor.x + (actor.dir >= 0 ? 6 : -6);
      const handY = drawY + 11;
      const swayX = Math.sin(state.time * 2.4 + (actor.id === 'nong_pr' ? 0 : 1.5)) * 7;
      const swayY = Math.cos(state.time * 3.1 + (actor.id === 'nong_pr' ? 0.6 : 2.1)) * 3.5;
      const kiteX = Math.max(20, Math.min(w - 28, actor.x - 36 + swayX));
      const kiteY = Math.max(3, Math.round(h * 0.08 + swayY));

      drawPixelLine(
        ctx,
        handX,
        handY,
        kiteX + 8,
        kiteY + 9,
        'rgba(241, 245, 249, 0.72)',
        1
      );
      const kiteFrame = KITE_FRAMES[Math.floor(state.time * 4.5) % KITE_FRAMES.length];
      drawPixelMatrix(ctx, kiteFrame, kiteX, kiteY, 2, false);
    }

    // Select sprite frame
    let matrix;
    if(actor.kind === 'lineman'){
      if(actor.inspectTimer > 0){
        matrix = LINEMAN_FRAMES[2];
      } else {
        matrix = LINEMAN_FRAMES[Math.floor(actor.phase) % 2];
      }
    } else {
      matrix = NONG_PR_FRAMES[Math.floor(actor.phase) % 2];
    }
    const flipX = actor.dir < 0;
    drawPixelMatrix(ctx, matrix, drawX, drawY, px, flipX);

    // Subtle electric spark ring when lineman is inspecting overhead line
    if(actor.kind === 'lineman' && actor.inspectTimer > 0){
      const tipX = actor.x + (flipX ? -9 : 9);
      const tipY = drawY - 1;
      ctx.fillStyle = (Math.floor(state.time * 16) % 2 === 0) ? '#fde047' : '#38bdf8';
      ctx.fillRect(Math.round(tipX - 2), Math.round(tipY - 2), 4, 4);
    }
  }

  // 5) Tap & inspection burst particles
  for(const b of state.bursts){
    const alpha = Math.max(0, Math.min(1, b.life / (b.maxLife || 0.6)));
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = b.color;
    ctx.fillRect(Math.round(b.x), Math.round(b.y), b.size, b.size);
    ctx.restore();
  }
}

const IDLE_FRAME_INTERVAL_MS = 66;
const BURST_FRAME_INTERVAL_MS = 41;

function mountPeaAiCartoonOverlay(canvasEl, options){
  if(!canvasEl || typeof canvasEl.getContext !== 'function') return null;
  const opts = options || {};
  const ctx = canvasEl.getContext('2d');
  if(!ctx) return null;

  let mode = normalizeCartoonMode(opts.mode || 'duo');
  let rafId = null;
  let lastTs = 0;
  let destroyed = false;
  let paused = false;
  let state = null;
  let sizeDirty = true;
  let resizeObserver = null;

  const prefersReducedMotion = () => {
    try{
      return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    }catch(e){
      return false;
    }
  };

  function syncCanvasSize(forceResetActors){
    sizeDirty = false;
    const rect = canvasEl.getBoundingClientRect();
    const cssW = Math.max(200, Math.round(rect.width || canvasEl.clientWidth || 320));
    const cssH = Math.max(72, Math.round(rect.height || canvasEl.clientHeight || 88));
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if(canvasEl.width !== targetW || canvasEl.height !== targetH){
      canvasEl.width = targetW;
      canvasEl.height = targetH;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    if(!state || forceResetActors || Math.abs(state.width - cssW) > 24 || Math.abs(state.height - cssH) > 16){
      state = createSceneState(cssW, cssH, { mode });
    }
  }

  let loginObserver = null;

  function isLoginOverlayBlocking(){
    if(typeof document === 'undefined' || typeof document.getElementById !== 'function') return false;
    const ids = ['loginScreen', 'techLoginScreen'];
    for(let i = 0; i < ids.length; i++){
      const el = document.getElementById(ids[i]);
      if(el && el.classList && !el.classList.contains('hidden') && el.offsetParent !== null){
        return true;
      }
    }
    return false;
  }

  function isRenderable(){
    if(destroyed || paused) return false;
    if(typeof document !== 'undefined' && document.hidden) return false;
    if(!canvasEl.isConnected) return false;
    if(canvasEl.offsetParent === null) return false;
    if(isLoginOverlayBlocking()) return false;
    return true;
  }

  function renderOneFrame(ts){
    if(destroyed) return;
    if(!isRenderable()){
      rafId = null;
      return;
    }
    const hasActiveBursts = Boolean(state && state.bursts && state.bursts.length > 0);
    const targetIntervalMs = hasActiveBursts ? BURST_FRAME_INTERVAL_MS : IDLE_FRAME_INTERVAL_MS;
    if(lastTs > 0 && (ts - lastTs) < targetIntervalMs){
      if(!prefersReducedMotion()){
        rafId = requestAnimationFrame(renderOneFrame);
      } else {
        rafId = null;
      }
      return;
    }
    if(sizeDirty || !state){
      syncCanvasSize(false);
    }
    const dt = lastTs ? Math.min(0.12, Math.max(0.008, (ts - lastTs) / 1000)) : (IDLE_FRAME_INTERVAL_MS / 1000);
    lastTs = ts;
    const speaking = typeof opts.isSpeaking === 'function' ? Boolean(opts.isSpeaking()) : false;
    stepSceneState(state, dt, { isSpeaking: speaking });
    renderSceneToCanvas(ctx, state);
    if(!prefersReducedMotion()){
      rafId = requestAnimationFrame(renderOneFrame);
    } else {
      rafId = null;
    }
  }

  function stopRafOnly(){
    if(rafId){
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  function start(){
    if(destroyed) return;
    paused = false;
    syncCanvasSize(false);
    renderSceneToCanvas(ctx, state);
    if(prefersReducedMotion()) return;
    if(!isRenderable()) return;
    if(!rafId){
      lastTs = 0;
      rafId = requestAnimationFrame(renderOneFrame);
    }
  }

  function pause(){
    paused = true;
    stopRafOnly();
  }

  function setMode(nextMode){
    mode = normalizeCartoonMode(nextMode);
    syncCanvasSize(true);
    renderSceneToCanvas(ctx, state);
    return mode;
  }

  function onPointerDown(ev){
    if(!state) return;
    const rect = canvasEl.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    triggerTapBurst(state, x, y);
    renderSceneToCanvas(ctx, state);
    if(!rafId && !paused && !prefersReducedMotion()){
      start();
    }
  }

  function onVisChange(){
    if(destroyed) return;
    if(document.hidden){
      stopRafOnly();
    } else if(!paused){
      sizeDirty = true;
      start();
    }
  }

  function onWindowResize(){
    sizeDirty = true;
    if(destroyed || paused || !isRenderable()) return;
    syncCanvasSize(false);
    renderSceneToCanvas(ctx, state);
  }

  canvasEl.addEventListener('pointerdown', onPointerDown, { passive: true });
  if(typeof document !== 'undefined' && document.addEventListener){
    document.addEventListener('visibilitychange', onVisChange);
  }
  if(typeof window !== 'undefined' && window.addEventListener){
    window.addEventListener('resize', onWindowResize, { passive: true });
  }
  if(typeof ResizeObserver === 'function'){
    try{
      resizeObserver = new ResizeObserver(() => {
        sizeDirty = true;
      });
      resizeObserver.observe(canvasEl);
    }catch(e){
      resizeObserver = null;
    }
  }

  if(typeof MutationObserver === 'function' && typeof document !== 'undefined' && typeof document.getElementById === 'function'){
    try{
      const loginTargets = ['loginScreen', 'techLoginScreen']
        .map((id) => document.getElementById(id))
        .filter(Boolean);
      if(loginTargets.length > 0){
        loginObserver = new MutationObserver(() => {
          if(destroyed || paused) return;
          if(isLoginOverlayBlocking()){
            stopRafOnly();
          } else if(!rafId && isRenderable()){
            start();
          }
        });
        loginTargets.forEach((el) => loginObserver.observe(el, { attributes: true, attributeFilter: ['class', 'style'] }));
      }
    }catch(e){
      loginObserver = null;
    }
  }

  syncCanvasSize(true);
  renderSceneToCanvas(ctx, state);
  if(opts.autoStart !== false) start();

  return {
    canvas: canvasEl,
    start,
    pause,
    setMode,
    getMode: () => mode,
    getState: () => state,
    triggerTap: (x, y) => {
      if(!state) return;
      triggerTapBurst(state, x, y);
      renderSceneToCanvas(ctx, state);
    },
    destroy: () => {
      destroyed = true;
      pause();
      if(loginObserver){
        try{ loginObserver.disconnect(); }catch(e){}
        loginObserver = null;
      }
      if(resizeObserver){
        try{ resizeObserver.disconnect(); }catch(e){}
        resizeObserver = null;
      }
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      if(typeof document !== 'undefined' && document.removeEventListener){
        document.removeEventListener('visibilitychange', onVisChange);
      }
      if(typeof window !== 'undefined' && window.removeEventListener){
        window.removeEventListener('resize', onWindowResize);
      }
    }
  };
}

const api = {
  CARTOON_HIDDEN_STORAGE_KEY,
  CARTOON_MODE_STORAGE_KEY,
  IDLE_FRAME_INTERVAL_MS,
  BURST_FRAME_INTERVAL_MS,
  VALID_MODES,
  LINEMAN_FRAMES,
  NONG_PR_FRAMES,
  KITE_FRAMES,
  normalizeCartoonMode,
  getNextCartoonMode,
  getCartoonModeLabelTh,
  readCartoonHiddenPref,
  writeCartoonHiddenPref,
  readCartoonModePref,
  writeCartoonModePref,
  createSceneState,
  stepSceneState,
  triggerTapBurst,
  renderSceneToCanvas,
  mountPeaAiCartoonOverlay
};

if(typeof module !== 'undefined' && module.exports){
  module.exports = api;
}
if(root){
  root.PeaAiCartoonScene = api;
}
})(typeof window !== 'undefined' ? window : globalThis);
