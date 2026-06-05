// Shared state — set by app.js, read here
let oscillatorType = 'triangle';
let soundMode = 'tone';
// Each entry is a fraction of one beat; the pattern cycles per beat
let subSteps = [1];
let subStepIndex = 0;

// Persistent audio graph — all nodes created once in initAudio()
// Each mode has a beat voice (downbeat) and a sub voice (subdivision ticks)
// so their gain envelopes never cancel each other.
let audioContext, analyser;

let beatOsc, beatGain;                              // tone — downbeat
let subOsc, subGain;                                // tone — subdivision

let beatKickOsc, beatKickGain;                      // kick — downbeat (pitch sweep)
let beatKickBodyOsc, beatKickBodyGain;              // kick — downbeat low body layer
let subKickOsc, subKickGain;                        // kick — subdivision (sweep only)

let noiseSource;                                    // hihat — shared looping noise
let beatNoiseFilter, beatNoiseGain;                 // hihat — downbeat
let subNoiseFilter, subNoiseGain;                   // hihat — subdivision

// Scheduler state
let running = false;
let nextClickTime = 0;
let beatSkipped = false;
let schedulerTimer;

function makeOsc(type) {
  const osc = audioContext.createOscillator();
  osc.type = type;
  return osc;
}

function makeGain(value = 0) {
  const g = audioContext.createGain();
  g.gain.value = value;
  return g;
}

function initAudio() {
  audioContext = new AudioContext();
  analyser = audioContext.createAnalyser();
  analyser.fftSize = 2048;
  analyser.connect(audioContext.destination);

  // Tone voices
  beatOsc = makeOsc('triangle');
  beatGain = makeGain();
  beatOsc.connect(beatGain);
  beatGain.connect(analyser);
  beatOsc.start();

  subOsc = makeOsc('triangle');
  subGain = makeGain();
  subOsc.connect(subGain);
  subGain.connect(analyser);
  subOsc.start();

  // Kick voices
  beatKickOsc = makeOsc('sine');
  beatKickGain = makeGain();
  beatKickOsc.connect(beatKickGain);
  beatKickGain.connect(analyser);
  beatKickOsc.start();

  beatKickBodyOsc = makeOsc('sine');
  beatKickBodyGain = makeGain();
  beatKickBodyOsc.connect(beatKickBodyGain);
  beatKickBodyGain.connect(analyser);
  beatKickBodyOsc.start();

  subKickOsc = makeOsc('sine');
  subKickGain = makeGain();
  subKickOsc.connect(subKickGain);
  subKickGain.connect(analyser);
  subKickOsc.start();

  // Hihat voices — one looping noise source split into two filter+gain chains
  const frameCount = Math.floor(audioContext.sampleRate * 0.25);
  const noiseBuf = audioContext.createBuffer(1, frameCount, audioContext.sampleRate);
  const data = noiseBuf.getChannelData(0);
  for (let i = 0; i < frameCount; i++) data[i] = Math.random() * 2 - 1;

  noiseSource = audioContext.createBufferSource();
  noiseSource.buffer = noiseBuf;
  noiseSource.loop = true;

  beatNoiseFilter = audioContext.createBiquadFilter();
  beatNoiseFilter.type = 'highpass';
  beatNoiseGain = makeGain();
  noiseSource.connect(beatNoiseFilter);
  beatNoiseFilter.connect(beatNoiseGain);
  beatNoiseGain.connect(analyser);

  subNoiseFilter = audioContext.createBiquadFilter();
  subNoiseFilter.type = 'highpass';
  subNoiseGain = makeGain();
  noiseSource.connect(subNoiseFilter);
  subNoiseFilter.connect(subNoiseGain);
  subNoiseGain.connect(analyser);

  noiseSource.start();
}

function val(id, fallback) {
  const v = document.getElementById(id).value;
  return v !== '' ? Number(v) : fallback;
}

function rampGain(gainNode, vol, time, len) {
  const g = gainNode.gain;
  if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(time);
  else g.cancelScheduledValues(time);
  g.setValueAtTime(vol, time);
  g.exponentialRampToValueAtTime(0.0001, time + len);
}

function click(time, isDownbeat) {
  const chance = val('chance', 0) / 100;
  if (isDownbeat) beatSkipped = Math.random() < chance;
  if (beatSkipped) return;

  const len   = val('length', 20) / 1000;
  const pitch = val('pitch', 1100);
  const vol   = val('volume', 35) / 100 * (isDownbeat ? 1 : 0.5);

  if (soundMode === 'tone') {
    const osc  = isDownbeat ? beatOsc  : subOsc;
    const gain = isDownbeat ? beatGain : subGain;
    osc.type = oscillatorType;
    osc.frequency.value = pitch;
    rampGain(gain, vol, time, len);

  } else if (soundMode === 'kick') {
    const endPitch = Math.max(28, pitch * 0.26);

    if (isDownbeat) {
      beatKickOsc.type = oscillatorType;
      beatKickOsc.frequency.cancelScheduledValues(time);
      beatKickOsc.frequency.setValueAtTime(pitch, time);
      beatKickOsc.frequency.exponentialRampToValueAtTime(endPitch, time + len);
      rampGain(beatKickGain, vol, time, len);

      beatKickBodyOsc.frequency.cancelScheduledValues(time);
      beatKickBodyOsc.frequency.setValueAtTime(Math.max(38, pitch * 0.55), time);
      rampGain(beatKickBodyGain, vol * 0.45, time, len * 1.25);
    } else {
      subKickOsc.type = oscillatorType;
      subKickOsc.frequency.cancelScheduledValues(time);
      subKickOsc.frequency.setValueAtTime(pitch, time);
      subKickOsc.frequency.exponentialRampToValueAtTime(endPitch, time + len);
      rampGain(subKickGain, vol, time, len);
    }

  } else if (soundMode === 'hihat') {
    const filter = isDownbeat ? beatNoiseFilter : subNoiseFilter;
    const gain   = isDownbeat ? beatNoiseGain   : subNoiseGain;
    const cutoff = Math.max(2500, pitch * 1.7);
    filter.frequency.setValueAtTime(cutoff, time);
    filter.Q.setValueAtTime(0.8, time);
    rampGain(gain, vol, time, len);
  }
}

function scheduler() {
  const secondsPerBeat = 60 / (Number(document.getElementById('tempo').value) || 100);

  while (nextClickTime < audioContext.currentTime + 0.1) {
    click(nextClickTime, subStepIndex === 0);
    nextClickTime += secondsPerBeat * subSteps[subStepIndex];
    subStepIndex = (subStepIndex + 1) % subSteps.length;
  }
}

function start() {
  if (!audioContext) initAudio();
  nextClickTime = audioContext.currentTime;
  subStepIndex = 0;
  running = true;
  document.getElementById('toggle').textContent = 'Stop';
  scheduler();
  schedulerTimer = setInterval(scheduler, 25);
}

function stop() {
  clearInterval(schedulerTimer);
  running = false;
  document.getElementById('toggle').textContent = 'Start';
}
