export type NavAction = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back';

const DEADZONE = 0.18;
const STICK_RADIUS = 60;
const DOUBLE_TAP_MS = 300;
const DASH_ARM_MS = 260;
/** A press made a moment too early still counts once the action is ready. */
const BUFFER_MS = 160;

/** Player-tunable control options (persisted in the profile). */
export interface ControlOptions {
  /** Analog stick sensitivity, 0.7..1.4. */
  sensitivity: number;
  invertY: boolean;
  autoFire: boolean;
  rumble: boolean;
  /** Steer toward the mouse pointer. */
  mouseSteer: boolean;
}

/**
 * Standard Gamepad API button indices. The four face buttons are named by
 * where they sit in the diamond, since the letters printed on them differ
 * between controller families (Xbox A/B/X/Y, PlayStation, Nintendo, MFi).
 */
const PAD = {
  BOTTOM: 0,
  RIGHT: 1,
  LEFT: 2,
  TOP: 3,
  LB: 4,
  RB: 5,
  LT: 6,
  RT: 7,
  VIEW: 8,
  MENU: 9,
  UP: 12,
  DOWN: 13,
  DPAD_LEFT: 14,
  DPAD_RIGHT: 15,
} as const;

/**
 * Unifies keyboard/mouse, touch (virtual analog stick + floating fire button)
 * and the standard Gamepad API into one normalised control state.
 */
export class InputManager {
  /** Normalised movement in [-1,1]. +y is up. */
  moveX = 0;
  moveY = 0;
  fire = false;
  /** Enables arrow/gamepad navigation events for DOM menus. */
  menuMode = true;
  readonly isTouch: boolean;
  /** Called on every fresh gamepad button press (used to unlock audio). */
  onPadButton: (() => void) | null = null;
  options: ControlOptions = { sensitivity: 1, invertY: false, autoFire: false, rumble: true, mouseSteer: false };
  /** Mouse position in [-1,1] (+y up), once it has moved over the game. */
  readonly pointer = { x: 0, y: 0, active: false };
  /** True while keys, stick or pad are steering this frame. */
  steering = false;

  private secondaryAt = 0;
  private meleeAt = 0;
  private dashAt = 0;
  private pad: Gamepad | null = null;

  private keys = new Set<string>();
  private mouseFire = false;
  private touchFire = false;
  private padFire = false;
  private dashQueued: { x: number; y: number } | null = null;
  private secondaryQueued = false;
  private meleeQueued = false;
  private pauseQueued = false;
  private navQueue: NavAction[] = [];
  private lastDir = { x: 1, y: 0 };

  // Touch stick state.
  private stickId: number | null = null;
  private stickOrigin = { x: 0, y: 0 };
  private stickVec = { x: 0, y: 0 };
  private lastStickTap = 0;
  private dashArmedUntil = 0;
  private fireId: number | null = null;
  private stickBase!: HTMLDivElement;
  private stickKnob!: HTMLDivElement;
  private fireBtn!: HTMLDivElement;
  private altBtn!: HTMLDivElement;
  private altLabel!: HTMLSpanElement;
  private altState = { fill: -1, label: '' };
  private whipBtn!: HTMLDivElement;
  private whipFill = -1;
  private touchLayer!: HTMLDivElement;

  // Gamepad edge detection.
  private padPrev: boolean[] = [];
  private padAxisLatch = { x: 0, y: 0 };
  /** Fire stays off after a flush until the pad's fire buttons are released. */
  private padFireBlocked = false;
  /** True while the player is driving with a gamepad; hides the touch overlay. */
  private padActive = false;
  private padConnected = false;
  private touchWanted = false;

