// src/game/physics2d.js — 自研 2D 刚体物理（圆 + OBB），顺序冲量 + 位置修正 + 关节
//
// 为什么要自己写：本作的签名机制是「画出来的梁会弯、会断」。
//   · 参考游戏的线是刚性刚体（永不弯），无法表达挠度；
//   · 现成 2D 引擎的 revolute joint 也是刚性的，不会给你「受载下沉」；
// 所以梁 = 一串小箱体 + 点约束（保持相连）+ 角弹簧（保持顺直但允许弯），
// 弹簧扭矩超过阈值就断开 —— 挠度与断裂都是物理算出来的，不是动画。
//
// 坐标系：canvas 习惯（y 向下为正），重力 +y。渲染层（three）取 -y 即可。
// 依赖：零依赖、零 DOM，可在 node 里单测（tools/phys_test.mjs）。

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

let _uid = 1;

export class Body {
  constructor(o) {
    this.id = _uid++;
    this.type = o.type === "circle" ? "circle" : "box";
    this.x = o.x;
    this.y = o.y;
    this.angle = o.angle || 0;
    this.vx = 0;
    this.vy = 0;
    this.w = o.w || 0;
    this.h = o.h || 0;
    this.r = o.r || 0;
    this.static = !!o.static;
    this.friction = o.friction == null ? 0.55 : o.friction;
    this.restitution = o.restitution == null ? 0.02 : o.restitution;
    this.mass = o.static ? 0 : Math.max(0.0001, o.mass || 1);
    this.tag = o.tag || "";
    this.group = o.group || "";            // 同一 group 的刚体互不碰撞（车体与自己的轮子）
    this.data = o.data || {};
    // 质量与转动惯量
    if (o.static) {
      this.invMass = 0;
      this.invI = 0;
    } else {
      this.invMass = 1 / this.mass;
      const I = this.type === "circle"
        ? 0.5 * this.mass * this.r * this.r
        : this.mass * (this.w * this.w + this.h * this.h) / 12;
      this.invI = 1 / Math.max(1e-6, I);
    }
    // 角速度阻尼（梁体内部靠角弹簧，不是靠阻尼）
    this.angVel = 0;
  }

  get isStatic() { return this.static; }

  /** 绕质心的点速度 */
  velAt(px, py, out) {
    const rx = px - this.x;
    const ry = py - this.y;
    out.x = this.vx - this.angVel * ry;
    out.y = this.vy + this.angVel * rx;
    return out;
  }

  /** 在点 (px,py) 施加冲量 (jx,jy) */
  applyImpulse(jx, jy, px, py) {
    if (this.static) return;
    this.vx += jx * this.invMass;
    this.vy += jy * this.invMass;
    const rx = px - this.x;
    const ry = py - this.y;
    this.angVel += (rx * jy - ry * jx) * this.invI;
  }

  aabb() {
    if (this.type === "circle") {
      return { x0: this.x - this.r, y0: this.y - this.r, x1: this.x + this.r, y1: this.y + this.r };
    }
    // OBB 的包围圆近似（够用的宽相位）
    const rad = Math.sqrt(this.w * this.w + this.h * this.h) / 2;
    return { x0: this.x - rad, y0: this.y - rad, x1: this.x + rad, y1: this.y + rad };
  }
}

export class World {
  constructor({ gravity = 1500, iterations = 10, slop = 0.4 } = {}) {
    this.gravity = gravity;
    this.iterations = iterations;
    this.slop = slop;
    this.bodies = [];
    this.joints = [];
    this.contacts = [];
    this.onBreak = null;
  }

  add(body) { this.bodies.push(body); return body; }
  remove(body) {
    const i = this.bodies.indexOf(body);
    if (i >= 0) this.bodies.splice(i, 1);
    this.joints = this.joints.filter((j) => (j.a !== body && j.b !== body) || j.destroyed);
  }

  /**
   * 点约束（把两个物体的局部锚点钉在一起）
   * @param {{a:Body,b:Body,ax:number,ay:number,bx:number,by:number,stiffness?:number}} o
   */
  addPoint(a, ax, ay, b, bx, by, o = {}) {
    const j = {
      kind: "point", a, b, ax, ay, bx, by,
      stiffness: o.stiffness == null ? 1 : o.stiffness,
      // 世界锚点旋转
      px: 0, py: 0, qx: 0, qy: 0, rx: 0, ry: 0, sx: 0, sy: 0,
      destroyed: false
    };
    this.joints.push(j);
    return j;
  }

