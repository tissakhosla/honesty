const PRESETS = {
  metronome: { length: 20,  pitch: 1100, volume: 35, type: 'triangle', mode: 'tone'  },
  kick:      { length: 180, pitch: 105,  volume: 82, type: 'sine',     mode: 'kick'  },
  hihat:     { length: 300, pitch: 1700, volume: 30, type: 'square',   mode: 'hihat' },
};

// --- Visualizer ---

const vizCanvas = document.getElementById('viz');
const vizCtx = vizCanvas.getContext('2d');

function resizeViz() {
  const dpr = window.devicePixelRatio || 1;
  const rect = vizCanvas.getBoundingClientRect();
  vizCanvas.width = Math.round(rect.width * dpr);
  vizCanvas.height = Math.round(rect.height * dpr);
  vizCtx.scale(dpr, dpr);
}

let vizRafId = 0;
let vizBuf = null;

function drawViz() {
  vizRafId = requestAnimationFrame(drawViz);
  const dpr = window.devicePixelRatio || 1;
  const w = vizCanvas.width / dpr;
  const h = vizCanvas.height / dpr;
  const lineColor = document.body.classList.contains('light') ? 'rgb(0,120,140)' : '#eeeeee';

  vizCtx.clearRect(0, 0, w, h);

  if (!analyser) {
    vizCtx.beginPath();
    vizCtx.strokeStyle = lineColor;
    vizCtx.lineWidth = 1.5;
    vizCtx.globalAlpha = 0.3;
    vizCtx.moveTo(0, h / 2);
    vizCtx.lineTo(w, h / 2);
    vizCtx.stroke();
    vizCtx.globalAlpha = 1;
    return;
  }

  if (!vizBuf) vizBuf = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteTimeDomainData(vizBuf);

  vizCtx.beginPath();
  vizCtx.strokeStyle = lineColor;
  vizCtx.lineWidth = 1.5;
  const sliceW = w / vizBuf.length;
  vizBuf.forEach((sample, i) => {
    const y = (sample / 128) * (h / 2);
    i === 0 ? vizCtx.moveTo(0, y) : vizCtx.lineTo(i * sliceW, y);
  });
  vizCtx.stroke();
}

resizeViz();
window.addEventListener('resize', resizeViz);
drawViz();

// --- Button helpers ---

function setActive(selector, matchFn) {
  document.querySelectorAll(selector).forEach(b => b.classList.toggle('active', matchFn(b)));
}

// --- Presets ---

function applyPreset(name) {
  const p = PRESETS[name];
  if (!p) return;
  document.getElementById('length').value = p.length;
  document.getElementById('pitch').value = p.pitch;
  document.getElementById('volume').value = p.volume;
  oscillatorType = p.type;
  soundMode = p.mode;
  setActive('[data-type]', b => b.dataset.type === p.type);
  setActive('[data-preset]', b => b.dataset.preset === name);
}

// --- Event listeners ---

document.getElementById('toggle').addEventListener('click', () => {
  running ? stop() : start();
});

document.getElementById('tempo').addEventListener('input', () => {
  if (running) nextClickTime = audioContext.currentTime;
});

document.querySelectorAll('[data-preset]').forEach(btn => {
  btn.addEventListener('click', () => applyPreset(btn.dataset.preset));
});

document.querySelectorAll('[data-type]').forEach(btn => {
  btn.addEventListener('click', () => {
    oscillatorType = btn.dataset.type;
    soundMode = 'tone';
    setActive('[data-type]', b => b === btn);
    setActive('[data-preset]', () => false);
  });
});

const SUB_PATTERNS = {
  '1':       [1],
  '2':       [1/2, 1/2],
  'shuffle': [2/3, 1/3],
  '3':       [1/3, 1/3, 1/3],
  '4':       [1/4, 1/4, 1/4, 1/4],
};

document.querySelectorAll('[data-sub]').forEach(btn => {
  btn.addEventListener('click', () => {
    subSteps = SUB_PATTERNS[btn.dataset.sub] || [1];
    subStepIndex = 0;
    setActive('[data-sub]', b => b === btn);
  });
});

// --- Theme ---

const themeBtn = document.getElementById('theme-btn');

themeBtn.addEventListener('click', () => {
  const light = document.body.classList.toggle('light');
  themeBtn.textContent = light ? 'dark' : 'light';
  localStorage.setItem('theme', light ? 'light' : 'dark');
});

if (localStorage.getItem('theme') === 'light') {
  document.body.classList.add('light');
  themeBtn.textContent = 'dark';
}
