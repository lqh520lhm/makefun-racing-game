// input.js — keyboard (arrows / WASD, Space handbrake, P pause, R restart,
// Enter to start) plus the title screen's click-to-start. One job: turn
// key events into a plain input state the physics reads every frame.

export function makeInput() {
  return {
    up: false, down: false, left: false, right: false,
    handbrake: false,
    paused: false,
    restart: false,
    confirm: false, // Enter / click: start the race from the title screen
  };
}

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'handbrake',
};

export function bindInput(input, onConfirm) {
  const down = (e) => {
    if (e.code === 'Enter') { input.confirm = true; if (onConfirm) onConfirm(); return; }
    if (e.code === 'KeyP') { input.paused = !input.paused; return; }
    if (e.code === 'KeyR') { input.restart = true; return; }
    const field = KEYMAP[e.code];
    if (field) { input[field] = true; e.preventDefault(); }
  };
  const up = (e) => {
    const field = KEYMAP[e.code];
    if (field) input[field] = false;
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', () => {
    input.up = input.down = input.left = input.right = input.handbrake = false;
  });
  return () => {
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
  };
}