  /**
   * 角弹簧（软焊）：把两段的相对夹角拉回 rest，并给一个断裂阈值
   */
  addSpring(a, b, rest, { k = 900, damp = 60, breakAngle = 0.5, tag = "" } = {}) {
    const j = { kind: "spring", a, b, rest, k, damp, breakAngle, tag, destroyed: false, stress: 0 };
    this.joints.push(j);
    return j;
  }

  // ------------------------------------------------------------ 宽相位
  _pairs() {
    const out = [];
    const n = this.bodies.length;
    for (let i = 0; i < n; i += 1) {
      const A = this.bodies[i];
      const a = A.aabb();
      for (let k = i + 1; k < n; k += 1) {
        const B = this.bodies[k];
        if (A.isStatic && B.isStatic) continue;
        if (A.group && A.group === B.group) continue;   // 同组（车体 + 自己的轮子）互不碰撞
        const b = B.aabb();
        if (a.x1 < b.x0 || b.x1 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0) continue;
        out.push([A, B]);
      }
    }
    return out;
  }

  // ------------------------------------------------------------ 窄相位
  _collide(A, B, out) {
    if (A.type === "circle" && B.type === "circle") return this._circleCircle(A, B, out);
    if (A.type === "circle" && B.type === "box") return this._circleBox(A, B, out, true);
    if (A.type === "box" && B.type === "circle") return this._circleBox(B, A, out, false);
    return this._boxBox(A, B, out);
  }

  _circleCircle(A, B, out) {
    const dx = B.x - A.x;
    const dy = B.y - A.y;
    const d = Math.hypot(dx, dy);
    const rr = A.r + B.r;
    if (d > rr || d < 1e-9) {
      if (d < 1e-9) out.push({ a: A, b: B, nx: 0, ny: -1, pen: rr, px: A.x, py: A.y });
      return;
    }
    const nx = dx / d;
    const ny = dy / d;
    out.push({ a: A, b: B, nx, ny, pen: rr - d, px: A.x + nx * A.r, py: A.y + ny * A.r });
  }

  /** circle=圆，box=箱；circleIsA 表示在接触对里圆是 a（法线必须由 a 指向 b） */
  _circleBox(c, b, out, circleIsA) {
    const cs = Math.cos(b.angle);
    const sn = Math.sin(b.angle);
    const dx = c.x - b.x;
    const dy = c.y - b.y;
    // 转到箱体局部
    const lx = dx * cs + dy * sn;
    const ly = -dx * sn + dy * cs;
    const hw = b.w / 2;
    const hh = b.h / 2;
    const cx = clamp(lx, -hw, hw);
    const cy = clamp(ly, -hh, hh);

    let nlx = 0;
    let nly = 0;
    let pen = 0;
    let px;
    let py;
    if (Math.abs(lx) <= hw && Math.abs(ly) <= hh) {
      // 圆心在箱内：沿最浅的方向推出
      const ox = hw - Math.abs(lx);
      const oy = hh - Math.abs(ly);
      if (ox < oy) {
        nlx = lx >= 0 ? 1 : -1;
        nly = 0;
        pen = ox + c.r;
      } else {
        nlx = 0;
        nly = ly >= 0 ? 1 : -1;
        pen = oy + c.r;
      }
      px = lx;
      py = ly;
    } else {
      let vx2 = lx - cx;
      let vy2 = ly - cy;
      const d = Math.hypot(vx2, vy2);
      if (d > c.r || d < 1e-9) return;
      nlx = vx2 / d;
      nly = vy2 / d;
      pen = c.r - d;
      px = cx;
      py = cy;
    }

    // 局部法线转回世界（从箱体指向圆）
    const wnx = nlx * cs - nly * sn;
    const wny = nlx * sn + nly * cs;
    // 接触法线必须「由 a 指向 b」：圆是 a 时要取反
    const nX = circleIsA ? -wnx : wnx;
    const nY = circleIsA ? -wny : wny;
    const wx = px * cs - py * sn + b.x;
    const wy = px * sn + py * cs + b.y;
    out.push({
      a: circleIsA ? c : b, b: circleIsA ? b : c,
      nx: nX, ny: nY, pen, px: wx, py: wy
    });
  }

