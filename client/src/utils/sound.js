const sounds = {
  correct: new Audio('/sounds/correct.mp3'),
  start: new Audio('/sounds/start.mp3'),
  timer: new Audio('/sounds/timer.mp3'),
  draw: new Audio('/sounds/draw.mp3'),
  brush: new Audio('/sounds/brush-change.mp3'),
  select: new Audio('/sounds/word-select.mp3')
};

// Set default volumes
sounds.correct.volume = 1.0;
sounds.start.volume = 0.8;
sounds.timer.volume = 0.6;
sounds.draw.volume = 0.3;
sounds.brush.volume = 0.7;
sounds.select.volume = 0.8;

export const playSound = (soundName) => {
  if (sounds[soundName]) {
    sounds[soundName].currentTime = 0;
    sounds[soundName].play().catch(e => {
      console.log("Sound play prevented:", e);
    });
  }
};

export const stopSound = (soundName) => {
  if (sounds[soundName]) {
    sounds[soundName].pause();
    sounds[soundName].currentTime = 0;
  }
};

// Unlock audio on first user interaction
document.addEventListener('click', unlockAudio);
document.addEventListener('touchstart', unlockAudio);

function unlockAudio() {
  const context = new (window.AudioContext || window.webkitAudioContext)();
  const buffer = context.createBuffer(1, 1, 22050);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
  
  // Remove event listeners after first interaction
  document.removeEventListener('click', unlockAudio);
  document.removeEventListener('touchstart', unlockAudio);
}