  constructor(private readonly surface: HTMLElement) {
    this.isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.mouseFire = false;
    });
    surface.addEventListener('mousedown', (e) => {
      if (e.button === 0) this.mouseFire = true;
      if (e.button === 2) this.secondaryQueued = true;
      if (e.button === 1) {
        e.preventDefault();
        this.meleeQueued = true;
      }
    });
    surface.addEventListener('mousemove', (e) => {
      const r = surface.getBoundingClientRect();
      this.pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
      this.pointer.y = 1 - ((e.clientY - r.top) / r.height) * 2;
      this.pointer.active = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseFire = false;
    });
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    // Touching the screen hands control back to the on-screen controls.
    window.addEventListener('touchstart', () => this.setPadActive(false), { capture: true, passive: true });
    window.addEventListener('gamepaddisconnected', () => this.setPadActive(false));
    this.buildTouchControls();
  }

  private setPadActive(v: boolean): void {
    if (v === this.padActive) return;
    this.padActive = v;
    this.applyTouchVisibility();
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    const code = e.code;
    if (down) {
      if (!this.keys.has(code)) {
        if (code === 'ShiftLeft' || code === 'ShiftRight') this.queueDashFromMove();
        if (code === 'KeyE' || code === 'KeyX') this.secondaryQueued = true;
        if (code === 'KeyQ' || code === 'KeyF' || code === 'KeyC') this.meleeQueued = true;
        if (code === 'Escape' || code === 'KeyP') this.pauseQueued = true;
        if (this.menuMode) {
          const nav: Record<string, NavAction> = {
            ArrowUp: 'up',
            ArrowDown: 'down',
            ArrowLeft: 'left',
            ArrowRight: 'right',
            KeyW: 'up',
            KeyS: 'down',
            KeyA: 'left',
            KeyD: 'right',
          };
          if (nav[code]) this.navQueue.push(nav[code]);
        }
      }
      this.keys.add(code);
      if (!this.menuMode && (code === 'Space' || code.startsWith('Arrow'))) e.preventDefault();
    } else {
      this.keys.delete(code);
    }
  }

  private queueDashFromMove(): void {
    const kx = this.keyAxisX();
    const ky = this.keyAxisY();
    const x = kx !== 0 || ky !== 0 ? kx : this.lastDir.x;
    const y = kx !== 0 || ky !== 0 ? ky : this.lastDir.y;
    const len = Math.hypot(x, y) || 1;
    this.dashQueued = { x: x / len, y: y / len };
  }

  private keyAxisX(): number {
    const k = this.keys;
    return (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
  }

  private keyAxisY(): number {
    const k = this.keys;
    return (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
  }

  // -------------------------------------------------------------------------
  // Touch: left half = floating virtual analog stick, right = fire button.
  // Double-tap on the stick then push a direction to dash.
  // -------------------------------------------------------------------------
  private buildTouchControls(): void {
    const layer = document.createElement('div');
    layer.className = 'touch-layer';
    layer.innerHTML = `
      <div class="stick-zone"></div>
      <div class="stick-base"><div class="stick-knob"></div></div>
      <div class="fire-btn"><span>FIRE</span></div>
      <div class="alt-btn empty"><span></span></div>
      <div class="alt-btn whip-btn ready"><span>WHIP</span></div>`;
    this.surface.parentElement!.appendChild(layer);
    this.touchLayer = layer;
    this.stickBase = layer.querySelector('.stick-base') as HTMLDivElement;
    this.stickKnob = layer.querySelector('.stick-knob') as HTMLDivElement;
    this.fireBtn = layer.querySelector('.fire-btn') as HTMLDivElement;
    const zone = layer.querySelector('.stick-zone') as HTMLDivElement;

    const opts: AddEventListenerOptions = { passive: false };
    zone.addEventListener('touchstart', (e) => this.onStickStart(e), opts);
    zone.addEventListener('touchmove', (e) => this.onStickMove(e), opts);
    zone.addEventListener('touchend', (e) => this.onStickEnd(e), opts);
    zone.addEventListener('touchcancel', (e) => this.onStickEnd(e), opts);

    this.fireBtn.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        const t = e.changedTouches[0];
        this.fireId = t.identifier;
        this.touchFire = true;
        this.fireBtn.classList.add('active');
      },
      opts,
    );
    const endFire = (e: TouchEvent) => {
      e.preventDefault();
      for (const t of Array.from(e.changedTouches)) {
        if (t.identifier === this.fireId) {
          this.fireId = null;
          this.touchFire = false;
          this.fireBtn.classList.remove('active');
        }
      }
    };
    this.fireBtn.addEventListener('touchend', endFire, opts);
    this.fireBtn.addEventListener('touchcancel', endFire, opts);

    this.whipBtn = layer.querySelector('.whip-btn') as HTMLDivElement;
    this.whipBtn.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        this.meleeQueued = true;
      },
      opts,
    );
    this.altBtn = layer.querySelector('.alt-btn:not(.whip-btn)') as HTMLDivElement;
    this.altLabel = this.altBtn.querySelector('span') as HTMLSpanElement;
    this.altBtn.addEventListener(
      'touchstart',
      (e) => {
        e.preventDefault();
        this.secondaryQueued = true;
      },
      opts,
    );
    this.setTouchVisible(false);
  }

  setTouchVisible(v: boolean): void {
    this.touchWanted = v;
    this.applyTouchVisibility();
  }

  private applyTouchVisibility(): void {
    this.touchLayer.style.display = this.touchWanted && this.isTouch && !this.padActive ? 'block' : 'none';
  }

  /** Secondary button: `fill` 0..1 sweeps round as it recharges; an empty label means nothing equipped. */
  setSecondaryButton(fill: number, label: string): void {
    const f = Math.round(fill * 50) / 50;
    if (f === this.altState.fill && label === this.altState.label) return;
    this.altState = { fill: f, label };
    this.altBtn.style.setProperty('--fill', String(f));
    this.altBtn.classList.toggle('empty', !label);
    this.altBtn.classList.toggle('ready', !!label && f >= 1);
    this.altLabel.textContent = label;
  }

  /** Whip button: `fill` 0..1 sweeps round as the whip recharges. */
  setMeleeButton(fill: number): void {
    const f = Math.round(fill * 50) / 50;
    if (f === this.whipFill) return;
    this.whipFill = f;
    this.whipBtn.style.setProperty('--fill', String(f));
    this.whipBtn.classList.toggle('ready', f >= 1);
  }

  private onStickStart(e: TouchEvent): void {
    e.preventDefault();
    if (this.stickId !== null) return;
    const t = e.changedTouches[0];
    this.stickId = t.identifier;
    this.stickOrigin = { x: t.clientX, y: t.clientY };
    this.stickVec = { x: 0, y: 0 };
    this.stickBase.style.display = 'block';
    this.stickBase.style.transform = `translate(${t.clientX - STICK_RADIUS}px, ${t.clientY - STICK_RADIUS}px)`;
    this.stickKnob.style.transform = 'translate(0px, 0px)';
    const now = performance.now();
    if (now - this.lastStickTap < DOUBLE_TAP_MS) {
      this.dashArmedUntil = now + DASH_ARM_MS;
      this.lastStickTap = 0;
    } else {
      this.lastStickTap = now;
    }
  }

  private onStickMove(e: TouchEvent): void {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier !== this.stickId) continue;
      let dx = t.clientX - this.stickOrigin.x;
      let dy = t.clientY - this.stickOrigin.y;
      const len = Math.hypot(dx, dy);
      if (len > STICK_RADIUS) {
        dx = (dx / len) * STICK_RADIUS;
        dy = (dy / len) * STICK_RADIUS;
      }
      this.stickVec = { x: dx / STICK_RADIUS, y: -dy / STICK_RADIUS };
      this.stickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    }
  }

  private onStickEnd(e: TouchEvent): void {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      if (t.identifier !== this.stickId) continue;
      this.stickId = null;
      this.stickVec = { x: 0, y: 0 };
      this.stickBase.style.display = 'none';
    }
  }

  // -------------------------------------------------------------------------

  /** Poll once per frame before reading state. */
  update(): void {
    let mx = this.keyAxisX();
    let my = this.keyAxisY();
    let padFire = false;

    // Touch stick.
    const invert = this.options.invertY ? -1 : 1;
    if (this.stickId !== null) {
      const v = this.curve(this.stickVec.x, this.stickVec.y);
      mx += v.x;
      my += v.y * invert;
    }
    if (this.dashArmedUntil > 0) {
      const now = performance.now();
      const m = Math.hypot(this.stickVec.x, this.stickVec.y);
      if (m > 0.35) {
        this.dashQueued = { x: this.stickVec.x / m, y: this.stickVec.y / m };
        this.dashArmedUntil = 0;
      } else if (now > this.dashArmedUntil) {
        this.dashQueued = { ...this.lastDir };
        this.dashArmedUntil = 0;
      }
    }

    // Gamepads.
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let connected = false;
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      connected = true;
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;
      const am = Math.hypot(ax, ay);
      const v = this.curve(ax, -ay);
      mx += v.x;
      my += v.y * invert;
      this.pad = pad;
      const b = (i: number) => !!pad.buttons[i]?.pressed;
      const edge = (i: number) => b(i) && !this.padPrev[i];
      if (pad.buttons.some((_, i) => edge(i))) {
        this.setPadActive(true);
        this.onPadButton?.();
      } else if (am > 0.5) {
        this.setPadActive(true);
      }
      if (b(PAD.UP)) my += 1;
      if (b(PAD.DOWN)) my -= 1;
      if (b(PAD.DPAD_LEFT)) mx -= 1;
      if (b(PAD.DPAD_RIGHT)) mx += 1;
      const fireHeld = b(PAD.RT) || b(PAD.BOTTOM) || (pad.buttons[PAD.RT]?.value ?? 0) > 0.3;
      if (!fireHeld) this.padFireBlocked = false;
      padFire = fireHeld && !this.padFireBlocked && !this.menuMode;
      if (edge(PAD.RB) || edge(PAD.LEFT)) this.secondaryQueued = true;
      if (!this.menuMode && (edge(PAD.RIGHT) || edge(PAD.LT) || edge(PAD.TOP))) this.meleeQueued = true;
      if (edge(PAD.LB)) {
        const len = Math.hypot(mx, my);
        this.dashQueued = len > 0.2 ? { x: mx / len, y: my / len } : { ...this.lastDir };
      }
      if (edge(PAD.MENU) || edge(PAD.VIEW)) this.pauseQueued = true;
      if (this.menuMode) {
        if (edge(PAD.UP)) this.navQueue.push('up');
        if (edge(PAD.DOWN)) this.navQueue.push('down');
        if (edge(PAD.DPAD_LEFT)) this.navQueue.push('left');
        if (edge(PAD.DPAD_RIGHT)) this.navQueue.push('right');
        if (edge(PAD.BOTTOM)) this.navQueue.push('confirm');
        if (edge(PAD.RIGHT)) this.navQueue.push('back');
        // Stick-to-nav with latch so one push = one step.
        const sx = Math.abs(ax) > 0.6 ? Math.sign(ax) : 0;
        const sy = Math.abs(ay) > 0.6 ? Math.sign(ay) : 0;
        if (sx !== this.padAxisLatch.x && sx !== 0) this.navQueue.push(sx > 0 ? 'right' : 'left');
        if (sy !== this.padAxisLatch.y && sy !== 0) this.navQueue.push(sy > 0 ? 'down' : 'up');
        this.padAxisLatch = { x: sx, y: sy };
      }
      this.padPrev = pad.buttons.map((x) => x.pressed);
      break;
    }
    if (!connected) this.pad = null;
    if (connected !== this.padConnected) {
      this.padConnected = connected;
      // Menus show the gamepad legend only while a pad is connected.
      document.documentElement.classList.toggle('pad', connected);
      if (!connected) this.padPrev = [];
    }

    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    this.moveX = mx;
    this.moveY = my;
    this.steering = len > 0.02;
    if (len > 0.3) this.lastDir = { x: mx / Math.max(len, 1e-6), y: my / Math.max(len, 1e-6) };
    this.padFire = padFire;
    this.fire = this.keys.has('Space') || this.mouseFire || this.touchFire || this.padFire || (this.options.autoFire && !this.menuMode);
  }

  /** Radial dead zone, then a gentle curve: fine control near centre, full speed at the rim. */
  private curve(x: number, y: number): { x: number; y: number } {
    const m = Math.hypot(x, y);
    if (m <= DEADZONE) return { x: 0, y: 0 };
    const t = Math.min(1, ((m - DEADZONE) / (0.94 - DEADZONE)) * this.options.sensitivity);
    const k = Math.pow(t, 1.35) / m;
    return { x: x * k, y: y * k };
  }

  /** Vibrates the pad (or the phone). Strength 0..1. */
  rumble(strength: number, ms: number): void {
    if (!this.options.rumble) return;
    if (this.padActive && this.pad) {
      void this.pad.vibrationActuator
        ?.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strength), weakMagnitude: Math.min(1, strength * 0.7) })
        .catch(() => {});
    } else if (this.isTouch && strength > 0.35) navigator.vibrate?.(Math.min(60, ms * 0.4));
  }

  /** `ready` = the action could happen now; a press waits briefly until it can. */
  consumeDash(ready: boolean): { x: number; y: number } | null {
    const now = performance.now();
    if (this.dashQueued && !this.dashAt) this.dashAt = now;
    const d = this.dashQueued;
    if (!d) return null;
    if (ready || now - this.dashAt > BUFFER_MS) {
      this.dashQueued = null;
      this.dashAt = 0;
    }
    return ready ? d : null;
  }

  /** 'fire' when a buffered press can act, 'deny' when it ran out waiting. */
  consumeSecondary(ready: boolean): 'fire' | 'deny' | null {
    if (!this.secondaryQueued) return null;
    const now = performance.now();
    if (!this.secondaryAt) this.secondaryAt = now;
    if (!ready && now - this.secondaryAt <= BUFFER_MS) return null;
    this.secondaryQueued = false;
    this.secondaryAt = 0;
    return ready ? 'fire' : 'deny';
  }

  consumeMelee(ready: boolean): boolean {
    if (!this.meleeQueued) return false;
    const now = performance.now();
    if (!this.meleeAt) this.meleeAt = now;
    if (!ready && now - this.meleeAt <= BUFFER_MS) return false;
    this.meleeQueued = false;
    this.meleeAt = 0;
    return ready;
  }

  consumePause(): boolean {
    const p = this.pauseQueued;
    this.pauseQueued = false;
    return p;
  }

  requestPause(): void {
    this.pauseQueued = true;
  }

  consumeNav(): NavAction | undefined {
    return this.navQueue.shift();
  }

  /** Drops any input latched while a menu was open so it doesn't leak into play. */
  flush(): void {
    this.dashQueued = null;
    this.dashAt = this.secondaryAt = this.meleeAt = 0;
    this.secondaryQueued = false;
    this.meleeQueued = false;
    this.pauseQueued = false;
    this.navQueue.length = 0;
    this.mouseFire = false;
    // A button still held from confirming a menu must not open fire.
    this.padFireBlocked = true;
  }
}