  _boxBox(A, B, out) {
    const axes = [];
    const push = (ang) => {
      axes.push({ x: Math.cos(ang), y: Math.sin(ang) });
      axes.push({ x: -Math.sin(ang), y: Math.cos(ang) });
    };
    push(A.angle);
    push(B.angle);

    let best = null;
    for (const ax of axes) {
      const sep = this._projectSeparation(A, B, ax.x, ax.y);
      if (sep <= 0) return;           // 找到分离轴 → 不相交
      if (!best || sep < best.sep) best = { sep, nx: ax.x, ny: ax.y };
    }
    if (!best) return;
    const nx = best.nx;
    const ny = best.ny;
    // 保证法线从 a 指向 b
    if ((B.x - A.x) * nx + (B.y - A.y) * ny < 0) { best.nx = -nx; best.ny = -ny; }

    // 接触点：取 B 落在 A 内部那一侧的面中点，并夹进 A 的局部范围。
    // 用「支撑点」会把接触点算到盒子外面，力臂虚大 → 有效质量爆炸 → 冲量趋零（会陷进地面）。
    const vertsB = this._corners(B);
    let deep = vertsB[0];
    let deepDot = Infinity;
    for (const v of vertsB) {
      const d = v.x * best.nx + v.y * best.ny;
      if (d < deepDot) { deepDot = d; deep = v; }
    }
    const ca = Math.cos(A.angle);
    const sa = Math.sin(A.angle);
    const lx = (deep.x - A.x) * ca + (deep.y - A.y) * sa;
    const ly = -(deep.x - A.x) * sa + (deep.y - A.y) * ca;
    const cx = clamp(lx, -A.w / 2, A.w / 2);
    const cy = clamp(ly, -A.h / 2, A.h / 2);
    out.push({
      a: A, b: B,
      nx: best.nx, ny: best.ny,
      pen: best.sep,
      px: A.x + cx * ca - cy * sa,
      py: A.y + cx * sa + cy * ca
    });
  }

  _corners(b) {
    const cs = Math.cos(b.angle);
    const sn = Math.sin(b.angle);
    const hw = b.w / 2;
    const hh = b.h / 2;
    const pts = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    return pts.map(([lx, ly]) => ({
      x: b.x + lx * cs - ly * sn,
      y: b.y + lx * sn + ly * cs
    }));
  }

  _project(A, n) {
    // 投影半径
    const c = Math.abs(n.x * Math.cos(A.angle) + n.y * Math.sin(A.angle)) * A.w / 2
      + Math.abs(-n.x * Math.sin(A.angle) + n.y * Math.cos(A.angle)) * A.h / 2;
    const center = n.x * A.x + n.y * A.y;
    return { min: center - c, max: center + c };
  }

  _projectSeparation(A, B, nx, ny) {
    const a = this._project(A, { x: nx, y: ny });
    const b = this._project(B, { x: nx, y: ny });
    return Math.min(a.max, b.max) - Math.max(a.min, b.min);
  }

  _support(b, nx, ny) {
    const cs = Math.cos(b.angle);
    const sn = Math.sin(b.angle);
    const lx = nx * cs + ny * sn;
    const ly = -nx * sn + ny * cs;
    const sx = lx >= 0 ? b.w / 2 : -b.w / 2;
    const sy = ly >= 0 ? b.h / 2 : -b.h / 2;
    return { x: b.x + sx * cs - sy * sn, y: b.y + sx * sn + sy * cs };
  }

