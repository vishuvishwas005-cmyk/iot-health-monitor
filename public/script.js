// Global State Variables
let audioCtx = null;
let sirenOscillator = null;
let sirenLFO = null;
let sirenGain = null;
let isAudioEnabled = false;
let isSirenPlaying = false;

const pollInterval = 1000; // Poll every 1 second
const maxLogs = 30; // Maximum number of log lines to keep in the UI window

// UI Elements
const irValueEl = document.getElementById('ir-value');
const irCardEl = document.getElementById('ir-card');
const irProgressEl = document.getElementById('ir-progress');
const sosBoxEl = document.getElementById('sos-status-box');
const sosEmojiEl = document.getElementById('sos-emoji');
const sosTextEl = document.getElementById('sos-text');
const sosSubtextEl = document.getElementById('sos-subtext');
const audioToggleBtn = document.getElementById('audio-toggle-btn');
const logWindowEl = document.getElementById('log-window');

// 1. Web Audio API Siren Generator
// Synthesizes a real-time siren wave to prevent reliance on slow external MP3 files.
function initAudio() {
  if (audioCtx) return;
  
  // Create audio context (compatible with various browsers)
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  audioCtx = new AudioContextClass();
}

function startSiren() {
  if (!audioCtx) initAudio();
  if (isSirenPlaying || !isAudioEnabled) return;
  
  try {
    // If the audio context is suspended (browser security), resume it
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }

    // Create a carrier oscillator (the main sound)
    sirenOscillator = audioCtx.createOscillator();
    sirenOscillator.type = 'triangle'; // Smooth, alarming sound
    sirenOscillator.frequency.value = 700; // Base frequency (Hz)

    // Create an LFO (Low Frequency Oscillator) to modulate frequency (wail effect)
    sirenLFO = audioCtx.createOscillator();
    sirenLFO.type = 'sine';
    sirenLFO.frequency.value = 2; // Speed of the wail (2 Hz = 2 sweeps per second)

    // LFO modulation depth
    const lfoGain = audioCtx.createGain();
    lfoGain.gain.value = 250; // Frequency variation range (+/- 250Hz)

    // Connect LFO -> LFO Depth -> Carrier Frequency
    sirenLFO.connect(lfoGain);
    lfoGain.connect(sirenOscillator.frequency);

    // Create gain node for volume control
    sirenGain = audioCtx.createGain();
    sirenGain.gain.setValueAtTime(0, audioCtx.currentTime);
    // Fade in volume to prevent sharp clicking noise
    sirenGain.gain.linearRampToValueAtTime(0.3, audioCtx.currentTime + 0.1);

    // Connect Carrier -> Gain -> Destination (Speakers)
    sirenOscillator.connect(sirenGain);
    sirenGain.connect(audioCtx.destination);

    // Start oscillators
    sirenOscillator.start();
    sirenLFO.start();
    
    isSirenPlaying = true;
  } catch (error) {
    console.error('Failed to play synthesized siren:', error);
  }
}

function stopSiren() {
  if (!isSirenPlaying) return;
  
  try {
    const fadeTime = 0.1;
    if (sirenGain && audioCtx) {
      sirenGain.gain.setValueAtTime(sirenGain.gain.value, audioCtx.currentTime);
      sirenGain.gain.linearRampToValueAtTime(0, audioCtx.currentTime + fadeTime);
    }
    
    setTimeout(() => {
      if (sirenOscillator) {
        sirenOscillator.stop();
        sirenOscillator.disconnect();
        sirenOscillator = null;
      }
      if (sirenLFO) {
        sirenLFO.stop();
        sirenLFO.disconnect();
        sirenLFO = null;
      }
      if (sirenGain) {
        sirenGain.disconnect();
        sirenGain = null;
      }
      isSirenPlaying = false;
    }, fadeTime * 1000);
  } catch (error) {
    console.error('Failed to stop siren clean:', error);
    isSirenPlaying = false;
  }
}

