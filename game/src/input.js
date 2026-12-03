// input.js — keyboard state for the player: drive keys held down, plus a
// one-shot queue for keys that trigger something the moment they land
// (starting the race, restarting after the finish).

const HELD_CODES = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space',
]);

export class Input {
  constructor() {
    this.held = new Set();
    this.pressed = new Set();
    addEventListener('keydown', (e) => {
      if (HELD_CODES.has(e.code)) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.held.add(e.code);
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => this.held.clear());
  }

  get throttle() { return this.held.has('ArrowUp') || this.held.has('KeyW'); }
  get brake() { return this.held.has('ArrowDown') || this.held.has('KeyS'); }
  get drift() { return this.held.has('Space'); }

  get steer() {
    let v = 0;
    if (this.held.has('ArrowLeft') || this.held.has('KeyA')) v -= 1;
    if (this.held.has('ArrowRight') || this.held.has('KeyD')) v += 1;
    return v;
  }

  // True once per physical press of any of the given codes.
  takePress(...codes) {
    for (const c of codes) {
      if (this.pressed.has(c)) {
        this.pressed.clear();
        return true;
      }
    }
    return false;
  }

  endFrame() {
    this.pressed.clear();
  }
}