  // ------------------------------------------------------------ 求解
  step(dt) {
    const n = this.bodies.length;
    // 1) 积分速度（外力 + 重力）
    for (let i = 0; i < n; i += 1) {
      const b = this.bodies[i];
      if (b.static) continue;
      b.vy += this.gravity * dt;
      if (b.externalForce) {
        b.vx += (b.externalForce.x || 0) * b.invMass * dt;
        b.vy += (b.externalForce.y || 0) * b.invMass * dt;
        b.externalForce.x = 0;
        b.externalForce.y = 0;
      }
      // 速度上限（防爆）
      const speed = Math.hypot(b.vx, b.vy);
      if (speed > 2600) { b.vx *= 2600 / speed; b.vy *= 2600 / speed; }
      if (Math.abs(b.angVel) > 42) b.angVel = Math.sign(b.angVel) * 42;
    }

    // 2) 接触
    this.contacts.length = 0;
    const pairs = this._pairs();
    for (const [A, B] of pairs) this._collide(A, B, this.contacts);

    // 3) 预热关节锚点
    for (const j of this.joints) {
      if (j.destroyed) continue;
      if (j.kind === "point") this._prepPoint(j);
    }

    // 4) 角弹簧（作为速度级约束）
    for (const j of this.joints) {
      if (j.destroyed || j.kind !== "spring") continue;
      if (j.a.isStatic && j.b.isStatic) continue;
      const rel = nAng(j.b.angle - j.a.angle - j.rest);
      const relVel = j.b.angVel - j.a.angVel;
      const torque = -j.k * rel - j.damp * relVel;
      j.stress = Math.abs(j.k * rel);
      if (!j.a.static) { j.a.angVel -= torque * j.a.invI * dt; }
      if (!j.b.static) { j.b.angVel += torque * j.b.invI * dt; }
      if (Math.abs(rel) > j.breakAngle) this._break(j);
    }

    // 5) 迭代求解
    for (let it = 0; it < this.iterations; it += 1) {
      const inv = it === 0 ? 1 : 1;
      for (const c of this.contacts) this._solveContact(c, dt, inv);
      for (const j of this.joints) {
        if (j.destroyed) continue;
        if (j.kind === "point") this._solvePoint(j, dt);
      }
    }

    // 6) 位置积分
    for (let i = 0; i < n; i += 1) {
      const b = this.bodies[i];
      if (b.static) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.angVel * dt;
    }

    // 7) 位置修正（把重叠推开，避免陷进地形）
    for (const c of this.contacts) {
      if (c.pen <= this.slop) continue;
      const A = c.a;
      const B = c.b;
      const corr = (c.pen - this.slop) * 0.55;
      const im = A.invMass + B.invMass;
      if (im <= 0) continue;
      const fa = A.invMass / im;
      const fb = B.invMass / im;
      A.x -= c.nx * corr * fa;
      A.y -= c.ny * corr * fa;
      B.x += c.nx * corr * fb;
      B.y += c.ny * corr * fb;
    }
  }

  _break(j) {
    if (j.destroyed) return;
    j.destroyed = true;
    if (this.onBreak) this.onBreak(j);
  }

  _prepPoint(j) {
    const A = j.a;
    const B = j.b;
    const ca = Math.cos(A.angle);
    const sa = Math.sin(A.angle);
    const cb = Math.cos(B.angle);
    const sb = Math.sin(B.angle);
    j.px = A.x + j.ax * ca - j.ay * sa;
    j.py = A.y + j.ax * sa + j.ay * ca;
    j.qx = B.x + j.bx * cb - j.by * sb;
    j.qy = B.y + j.bx * sb + j.by * cb;
    // 力臂
    j.rx = j.px - A.x; j.ry = j.py - A.y;
    j.sx = j.qx - B.x; j.sy = j.qy - B.y;
  }

