type Position = { lng0: number; lat0: number };
type PointerSample = Pick<PointerEvent, "pointerId" | "clientX" | "clientY" | "timeStamp">;
interface Drag {
  id: number;
  x: number;
  y: number;
  startX: number;
  startY: number;
  time: number;
  moved: boolean;
}

const wrap = (angle: number) => angle - 360 * Math.floor((angle + 180) / 360);
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const damping = 245;
const releaseWindow = 82;

/** 角度用度，时间用毫秒。速度衰减按时间积分，不随屏幕刷新率变化。 */
export class GlobeMotion {
  readonly position: Position = { lng0: 98, lat0: 20 };
  radius = 150;
  paused = false;
  reduced = false;
  private target: Position | null = null;
  private drag: Drag | null = null;
  private vx = 0;
  private vy = 0;
  private resumeAt = 0;

  get pointerId() {
    return this.drag?.id;
  }

  get moving() {
    return Boolean(this.target || this.vx || this.vy);
  }

  cancel() {
    this.drag = null;
    this.target = null;
    this.vx = this.vy = this.resumeAt = 0;
  }

  focus(lng: number, lat: number) {
    if (this.drag) return;
    this.cancel();
    const dest = { lng0: lng, lat0: clamp(lat * 0.66 + 6, -28, 48) };
    if (this.reduced) Object.assign(this.position, dest);
    else this.target = dest;
  }

  down(e: PointerSample) {
    if (this.drag) return;
    this.cancel();
    this.drag = {
      id: e.pointerId, x: e.clientX, y: e.clientY,
      startX: e.clientX, startY: e.clientY, time: e.timeStamp, moved: false
    };
  }

  move(e: PointerSample, globe: boolean) {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) <= 4) return;
    d.moved = true;
    if (!globe) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!dx && !dy) return;
    const p = this.position;
    const unit = 180 / (Math.PI * Math.max(1, this.radius));
    const dlng = -dx * unit / Math.cos((p.lat0 - 6) * Math.PI / 180);
    const dlat = clamp(p.lat0 + dy * unit, -36, 60) - p.lat0;
    const dt = Math.max(1, e.timeStamp - d.time);
    const weight = 1 - Math.exp(-dt / 30);
    this.vx += (dlng / dt - this.vx) * weight;
    this.vy += (dlat / dt - this.vy) * weight;
    p.lng0 = wrap(p.lng0 + dlng);
    p.lat0 += dlat;
    d.x = e.clientX;
    d.y = e.clientY;
    d.time = e.timeStamp;
  }

  up(e: PointerSample, globe: boolean) {
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return false;
    this.move(e, globe);
    this.drag = null;
    if (this.reduced || !globe || !d.moved || e.timeStamp - d.time > releaseWindow) {
      this.vx = this.vy = 0;
    } else {
      this.vx = clamp(this.vx, -0.46, 0.46);
      this.vy = clamp(this.vy, -0.26, 0.26);
    }
    if (d.moved) this.resumeAt = performance.now() + 900;
    return !d.moved;
  }

  advance(now: number, dt: number) {
    if (this.reduced || this.drag) return;
    const p = this.position;
    if (this.target) {
      const dlng = wrap(this.target.lng0 - p.lng0);
      const dlat = this.target.lat0 - p.lat0;
      if (Math.abs(dlng) < 0.12 && Math.abs(dlat) < 0.12) {
        Object.assign(p, this.target);
        this.target = null;
      } else {
        const k = 1 - Math.exp(-dt / 140);
        p.lng0 = wrap(p.lng0 + dlng * k);
        p.lat0 += dlat * k;
      }
    } else if (this.vx || this.vy) {
      const decay = Math.exp(-dt / damping);
      const travel = damping * (1 - decay);
      p.lng0 = wrap(p.lng0 + travel * this.vx);
      const next = p.lat0 + travel * this.vy;
      p.lat0 = clamp(next, -36, 60);
      this.vx *= decay;
      this.vy = p.lat0 === next ? this.vy * decay : 0;
      if (Math.abs(this.vx) + Math.abs(this.vy) < 0.0015) {
        this.vx = this.vy = 0;
        this.resumeAt = now + 450;
      }
    } else if (!this.paused && now >= this.resumeAt) {
      p.lng0 = wrap(p.lng0 + dt * 0.0052);
    }
  }
}