// Enable/Disable Audio Trigger
audioToggleBtn.addEventListener('click', () => {
  initAudio();
  
  isAudioEnabled = !isAudioEnabled;
  if (isAudioEnabled) {
    audioToggleBtn.textContent = 'Disable Siren Audio';
    audioToggleBtn.classList.add('active');
    addLogEntry('System', '🔊 Siren audio output enabled. Ready to sound alert.', 'system');
    
    // Resume context if suspended
    if (audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
    
    // If SOS state is already active, start sound immediately
    if (document.body.classList.contains('sos-active')) {
      startSiren();
    }
  } else {
    audioToggleBtn.textContent = 'Enable Siren Audio';
    audioToggleBtn.classList.remove('active');
    addLogEntry('System', '🔇 Siren audio output muted.', 'system');
    stopSiren();
  }
});

// 2. Logging Stream UI Function
function addLogEntry(type, message, statusClass = 'system') {
  const timestamp = new Date().toLocaleTimeString();
  const entry = document.createElement('div');
  entry.className = `log-entry ${statusClass}`;
  entry.innerHTML = `[${timestamp}] <strong>[${type.toUpperCase()}]</strong> ${message}`;
  
  logWindowEl.appendChild(entry);
  
  // Auto scroll to bottom
  logWindowEl.scrollTop = logWindowEl.scrollHeight;
  
  // Limit total logs shown in DOM
  while (logWindowEl.children.length > maxLogs) {
    logWindowEl.removeChild(logWindowEl.firstChild);
  }
}

// 3. UI Telemetry Updates
function updateDashboardUI(data) {
  const ir = Number(data.ir || 0);
  const sos = Boolean(data.sos);

  // Update IR Telemetry
  irValueEl.textContent = ir.toLocaleString();
  
  // Calculate a mock percentage for progress bar (max range assumed 100,000 for standard MAX30102 IR values)
  const maxExpectedIr = 100000;
  const progressPercent = Math.min((ir / maxExpectedIr) * 100, 100);
  irProgressEl.style.width = `${progressPercent}%`;

  // Trigger heart icon flash animation during data updates
  irCardEl.classList.add('updating');
  setTimeout(() => {
    irCardEl.classList.remove('updating');
  }, 300);

  // Update SOS Status Card
  if (sos) {
    // SOS triggered!
    document.body.classList.add('sos-active');
    
    sosBoxEl.className = 'status-box alert';
    sosEmojiEl.textContent = '🚨';
    sosTextEl.textContent = 'ALERT ACTIVE';
    sosSubtextEl.textContent = 'SOS EMERGENCY button pressed on remote ESP32!';
    
    startSiren();
  } else {
    // System safe
    document.body.classList.remove('sos-active');
    
    sosBoxEl.className = 'status-box safe';
    sosEmojiEl.textContent = '✅';
    sosTextEl.textContent = 'SYSTEM SAFE';
    sosSubtextEl.textContent = 'No emergencies reported.';
    
    stopSiren();
  }
}

// 4. API Polling Function
async function fetchTelemetry() {
  try {
    const response = await fetch('/api/iot/data');
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const data = await response.json();
    
    // Update Dashboard Interface
    updateDashboardUI(data);
    
    // Log data entry
    const sosStatus = data.sos ? '🚨 SOS' : '✅ SAFE';
    addLogEntry('API', `Fetched -> IR: ${data.ir} | SOS: ${sosStatus}`, data.sos ? 'danger' : 'success');
  } catch (error) {
    console.error('Fetch error:', error);
    addLogEntry('Error', `Failed to poll server: ${error.message}`, 'danger');
    
    // Display connection status disconnected
    const connStatus = document.getElementById('connection-status');
    connStatus.className = 'badge status-badge';
    connStatus.style.backgroundColor = 'rgba(239, 68, 68, 0.1)';
    connStatus.style.color = '#ef4444';
    connStatus.innerHTML = '<span class="status-dot" style="background-color: #ef4444;"></span> Connection Error';
  }
}

// 5. Simulation Helper (POST Request to Server)
async function simulateTelemetry(ir, sos) {
  try {
    const payload = { ir, sos };
    const response = await fetch('/api/iot/update', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    
    if (!response.ok) {
      throw new Error(`POST error! status: ${response.status}`);
    }
    
    addLogEntry('Sim', `Injected telemetry -> IR: ${ir}, SOS: ${sos}`, sos ? 'danger' : 'success');
    
    // Instantly poll dashboard to reflect local change immediately
    fetchTelemetry();
  } catch (error) {
    console.error('Simulation POST failed:', error);
    addLogEntry('Error', `Simulation injection failed: ${error.message}`, 'danger');
  }
}

// Start polling loop once DOM content loaded
document.addEventListener('DOMContentLoaded', () => {
  addLogEntry('System', 'Web App Dashboard loaded. Initializing poll sequence...', 'system');
  
  // Initial poll
  fetchTelemetry();
  
  // Set repeating poll interval
  setInterval(fetchTelemetry, pollInterval);
  
  // Request audio context activation on first click anywhere on page to bypass browser policies
  const startAudioOnInteraction = () => {
    initAudio();
    document.removeEventListener('click', startAudioOnInteraction);
  };
  document.addEventListener('click', startAudioOnInteraction);
});