  _solvePoint(j, dt) {
    const A = j.a;
    const B = j.b;
    const cx = j.qx - j.px;
    const cy = j.qy - j.py;
    // 速度约束：锚点速度差归零
    const va = { x: A.vx - A.angVel * j.ry, y: A.vy + A.angVel * j.rx };
    const vb = { x: B.vx - B.angVel * j.sy, y: B.vy + B.angVel * j.sx };
    const dvx = vb.x - va.x;
    const dvy = vb.y - va.y;

    const imA = A.invMass;
    const imB = B.invMass;
    const iIA = A.invI;
    const iIB = B.invI;
    const k11 = imA + imB + j.ry * j.ry * iIA + j.sy * j.sy * iIB;
    const k12 = -j.rx * j.ry * iIA - j.sx * j.sy * iIB;
    const k22 = imA + imB + j.rx * j.rx * iIA + j.sx * j.sx * iIB;
    const det = k11 * k22 - k12 * k12;
    if (Math.abs(det) < 1e-9) return;

    // bias：消掉位置误差（Baumgarte）
    const bias = 0.15 * dt > 0 ? 0.18 / Math.max(dt, 1e-4) : 0;
    const bx = cx * 0.18 / Math.max(dt, 1e-4) * j.stiffness;
    const by = cy * 0.18 / Math.max(dt, 1e-4) * j.stiffness;

    const rx = -(dvx + bx);
    const ry = -(dvy + by);
    const jx = (k22 * rx - k12 * ry) / det;
    const jy = (k11 * ry - k12 * rx) / det;

    if (!A.static) A.applyImpulse(-jx * j.stiffness, -jy * j.stiffness, j.px, j.py);
    if (!B.static) B.applyImpulse(jx * j.stiffness, jy * j.stiffness, j.qx, j.qy);
  }

  _solveContact(c, dt, mult) {
    const A = c.a;
    const B = c.b;
    const n = { x: c.nx, y: c.ny };
    const t = { x: -n.y, y: n.x };
    const rax = c.px - A.x;
    const ray = c.py - A.y;
    const rbx = c.px - B.x;
    const rby = c.py - B.y;

    const va = { x: A.vx - A.angVel * ray, y: A.vy + A.angVel * rax };
    const vb = { x: B.vx - B.angVel * rby, y: B.vy + B.angVel * rbx };
    const dvx = vb.x - va.x;
    const dvy = vb.y - va.y;

    const imA = A.invMass;
    const imB = B.invMass;
    const iIA = A.invI;
    const iIB = B.invI;

    const crossA = rax * n.y - ray * n.x;
    const crossB = rbx * n.y - rby * n.x;
    const kn = imA + imB + crossA * crossA * iIA + crossB * crossB * iIB;
    if (kn < 1e-9) return;
    const vn = dvx * n.x + dvy * n.y;

    if (this.verbose && (this._vcount = (this._vcount || 0) + 1) < 6) {
      console.log("[contact]", "A", A.tag || A.id, "static", A.static, "B", B.tag || B.id, "static", B.static,
        "n", n.x.toFixed(2), n.y.toFixed(2), "vn", vn.toFixed(1), "kn", kn.toFixed(3), "imB", imB, "iIB", iIB.toFixed(4));
    }

    c.bias = c.bias || 0;
    // 目标速度：分离时用弹性系数反弹
    const rel = A.restitution > B.restitution ? A.restitution : B.restitution;
    const target = -rel * Math.min(0, vn) * 0.6;
    const jn = (-(vn - target) + c.bias) / kn;
    const oldN = c.jn || 0;
    const newN = Math.max(0, oldN + jn);
    const dN = newN - oldN;
    c.jn = newN;
    if (dN !== 0) {
      if (!A.static) A.applyImpulse(-dN * n.x, -dN * n.y, c.px, c.py);
      if (!B.static) B.applyImpulse(dN * n.x, dN * n.y, c.px, c.py);
    }

    // 摩擦
    if (c.jn > 0) {
      const crossAt = rax * t.y - ray * t.x;
      const crossBt = rbx * t.y - rby * t.x;
      const kt = imA + imB + crossAt * crossAt * iIA + crossBt * crossBt * iIB;
      if (kt < 1e-9) return;
      const vt = dvx * t.x + dvy * t.y;
      const mu = Math.sqrt(A.friction * B.friction);
      let jt = -vt / kt;
      const max = mu * c.jn;
      const oldT = c.jt || 0;
      let newT = oldT + jt;
      newT = clamp(newT, -max, max);
      const dT = newT - oldT;
      c.jt = newT;
      if (dT !== 0) {
        if (!A.static) A.applyImpulse(-dT * t.x, -dT * t.y, c.px, c.py);
        if (!B.static) B.applyImpulse(dT * t.x, dT * t.y, c.px, c.py);
      }
    }
  }
}

function nAng(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export const angleWrap = nAng;
export const math_clamp = clamp;
