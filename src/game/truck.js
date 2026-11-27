// src/game/truck.js — 怪物卡车：车体是一个刚体箱，两个轮子是「射线悬挂」（对地形/梁做接触探针）
//
// 为什么轮子不做成独立刚体：轮-车用点约束在显式积分里会抖、会被挤进地面；
// 射线悬挂只施力不加速约束，稳定，而且能天然给出坡度、悬挂压缩、爬坡扭矩。
import { Body } from "./physics2d.js";

export const TRUCK = {
  W: 104,
  H: 36,
  mass: 108,
  wheelRadius: 21,
  axleX: 46,
  axleY: 20,
  springK: 26000,       // 悬挂刚度（每像素压缩）
  springDamp: 520,
  maxNormal: 4.2e5,
  driveForce: 3.4e5,    // 满油门的推力
  brakeForce: 2.2e5,
  maxSpeed: 330,
  airDrag: 0.008
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** 圆 vs 静态箱：返回 {pen, nx, ny} 或 null（n 由箱指向圆） */
export function circleBox(cx, cy, r, box) {
  const cs = Math.cos(box.angle);
  const sn = Math.sin(box.angle);
  const dx = cx - box.x;
  const dy = cy - box.y;
  const lx = dx * cs + dy * sn;
  const ly = -dx * sn + dy * cs;
  const hw = box.w / 2;
  const hh = box.h / 2;
  const px = clamp(lx, -hw, hw);
  const py = clamp(ly, -hh, hh);
  let vx = lx - px;
  let vy = ly - py;
  let d = Math.hypot(vx, vy);
  if (d > r) return null;
  if (d < 1e-6) { vx = 0; vy = -1; d = 1e-6; } else { vx /= d; vy /= d; }
  // 局部 → 世界
  const nx = vx * cs - vy * sn;
  const ny = vx * sn + vy * cs;
  return { pen: r - d, nx, ny, px: cx - nx * d, py: cy - ny * d };
}

export class Truck {
  constructor(world, x, y) {
    this.body = world.add(new Body({
      type: "box", x, y, w: TRUCK.W, h: TRUCK.H, mass: TRUCK.mass,
      friction: 0.16, tag: "truck", group: "truck"
    }));
    this.throttle = 0;
    this.brake = false;
    this.grounded = [false, false];
    this.compress = [0, 0];
    this.wheelSpin = [0, 0];
    this.contacts = [];
    this.lastLoad = 0;
    this.cargo = null;
    this.distance = 0;
    this.spawn = { x, y };
    this.world = world;
  }

  reset(x, y) {
    const b = this.body;
    b.x = x;
    b.y = y;
    b.vx = 0;
    b.vy = 0;
    b.angle = 0;
    b.angVel = 0;
    this.wheelSpin = [0, 0];
    this.throttle = 0;
    this.distance = 0;
  }

  get x() { return this.body.x; }
  get y() { return this.body.y; }
  get angle() { return this.body.angle; }
  get speed() { return this.body.vx; }

  /** 轮心世界坐标 */
  wheelPos(i) {
    const sign = i === 0 ? -1 : 1;
    const cs = Math.cos(this.body.angle);
    const sn = Math.sin(this.body.angle);
    return {
      x: this.body.x + sign * TRUCK.axleX * cs - TRUCK.axleY * sn,
      y: this.body.y + sign * TRUCK.axleX * sn + TRUCK.axleY * cs
    };
  }

  /** 一个轮子在地形/梁上找接触：返回 {pen, nx, ny, surface} */
  probe(wx, wy, solids, beams) {
    let best = null;
    for (const s of solids) {
      const hit = circleBox(wx, wy, TRUCK.wheelRadius, s);
      if (hit && (!best || hit.pen > best.pen)) best = { ...hit, surface: "solid" };
    }
    for (const b of beams) {
      if (!b || b.broken) continue;
      const surf = b.nearestSegment(wx, wy);
      if (surf.i < 0) continue;
      const rr = TRUCK.wheelRadius + b.thickness / 2;
      const d = Math.hypot(wx - surf.px, wy - surf.py);
      if (d > rr) continue;
      let nx = wx - surf.px;
      let ny = wy - surf.py;
      const dl = Math.hypot(nx, ny) || 1e-6;
      nx /= dl;
      ny /= dl;
      const pen = rr - d;
      if (!best || pen > best.pen) best = { pen, nx, ny, surface: "beam", beam: b };
    }
    return best;
  }

  /**
   * 每帧：输入 → 悬挂 → 驱动力 → 给梁记荷载
   * opts: { solids, beams, dt }
   */
  update(dt, opts = {}) {
    const solids = opts.solids || [];
    const beams = opts.beams || [];
    const b = this.body;
    const cs = Math.cos(b.angle);
    const sn = Math.sin(b.angle);

    for (let i = 0; i < 2; i += 1) {
      const sign = i === 0 ? -1 : 1;
      const wx = b.x + sign * TRUCK.axleX * cs - TRUCK.axleY * sn;
      const wy = b.y + sign * TRUCK.axleX * sn + TRUCK.axleY * cs;
      const hit = this.probe(wx, wy, solids, beams);
      this.contacts[i] = null;
      this.grounded[i] = false;
      this.compress[i] = 0;
      if (!hit) continue;
      this.grounded[i] = true;
      this.contacts[i] = hit;
      this.compress[i] = clamp(hit.pen, 0, 26);

      // 该点车体速度（用于悬挂阻尼）
      const rx = wx - b.x;
      const ry = wy - b.y;
      const vpx = b.vx - b.angVel * ry;
      const vpy = b.vy + b.angVel * rx;
      const vn = vpx * hit.nx + vpy * hit.ny;
      // 法向力：压缩 + 阻尼 + 静态支撑（保证静止时不穿模）
      let fn = hit.pen * TRUCK.springK * 2 - vn * TRUCK.springDamp;
      fn = clamp(fn, 0, TRUCK.maxNormal);
      if (hit.beam) {
        // 梁记荷载（单位 = 一个车身重量），梁据此下沉
        hit.beam.addLoadAt(wx, (fn / (TRUCK.mass * 1600)) * 0.5);
      }

      // 切向：油门推 / 刹车制动 / 滚阻
      const tx = -hit.ny;
      const ty = hit.nx;
      let ft = 0;
      if (this.brake) {
        const vt = vpx * tx + vpy * ty;
        ft = -Math.sign(vt) * Math.min(Math.abs(vt) * TRUCK.mass * 6, TRUCK.brakeForce * 0.5);
      } else if (this.throttle !== 0) {
        ft = this.throttle * TRUCK.driveForce * 0.5;
        // 摩擦上限：轮子打滑时只能出这么多
        const mu = hit.surface === "beam" ? (hit.beam.friction || 0.72) : 0.9;
        ft = clamp(ft, -mu * fn, mu * fn);
      }
      this.wheelSpin[i] += (ft / (TRUCK.mass * 20)) * dt * 6;
      if (Math.abs(this.wheelSpin[i]) > 26) this.wheelSpin[i] = Math.sign(this.wheelSpin[i]) * 26;

      const fx = fn * hit.nx + ft * tx;
      const fy = fn * hit.ny + ft * ty;

      // 施力到车体（含力矩）
      b.vx += fx * b.invMass * dt;
      b.vy += fy * b.invMass * dt;
      b.angVel += (rx * fy - ry * fx) * b.invI * dt;
    }

    // 滚动阻力 + 空气阻力
    b.vx *= 1 - TRUCK.airDrag;
    if (this.throttle === 0 && (this.grounded[0] || this.grounded[1])) {
      // 松油门滑行会慢下来（否则车会以 330 一路匀速滑进断口，不像有重量的卡车）
      b.vx *= Math.pow(0.84, dt);
    }
    b.angVel *= 0.94;
    if (Math.abs(b.vx) > TRUCK.maxSpeed) b.vx = Math.sign(b.vx) * TRUCK.maxSpeed;
    if (Math.abs(b.vx) < 0.6 && this.throttle === 0) b.vx = 0;
    return this.grounded[0] || this.grounded[1];
  }

  wheelWorld() {
    return [this.wheelPos(0), this.wheelPos(1)];
  }
}
