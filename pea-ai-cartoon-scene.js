(function(root){
'use strict';

const CARTOON_HIDDEN_STORAGE_KEY = 'elec_pea_voice_cartoon_hidden_v1';
const CARTOON_MODE_STORAGE_KEY = 'elec_pea_voice_cartoon_mode_v1';
const VALID_MODES = ['duo','lineman','nong_pr'];

// High-definition 36-color Isometric Voxel/Micro-Pixel Palette
// Uses selective colored dark outlines ("sel-out") instead of thick double-black borders
// so miniature characters & props look crisp, dimensional, and 3D like isometric diorama art.
const PALETTE = {
  '.': null,
  'O': '#0b1324', // crisp 1px deep midnight outer contour
  'o': '#1e293b', // soft slate-navy selective outline
  'A': '#ffffff', // pure specular white / eye catchlight
  // Skin & expression (3/4 isometric lit from top-left + warm lantern bounce)
  'S': '#ffe4c4', // lit 3/4 face skin
  's': '#f4b886', // midtone cheek/jaw
  'd': '#c97b4b', // warm neck/ear shadow
  'F': '#fb7185', // rosy cheek blush
  // Lineman (ช่างไฟ กฟภ. — 3/4 isometric hard-hat, headlamp, vest, toolbelt, hot-stick)
  'W': '#fefce8', // helmet specular ridge
  'H': '#facc15', // PEA safety yellow dome
  'h': '#ca8a04', // helmet shaded side
  'Y': '#713f12', // helmet visor brim & dark leather outline
  'U': '#2563eb', // lit navy-blue shoulder
  'u': '#1e3a8a', // deep PEA navy sleeve/pants
  'n': '#0f172a', // deep trouser shadow
  'V': '#d9f99d', // high-vis safety vest lit highlight
  'g': '#84cc16', // high-vis vest midtone lime
  'e': '#4d7c0f', // high-vis vest shaded side
  'v': '#fbbf24', // reflective safety stripe gold
  'P': '#475569', // utility trousers lit knee
  'p': '#334155', // utility trousers mid
  'B': '#0f172a', // safety boots base
  'b': '#64748b', // boot steel-toe highlight
  'R': '#fb923c', // insulated fiberglass hot-stick orange
  'r': '#9a3412', // hot-stick shadow edge
  'G': '#fef08a', // glowing voltage detector tip
  'C': '#38bdf8', // electric arc cyan
  // AI Nong PR (น้องพีอา — 3/4 isometric twin ribbons, glossy violet hair, PEA purple blazer)
  'K': '#2e1065', // deep violet hair shadow/contour
  'k': '#581c87', // rich violet hair body
  'j': '#9333ea', // glossy hair crown highlight
  'M': '#f472b6', // PEA pink-magenta ribbon & skirt lit pleat
  'm': '#db2777', // magenta mid pleat
  'q': '#831843', // deep magenta selective skirt outline
  'L': '#a855f7', // PEA purple blazer lit side
  'l': '#6b21a8', // purple blazer shaded side
  'I': '#f8fafc', // crisp white blouse collar
  'i': '#cbd5e1', // collar shadow
  // Isometric Diorama Props (2:1 Isometric Dome Tent, Warm Camp Lantern, Timber Crate, Ice Portal)
  'X': '#fffbeb', // warm snow-ivory lit tent top roof
  'x': '#e2e8f0', // cool silver-ice front-left tent wall
  'y': '#94a3b8', // shaded right isometric tent wall
  'z': '#475569', // deep tent base & structural rib
  'D': '#fef08a', // warm glowing doorway/lantern core
  'N': '#f59e0b', // golden-amber lantern mid glow
  'w': '#b45309', // warm timber crate / doorway frame
  'T': '#bae6fd', // bright icy-cyan portal rim
  't': '#0284c7', // mid cyan portal ring
  'J': '#082f49', // deep abyssal portal water/core
  'Z': '#fde047', // bright lightning bolt gold
  'Q': '#fb7185'  // kite tail coral
};

// 22x26 True 3/4 Isometric Micro-Pixel PEA Lineman (single-pixel sel-out contour, sculpted shading)
const LINEMAN_FRAMES = [
  [
    '.......oooooo.........',
    '.....ooWWHHHhoo.......',
    '....oWWHHHHHHHho......',
    '...oWHHHHHHHHHhCo.....',
    '...oHHHHHHHhhhhhAo....',
    '...oYhhhhhhhhhYYYYo...',
    '....oSSSSSSSSSSddo....',
    '....oSSSSSSSSSSsso....',
    '....oSSSOASSSOAso.....',
    '....oSSSOOSSSOOsso....',
    '....osSFSSSSSSFsso..o.',
    '.....ossSSSSSSddo..oGo',
    '......oossssssoo..oCAo',
    '.....ooUUVVVVgUoo.oRro',
    '....oUUUVVVVVggUuoRro.',
    '...oUuUVvvVVvvgeUoRro.',
    '...oSuUVgggggggeURro..',
    '...oSooVVvVVvVgeURoo..',
    '....o.owwwHHwwwwoRo...',
    '.....oUUUUuuuUUuo.....',
    '.....oPPPpo.oPPPpo....',
    '....oPPppo...oPPppo...',
    '....oPppo.....oPppo...',
    '...ooBbbo.....ooBbbo..',
    '...oBBBBo.....oBBBBo..',
    '...oooooo.....oooooo..'
  ],
  [
    '......................',
    '.......oooooo.........',
    '.....ooWWHHHhoo.......',
    '....oWWHHHHHHHho......',
    '...oWHHHHHHHHHhCo.....',
    '...oHHHHHHHhhhhhAo....',
    '...oYhhhhhhhhhYYYYo...',
    '....oSSSSSSSSSSddo....',
    '....oSSSSSSSSSSsso....',
    '....oSSSOASSSOAso.....',
    '....oSSSOOSSSOOsso....',
    '....osSFSSSSSSFsso.oGo',
    '.....ossSSSSSSddo.oCAo',
    '......oossssssoo..oRro',
    '.....ooUUVVVVgUoooRro.',
    '....oUUUVvvVVggUuoRro.',
    '...oUuUVgggggggeURro..',
    '...oSuUVVvVVvVgeURoo..',
    '....oooowwHHwwwwoo....',
    '.....oUUUUuuuUUuo.....',
    '......oPPPPPPPpo......',
    '.....oPPppo.oPPppo....',
    '.....oPppo...oPppo....',
    '....ooBbbo...ooBbbo...',
    '....oBBBBo...oBBBBo...',
    '....oooooo...oooooo...'
  ],
  [
    '.......oooooo.....oAo.',
    '.....ooWWHHHhoo..oCGo.',
    '....oWWHHHHHHHho.oRro.',
    '...oWHHHHHHHHHhCoRro..',
    '...oHHHHHHHhhhhhARro..',
    '...oYhhhhhhhhhYYYRro..',
    '....oSSSSSSSSSSddRro..',
    '....oSSSSSSSSSSssRro..',
    '....oSSSOASSSOAsoRro..',
    '....oSSSOOSSSOOssRro..',
    '....osSFSSSSSSFssRro..',
    '.....ossSSSSSSddoRSo..',
    '......oossssssoooRoo..',
    '.....ooUUVVVVgUooUo...',
    '....oUUUVVVVVggUUuo...',
    '...oUuUVvvVVvvgeUuo...',
    '...oSuUVgggggggeuo....',
    '...oSooVVvVVvVgeuo....',
    '....o.owwwHHwwwwo.....',
    '.....oUUUUuuuUUuo.....',
    '.....oPPPpo.oPPPpo....',
    '.....oPppo...oPppo....',
    '.....oPppo...oPppo....',
    '....ooBbbo...ooBbbo...',
    '....oBBBBo...oBBBBo...',
    '....oooooo...oooooo...'
  ]
];

// 22x26 True 3/4 Isometric Micro-Pixel AI Nong PR (sel-out contour, twin ribbons, pleated skirt)
const NONG_PR_FRAMES = [
  [
    '....qqq........qqq....',
    '...qMFMq......qMFMq...',
    '...qMMmmKKKKKKmmMMq...',
    '....qMmKKKKKKKKmMq....',
    '...oKKkjjjKKjjjkKKo...',
    '..oKKkjKKKKKKKKjkKKo..',
    '..oKKKKKKKKKKKKKKKKo..',
    '..oKKKSSkSSSSkSSKKKo..',
    '..oKKSSSSSSSSSSSSKKo..',
    '..oKKSSOAOSSOAOSSKKo..',
    '..oKKSSOOSSSSOOSSKKo..',
    '..oKKsFFSSSSSSFFsKKo..',
    '...oKKssSSSSSSssKKo...',
    '....ooKKssssssKKoo....',
    '.....ooIIMMMIIIoo.....',
    '....oLLLLiMMiLLHlo....',
    '...oLLLLLiIIiLLLLlo...',
    '...oLlLLLLLLLLLLllo...',
    '...oSooLLLLLLLLloSo...',
    '....o.qMMMMMMMMqqo....',
    '.....qMMmMMmMMmMMq....',
    '....qMMmmMMmmMMmmMq...',
    '....qqqqqqqqqqqqqqq...',
    '......oSSso..oSSso....',
    '.....ooBBbo..ooBBbo...',
    '.....oooooo..oooooo...'
  ],
  [
    '......................',
    '....qqq........qqq....',
    '...qMFMq......qMFMq...',
    '...qMMmmKKKKKKmmMMq...',
    '....qMmKKKKKKKKmMq....',
    '...oKKkjjjKKjjjkKKo...',
    '..oKKkjKKKKKKKKjkKKo..',
    '..oKKKKKKKKKKKKKKKKo..',
    '..oKKKSSkSSSSkSSKKKo..',
    '..oKKSSSSSSSSSSSSKKo..',
    '..oKKSSOAOSSOAOSSKKo..',
    '..oKKSSOOSSSSOOSSKKo..',
    '..oKKsFFSSSSSSFFsKKo..',
    '...oKKssSSSSSSssKKo...',
    '....ooKKssssssKKoo....',
    '.....ooIIMMMIIIoo.....',
    '....oLLLLiMMiLLHlo....',
    '...oLLLLLiIIiLLLLlo...',
    '...oSooLLLLLLLLllSo...',
    '....ooqMMMMMMMMqqo....',
    '.....qMMmMMmMMmMMq....',
    '.....qMMmmMMmmMMmq....',
    '.....qqqqqqqqqqqqq....',
    '......oSSso.oSSso.....',
    '......oBBbo.oBBbo.....',
    '......ooooo.ooooo.....'
  ]
];

// 13x13 HD Micro-Pixel PEA Lightning Kite (2 flutter frames)
const KITE_FRAMES = [
  [
    '......o......',
    '.....oTo.....',
    '....oTZTo....',
    '...oTTZTTo...',
    '..oTTAZZTTo..',
    '.oTTZZZZZTTo.',
    '..ottZZZtto..',
    '...ottZtto...',
    '....otZto....',
    '.....oQo.....',
    '....oQo......',
    '...oQo.......',
    '....oo.......'
  ],
  [
    '......o......',
    '.....oTo.....',
    '....oTZTo....',
    '...oTTZTTo...',
    '..oTTAZZTTo..',
    '.oTTZZZZZTTo.',
    '..ottZZZtto..',
    '...ottZtto...',
    '....otZto....',
    '.....oQo.....',
    '......oQo....',
    '.......oQo...',
    '.......oo....'
  ]
];

// 26x18 True 2:1 Isometric Geodesic Winter/Field Tent (lit left facet, warm doorway, shaded right facet)
const ISO_TENT_SPRITE = [
  '...........oooo...........',
  '.........ooAXXXoo.........',
  '.......ooAAXXXXxxoo.......',
  '.....ooAAXXXXXXxxxxoo.....',
  '....oAAXXXXXXXXxyyyyyo....',
  '...oAXXXXXXXXXXxyyyyyyo...',
  '..oXXXXXXXXzzzzzyyyyyyyo..',
  '..oXXXXXXXzXXXXXzzyyyyyo..',
  '.oXXXXXXXXzXLLLXzyyyyyyyo.',
  '.oXXXXXXXXzXXXXXzzyyyyyyo.',
  '.oXXXXxxxxzXoooXzyyyyyyyo.',
  '.oXXXXxxxzXoADNozyyyyyyyo.',
  '.oxxxxxxxzXoADNozzyyyyyyo.',
  '..oxxxxxxzXoDNwozzyyyyyo..',
  '...ooxxxxzXoNNwozzyyyoo...',
  '.....ooxxzXowwwozzyoo.....',
  '.......oozooooooozo.......',
  '.........oooooooo.........'
];

// 14x8 True 2:1 Isometric Timber/Utility Supply Crate
const ISO_CRATE_SPRITE = [
  '....oooooo....',
  '..ooSSSSSSoo..',
  '.oSSSSsssssso.',
  'oSSssssssddddo',
  'osssssswwwwYYo',
  'osssssswwwwYYo',
  '.oooddddYYYYo.',
  '...oooooooo...'
];

// 16x10 Isometric Glowing Cyan Energy Portal / Ice Sensor Hole (matches reference glowing blue ring!)
const ISO_PORTAL_FRAMES = [
  [
    '.....oooooo.....',
    '...ooTTTTTToo...',
    '..oTTAATTTATTo..',
    '.oTATJJJJJJTATo.',
    'oTAJJOOOOOOJJATo',
    'oTtJJOAOOROJJtTo',
    'oTtJJOOOOOOJJtTo',
    '.oTtJJJJJJJJtTo.',
    '..ooottttttooo..',
    '.....oooooo.....'
  ],
  [
    '.....oooooo.....',
    '...ooTTTTTToo...',
    '..oTTATTTTATTo..',
    '.oTATJJJJJJTATo.',
    'oTAJJOOOOOOJJATo',
    'oTtJJOROOAOJJtTo',
    'oTtJJOOOOOOJJtTo',
    '.oTtJJJJJJJJtTo.',
    '..ooottttttooo..',
    '.....oooooo.....'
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

function resolveCrispDevicePixelRatio(rawDpr){
  const num = Number(rawDpr);
  if(!Number.isFinite(num) || num <= 1) return 1;
  return Math.min(4, Math.max(1, Math.ceil(num)));
}

function createSceneState(width, height, options){
  const opts = options || {};
  const w = Math.max(180, Number(width) || 320);
  const h = Math.max(68, Number(height) || 96);
  const mode = normalizeCartoonMode(opts.mode || 'duo');
  const groundY = Math.round(h * 0.79);

  const actors = [];
  if(mode === 'duo' || mode === 'lineman'){
    actors.push({
      id: 'lineman',
      kind: 'lineman',
      x: Math.round(w * (mode === 'lineman' ? 0.34 : 0.43)),
      y: groundY,
      vx: 18,
      dir: 1,
      minX: Math.round(w * 0.24),
      maxX: Math.round(w * 0.48),
      phase: 0,
      hopVel: 0,
      hopY: 0,
      inspectTimer: 0,
      inspectCooldown: 1.6,
      hasKite: false
    });
  }
  if(mode === 'lineman'){
    actors.push({
      id: 'lineman2',
      kind: 'lineman',
      x: Math.round(w * 0.76),
      y: groundY + 2,
      vx: -16,
      dir: -1,
      minX: Math.round(w * 0.68),
      maxX: Math.round(w * 0.87),
      phase: 1.7,
      hopVel: 0,
      hopY: 0,
      inspectTimer: 0,
      inspectCooldown: 2.9,
      hasKite: false
    });
  }
  if(mode === 'duo' || mode === 'nong_pr'){
    actors.push({
      id: 'nong_pr',
      kind: 'nong_pr',
      x: Math.round(w * (mode === 'nong_pr' ? 0.74 : 0.78)),
      y: groundY + 2,
      vx: -14,
      dir: -1,
      minX: Math.round(w * (mode === 'nong_pr' ? 0.32 : 0.70)),
      maxX: Math.round(w * 0.88),
      phase: 0.9,
      hopVel: 0,
      hopY: 0,
      inspectTimer: 0,
      inspectCooldown: 99,
      hasKite: true
    });
  }

  const particles = [];
  const ambientCount = 18;
  for(let i = 0; i < ambientCount; i++){
    particles.push({
      type: i % 4 === 0 ? 'spark' : (i % 3 === 0 ? 'cyan' : 'frost'),
      x: ((i * 73 + 19) % Math.max(10, w)),
      y: ((i * 37 + 11) % Math.max(10, h)),
      vx: -5 - (i % 5) * 1.9,
      vy: 6 + (i % 4) * 2.6,
      size: (i % 5 === 0) ? 2 : 1,
      alpha: 0.38 + (i % 5) * 0.12,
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
    diorama: {
      tentX: Math.round(w * 0.61),
      tentY: groundY - 3,
      portalX: Math.round(w * 0.51),
      portalY: groundY + 4,
      crateX: Math.round(w * 0.90),
      crateY: groundY + 2
    },
    wireSpark: { x: Math.round(w * 0.50), y: Math.round(h * 0.20), glow: 0 }
  };
}

function triggerTapBurst(state, tapX, tapY){
  if(!state) return state;
  const x = Math.max(8, Math.min(state.width - 8, Number(tapX) || state.width * 0.5));
  const y = Math.max(8, Math.min(state.height - 8, Number(tapY) || state.height * 0.5));

  for(let i = 0; i < 14; i++){
    const angle = (Math.PI * 2 * i) / 14 + (i % 2) * 0.16;
    const speed = 24 + (i % 4) * 13;
    state.bursts.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 12,
      life: 0.65 + (i % 3) * 0.12,
      maxLife: 0.77,
      color: i % 3 === 0 ? '#fde047' : (i % 3 === 1 ? '#38bdf8' : '#f472b6'),
      size: i % 3 === 0 ? 2 : 1
    });
  }

  for(const actor of state.actors){
    if(actor.hopY >= -1){
      actor.hopVel = -76;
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

  if(state.wireSpark.glow > 0){
    state.wireSpark.glow = Math.max(0, state.wireSpark.glow - dt * 1.4);
  }

  for(const actor of state.actors){
    actor.phase += dt * (isSpeaking ? 8.2 : 5.2);

    if(actor.hopY < 0 || actor.hopVel !== 0){
      actor.hopY += actor.hopVel * dt;
      actor.hopVel += 260 * dt;
      if(actor.hopY >= 0){
        actor.hopY = 0;
        actor.hopVel = 0;
      }
    } else if(isSpeaking && Math.sin(state.time * 5.2 + (actor.id === 'nong_pr' ? 0 : 1.6)) > 0.96){
      actor.hopVel = -50;
    }

    if(actor.kind === 'lineman'){
      if(actor.inspectTimer > 0){
        actor.inspectTimer = Math.max(0, actor.inspectTimer - dt);
        if(actor.inspectTimer === 0){
          actor.inspectCooldown = 3.4 + (Math.abs(Math.sin(state.time)) * 2.0);
        }
        continue;
      }
      actor.inspectCooldown -= dt;
      if(actor.inspectCooldown <= 0 && actor.x > state.width * 0.22 && actor.x < state.width * 0.85){
        actor.inspectTimer = 1.25;
        state.wireSpark.x = actor.x + actor.dir * 8;
        state.wireSpark.glow = 1;
        for(let k = 0; k < 5; k++){
          state.bursts.push({
            x: actor.x + actor.dir * 9,
            y: actor.y - 25,
            vx: (k - 2) * 16,
            vy: -18 - k * 5,
            life: 0.48,
            maxLife: 0.48,
            color: k % 2 === 0 ? '#fde047' : '#38bdf8',
            size: k % 2 === 0 ? 2 : 1
          });
        }
        continue;
      }
    }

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
  if(state.bursts.length > 56){
    state.bursts.splice(0, state.bursts.length - 56);
  }

  return state;
}

function drawPixelMatrix(ctx, matrix, originX, originY, pxSize, flipX){
  const rows = matrix.length;
  const cols = matrix[0].length;
  const ox = Math.round(originX);
  const oy = Math.round(originY);
  for(let r = 0; r < rows; r++){
    const rowStr = matrix[r];
    const py = oy + r * pxSize;
    for(let c = 0; c < cols; c++){
      const ch = rowStr[c];
      const color = PALETTE[ch];
      if(!color) continue;
      const drawCol = flipX ? (cols - 1 - c) : c;
      ctx.fillStyle = color;
      ctx.fillRect(ox + drawCol * pxSize, py, pxSize, pxSize);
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
  while(guard++ < 320){
    ctx.fillRect(ix0 * pxSize, iy0 * pxSize, pxSize, pxSize);
    if(ix0 === ix1 && iy0 === iy1) break;
    const e2 = 2 * err;
    if(e2 > -dy){ err -= dy; ix0 += sx; }
    if(e2 < dx){ err += dx; iy0 += sy; }
  }
}

function drawSoftLightPool(ctx, cx, cy, rx, ry, innerColor, midColor){
  ctx.save();
  if(typeof ctx.createRadialGradient === 'function'){
    ctx.translate(Math.round(cx), Math.round(cy));
    ctx.scale(1, ry / Math.max(1, rx));
    const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, rx);
    grad.addColorStop(0, innerColor);
    grad.addColorStop(0.52, midColor);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = midColor;
    ctx.beginPath();
    ctx.ellipse(Math.round(cx), Math.round(cy), Math.round(rx * 0.72), Math.round(ry * 0.72), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function renderSceneToCanvas(ctx, state){
  if(!ctx || !state) return;
  const w = state.width;
  const h = state.height;
  ctx.clearRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = false;

  // 1) Frosted winter-glass inner rim glow + crystalline 1px pixel frost fractures
  ctx.save();
  const topFrost = ctx.createLinearGradient(0, 0, 0, Math.round(h * 0.34));
  topFrost.addColorStop(0, 'rgba(186, 230, 253, 0.38)');
  topFrost.addColorStop(0.45, 'rgba(125, 211, 252, 0.12)');
  topFrost.addColorStop(1, 'rgba(125, 211, 252, 0)');
  ctx.fillStyle = topFrost;
  ctx.fillRect(0, 0, w, Math.round(h * 0.34));

  const bottomFrost = ctx.createLinearGradient(0, Math.round(h * 0.72), 0, h);
  bottomFrost.addColorStop(0, 'rgba(14, 116, 144, 0)');
  bottomFrost.addColorStop(0.7, 'rgba(56, 189, 248, 0.14)');
  bottomFrost.addColorStop(1, 'rgba(186, 230, 253, 0.34)');
  ctx.fillStyle = bottomFrost;
  ctx.fillRect(0, Math.round(h * 0.72), w, Math.round(h * 0.28));

  const frostBright = 'rgba(224, 242, 254, 0.65)';
  const frostFaint = 'rgba(148, 197, 233, 0.36)';
  drawPixelLine(ctx, w - 54, 1, w - 34, 11, frostBright, 1);
  drawPixelLine(ctx, w - 34, 11, w - 12, 22, frostBright, 1);
  drawPixelLine(ctx, w - 12, 22, w - 1, 29, frostFaint, 1);
  drawPixelLine(ctx, w - 34, 11, w - 24, 21, frostFaint, 1);
  drawPixelLine(ctx, w - 19, 2, w - 8, 14, frostBright, 1);
  drawPixelLine(ctx, 2, Math.round(h * 0.60), 34, Math.round(h * 0.58), frostBright, 1);
  drawPixelLine(ctx, 34, Math.round(h * 0.58), 40, Math.round(h * 0.67), frostFaint, 1);
  drawPixelLine(ctx, Math.round(w * 0.27), Math.round(h * 0.66), Math.round(w * 0.34), h - 2, frostBright, 1);
  drawPixelLine(ctx, Math.round(w * 0.31), Math.round(h * 0.79), Math.round(w * 0.28), h - 3, frostFaint, 1);
  ctx.restore();

  // 2) Crisp miniature 22kV overhead catenary wire & pole silhouettes
  const poleLeftX = 22;
  const poleRightX = w - 34;
  const wireTopY = Math.round(h * 0.19);
  const wireSagY = Math.round(h * 0.27);

  ctx.save();
  ctx.fillStyle = 'rgba(148, 163, 184, 0.26)';
  ctx.fillRect(poleLeftX - 1, wireTopY - 3, 2, h - wireTopY - 8);
  ctx.fillRect(poleLeftX - 8, wireTopY, 16, 1);
  ctx.fillRect(poleRightX - 1, wireTopY - 3, 2, h - wireTopY - 8);
  ctx.fillRect(poleRightX - 8, wireTopY, 16, 1);

  ctx.fillStyle = 'rgba(125, 211, 252, 0.52)';
  ctx.fillRect(poleLeftX - 6, wireTopY - 2, 2, 2);
  ctx.fillRect(poleLeftX + 5, wireTopY - 2, 2, 2);
  ctx.fillRect(poleRightX - 6, wireTopY - 2, 2, 2);
  ctx.fillRect(poleRightX + 5, wireTopY - 2, 2, 2);

  ctx.strokeStyle = 'rgba(186, 230, 253, 0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(poleLeftX - 5, wireTopY - 1);
  ctx.quadraticCurveTo(w * 0.5, wireSagY, poleRightX - 5, wireTopY - 1);
  ctx.moveTo(poleLeftX + 6, wireTopY - 1);
  ctx.quadraticCurveTo(w * 0.5, wireSagY + 4, poleRightX + 6, wireTopY - 1);
  ctx.stroke();

  const pulseT = (state.time * 0.24) % 1;
  const invT = 1 - pulseT;
  const pulseX = invT * invT * (poleLeftX + 6) + 2 * invT * pulseT * (w * 0.5) + pulseT * pulseT * (poleRightX + 6);
  const pulseY = invT * invT * (wireTopY - 1) + 2 * invT * pulseT * (wireSagY + 4) + pulseT * pulseT * (wireTopY - 1);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(Math.round(pulseX), Math.round(pulseY), 2, 2);
  ctx.restore();

  // 3) Isometric Field Diorama: Ground Shadow Island + Warm Tent Light Pool + Cyan Energy Portal + Isometric Tent & Crate
  const dio = state.diorama || {
    tentX: Math.round(w * 0.61),
    tentY: state.groundY - 3,
    portalX: Math.round(w * 0.51),
    portalY: state.groundY + 4,
    crateX: Math.round(w * 0.90),
    crateY: state.groundY + 2
  };
  const flicker = 0.93 + Math.sin(state.time * 6.5) * 0.07;

  // Ground contrast island beneath diorama so miniature pixels pop cleanly over frosted blurred prompt
  drawSoftLightPool(
    ctx,
    dio.tentX - 6,
    dio.tentY + 2,
    56,
    18,
    'rgba(7, 18, 36, 0.55)',
    'rgba(7, 18, 36, 0.22)'
  );
  // Warm golden-amber lantern ground illumination pool
  drawSoftLightPool(
    ctx,
    dio.tentX - 5,
    dio.tentY + 2,
    34 * flicker,
    13 * flicker,
    'rgba(251, 191, 36, 0.48)',
    'rgba(217, 119, 6, 0.20)'
  );
  // Cool bioluminescent cyan glow around the energy portal
  drawSoftLightPool(
    ctx,
    dio.portalX,
    dio.portalY,
    18,
    9,
    'rgba(56, 189, 248, 0.50)',
    'rgba(14, 165, 233, 0.16)'
  );

  ctx.save();
  ctx.fillStyle = 'rgba(2, 6, 23, 0.46)';
  ctx.beginPath();
  ctx.ellipse(dio.tentX, dio.tentY + 1, 14, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  drawPixelMatrix(ctx, ISO_TENT_SPRITE, dio.tentX - 13, dio.tentY - 17, 1, false);

  // Tiny warm pixel lantern beacon outside tent doorway
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(dio.tentX - 15, dio.tentY - 5, 4, 5);
  ctx.fillStyle = (Math.floor(state.time * 5) % 2 === 0) ? '#fef08a' : '#fbbf24';
  ctx.fillRect(dio.tentX - 14, dio.tentY - 4, 2, 3);

  // Isometric timber/supply crate tucked neatly on right snowbank
  drawPixelMatrix(ctx, ISO_CRATE_SPRITE, dio.crateX - 7, dio.crateY - 7, 1, false);

  // Isometric glowing blue ice/energy portal in foreground-left of camp
  const portalFrame = ISO_PORTAL_FRAMES[Math.floor(state.time * 3.2) % ISO_PORTAL_FRAMES.length];
  drawPixelMatrix(ctx, portalFrame, dio.portalX - 8, dio.portalY - 5, 1, false);

  // 4) Ambient 1px/2px frost & spark particles
  for(const p of state.particles){
    if(p.type === 'spark'){
      ctx.fillStyle = `rgba(253, 224, 71, ${(p.alpha * 0.92).toFixed(2)})`;
    } else if(p.type === 'cyan'){
      ctx.fillStyle = `rgba(125, 211, 252, ${(p.alpha * 0.90).toFixed(2)})`;
    } else {
      ctx.fillStyle = `rgba(224, 242, 254, ${p.alpha.toFixed(2)})`;
    }
    ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
  }

  // 5) High-definition 1px micro-pixel isometric characters (22x26 with selective 1px contours)
  const px = 1;
  const sortedActors = state.actors.slice().sort((a, b) => a.y - b.y);
  for(const actor of sortedActors){
    const matrix = actor.kind === 'lineman'
      ? (actor.inspectTimer > 0 ? LINEMAN_FRAMES[2] : LINEMAN_FRAMES[Math.floor(actor.phase) % 2])
      : NONG_PR_FRAMES[Math.floor(actor.phase) % 2];
    const spriteW = matrix[0].length * px;
    const spriteH = matrix.length * px;
    const drawX = Math.round(actor.x - spriteW / 2);
    const drawY = Math.round(actor.y - spriteH + actor.hopY);

    const shadowScale = Math.max(0.55, 1 + actor.hopY / 42);
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.54)';
    ctx.beginPath();
    ctx.ellipse(
      Math.round(actor.x),
      Math.round(actor.y),
      Math.round(8 * shadowScale),
      Math.round(2.6 * shadowScale),
      0, 0, Math.PI * 2
    );
    ctx.fill();
    ctx.restore();

    if(actor.hasKite){
      const handX = actor.x + (actor.dir >= 0 ? 7 : -7);
      const handY = drawY + 18;
      const swayX = Math.sin(state.time * 2.4 + (actor.id === 'nong_pr' ? 0 : 1.5)) * 6;
      const swayY = Math.cos(state.time * 3.1 + (actor.id === 'nong_pr' ? 0.6 : 2.1)) * 3;
      const kiteX = Math.max(18, Math.min(w - 26, Math.round(actor.x - 32 + swayX)));
      const kiteY = Math.max(3, Math.round(h * 0.08 + swayY));

      drawPixelLine(
        ctx,
        handX,
        handY,
        kiteX + 6,
        kiteY + 9,
        'rgba(226, 232, 240, 0.78)',
        1
      );
      const kiteFrame = KITE_FRAMES[Math.floor(state.time * 4.5) % KITE_FRAMES.length];
      drawPixelMatrix(ctx, kiteFrame, kiteX, kiteY, 1, false);
    }

    const flipX = actor.dir < 0;
    drawPixelMatrix(ctx, matrix, drawX, drawY, px, flipX);

    if(actor.kind === 'lineman' && actor.inspectTimer > 0){
      const tipX = Math.round(actor.x + (flipX ? -8 : 8));
      const tipY = Math.round(drawY);
      const flash = Math.floor(state.time * 16) % 2 === 0;
      ctx.fillStyle = flash ? '#ffffff' : '#38bdf8';
      ctx.fillRect(tipX, tipY, 1, 1);
      ctx.fillStyle = flash ? '#fde047' : '#7dd3fc';
      ctx.fillRect(tipX - 2, tipY, 1, 1);
      ctx.fillRect(tipX + 2, tipY, 1, 1);
      ctx.fillRect(tipX, tipY - 2, 1, 1);
      ctx.fillRect(tipX, tipY + 2, 1, 1);
    }
  }

  // 6) Crisp 1px/2px interactive tap & inspection burst sparks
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

  if(canvasEl.style){
    canvasEl.style.imageRendering = 'pixelated';
  }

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
    const dpr = resolveCrispDevicePixelRatio(typeof window !== 'undefined' ? window.devicePixelRatio : 1);
    const targetW = Math.round(cssW * dpr);
    const targetH = Math.round(cssH * dpr);
    if(canvasEl.width !== targetW || canvasEl.height !== targetH){
      canvasEl.width = targetW;
      canvasEl.height = targetH;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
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
  PALETTE,
  LINEMAN_FRAMES,
  NONG_PR_FRAMES,
  KITE_FRAMES,
  ISO_TENT_SPRITE,
  ISO_CRATE_SPRITE,
  ISO_PORTAL_FRAMES,
  resolveCrispDevicePixelRatio,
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
