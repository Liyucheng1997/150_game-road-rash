// 键盘 / 手柄 / 触屏 统一输入。每帧 poll() 产生本帧状态与按下/松开事件。

const KEYMAP = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  nitro: ['ShiftLeft', 'ShiftRight'],
  attack: ['Space', 'KeyJ'],
  kick: ['KeyX', 'KeyK'],
  rage: ['KeyQ', 'KeyF'],
};

export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set();
    this.released = new Set();
    this.touch = { left: false, right: false, up: false, down: false, nitro: false, attack: false, kick: false, rage: false };
    this.touchPrev = { ...this.touch };
    this.padPrev = {};
    this.listeners = [];
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && !isField(e.target)) e.preventDefault();
      if (!e.repeat) {
        this.pressed.add(e.code);
        for (const fn of this.listeners) fn(e.code, e);
      }
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.released.add(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      for (const k of Object.keys(this.touch)) this.touch[k] = false;
    });
  }

  onKey(fn) {
    this.listeners.push(fn);
  }

  any(action, set = this.keys) {
    return KEYMAP[action].some((k) => set.has(k));
  }

  poll() {
    const s = {
      steer: 0, throttle: 0, brake: 0, nitro: false,
      attackHeld: false, attackDown: false, attackUp: false, kickDown: false, kickHeld: false, rageDown: false,
      pauseDown: false, cameraDown: false,
    };
    const up = this.any('up') || this.touch.up;
    const down = this.any('down') || this.touch.down;
    s.steer = (this.any('right') || this.touch.right ? 1 : 0) - (this.any('left') || this.touch.left ? 1 : 0);
    s.throttle = up ? 1 : 0;
    s.brake = down ? 1 : 0;
    s.nitro = this.any('nitro') || this.touch.nitro;
    s.attackHeld = this.any('attack') || this.touch.attack;
    s.attackDown = this.any('attack', this.pressed) || (this.touch.attack && !this.touchPrev.attack);
    s.attackUp = this.any('attack', this.released) || (!this.touch.attack && this.touchPrev.attack);
    s.kickDown = this.any('kick', this.pressed) || (this.touch.kick && !this.touchPrev.kick);

    s.kickHeld = this.any('kick') || this.touch.kick;
    s.rageDown = this.any('rage', this.pressed) || (this.touch.rage && !this.touchPrev.rage);

    // 手柄
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad) continue;
      const b = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
      const v = (i) => (pad.buttons[i] ? pad.buttons[i].value : 0);
      const ax = pad.axes[0] || 0;
      if (Math.abs(ax) > 0.15) s.steer = Math.max(-1, Math.min(1, ax * 1.15));
      if (b(14)) s.steer = -1;
      if (b(15)) s.steer = 1;
      s.throttle = Math.max(s.throttle, v(7), b(0) ? 1 : 0);
      s.brake = Math.max(s.brake, v(6), b(13) ? 1 : 0);
      s.nitro = s.nitro || b(5);
      const prev = this.padPrev;
      const atk = b(2);
      s.attackHeld = s.attackHeld || atk;
      if (atk && !prev.atk) s.attackDown = true;
      if (!atk && prev.atk) s.attackUp = true;
      if (b(1) && !prev.kick) s.kickDown = true;
      s.kickHeld = s.kickHeld || b(1);
      if (b(4) && !prev.rage) s.rageDown = true;
      if (b(9) && !prev.start) s.pauseDown = true;
      if (b(3) && !prev.cam) s.cameraDown = true;
      this.padPrev = { atk, kick: b(1), start: b(9), cam: b(3), rage: b(4) };
      break;
    }
    this.pressed.clear();
    this.released.clear();
    this.touchPrev = { ...this.touch };
    return s;
  }
}

function isField(el) {
  return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
}
