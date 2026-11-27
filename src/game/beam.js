// src/game/beam.js — 玩家画的一笔 = 一条「会弯的钢梁」
//
// 为什么不是刚体链 / 粒子链：那两套都要靠显式积分撑刚度，跑几百帧后要么抖要么爆，
// 而在益智关卡里，「梁沉多深、什么时候断」必须可预测、可调、可复现。
// 这里用的是**荷载驱动的准静态挠度模型**：梁的静止几何是玩家画的那一笔，
// 车轮压上去 → 记荷载 → 松弛求解垂度 → 梁面下陷并给车轮支撑与坡度。
// 断裂 = 垂度/跨度超过上限。全部是确定性计算，没有隐式积分，不会抖。
export const BEAM = {
  thickness: 20,
  segLen: 14,
  softness: 0.62,        // 荷载 → 垂度 的增益（越小越硬）
  relax: 26,             // 每帧松弛迭代次数
  decay: 0.72,           // 荷载衰减（车轮走了以后梁回弹）
  sagLimit: 0.24,        // 垂度 / 跨度 超过这个比例 → 断
  friction: 0.72,
  minLen: 40,
  maxNodes: 120
};

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function polyLength(pts) {
  let d = 0;
  for (let i = 1; i < pts.length; i += 1) d += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return d;
}

/** 折线按固定步长重采样（末点保留），并限制节点数防手抖画出上千个点 */
export function resample(points, segLen = BEAM.segLen, maxNodes = BEAM.maxNodes) {
  if (!points || points.length < 2) return [];
  const out = [{ x: points[0].x, y: points[0].y }];
  let cur = { x: points[0].x, y: points[0].y };
  let acc = 0;
  for (let i = 1; i < points.length; i += 1) {
    let p0 = cur;
    let d = Math.hypot(points[i].x - p0.x, points[i].y - p0.y);
    let guard = 0;
    while (d >= 1e-6 && guard < 900) {
      guard += 1;
      const need = segLen - acc;
      if (d >= need) {
        const t = need / d;
        const nx = p0.x + (points[i].x - p0.x) * t;
        const ny = p0.y + (points[i].y - p0.y) * t;
        const last = out[out.length - 1];
        if (Math.hypot(nx - last.x, ny - last.y) > segLen * 0.35) out.push({ x: nx, y: ny });
        cur = { x: nx, y: ny };
        acc = 0;
        p0 = cur;
        d = Math.hypot(points[i].x - cur.x, points[i].y - cur.y);
        if (out.length >= maxNodes) return out;
      } else {
        acc += d;
        cur = { x: points[i].x, y: points[i].y };
        break;
      }
    }
  }
  const tail = points[points.length - 1];
  const last = out[out.length - 1];
  if (Math.hypot(tail.x - last.x, tail.y - last.y) > segLen * 0.6 && out.length < maxNodes) {
    out.push({ x: tail.x, y: tail.y });
  } else {
    out[out.length - 1] = { x: tail.x, y: tail.y };
  }
  return out;
}

let _bid = 1;

export class Beam {
  constructor(points, opt = {}) {
    this.id = _bid++;
    this.thickness = opt.thickness || BEAM.thickness;
    this.softness = opt.softness == null ? BEAM.softness : opt.softness;
    this.rope = !!opt.rope;
    this.sagLimit = opt.sagLimit != null ? opt.sagLimit : BEAM.sagLimit;   // 每关可收紧的断裂门槛
    this.tag = opt.tag || "beam";
    this.owner = opt.owner || 0;
    this.age = 0;
    this.vy = 0;
    this.fellOut = false;
    this.broken = false;
    this.removed = false;
    this.breakAt = -1;
    const pts = resample(points, opt.segLen || BEAM.segLen);
    this.path = [];
    for (const p of pts) this.path.push({ x: p.x, y: p.y, pinned: false });
    this.def = this.path.map(() => 0);
    this.load = this.path.map(() => 0);
    this.restLen = [];
    for (let i = 1; i < this.path.length; i += 1) {
      this.restLen.push(Math.hypot(this.path[i].x - this.path[i - 1].x, this.path[i].y - this.path[i - 1].y) || 14);
    }
  }

  get n() { return this.path.length; }

  get length() {
    let d = 0;
    for (const v of this.restLen) d += v;
    return d;
  }

  /** 跨度 = 首末节点的直线距离 */
  get span() {
    if (!this.n) return 1;
    const a = this.path[0];
    const b = this.path[this.n - 1];
    return Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
  }

  /** 节点世界坐标（静止几何 + 垂度） */
  node(i) {
    const p = this.path[i];
    return { x: p.x, y: p.y + this.def[i] };
  }

  /** 供渲染/调试：整条梁的世界坐标 */
  nodes() {
    const out = [];
    for (let i = 0; i < this.n; i += 1) out.push(this.node(i));
    return out;
  }

  pinNode(i) {
    if (this.path[i]) this.path[i].pinned = true;
  }

  /** 梁端搭在平台上就锚固：端点落在平台顶面附近时，整根平移让端头压平在岸面上
   *  （只挪端点会把梁变成「中间翘起」的拱，卡车一撞就被弹飞；必须整根跟着走） */
  anchorTo(platforms) {
    if (!platforms || !platforms.length) return;
    let dy = null;
    for (const i of [0, this.n - 1]) {
      const p = this.path[i];
      if (!p) continue;
      for (const pf of platforms) {
        const { x, y, w, h } = pf;
        if (Math.abs(p.x - x) <= w / 2 + 10 && Math.abs(p.y - (y - h / 2)) < 30) {
          // 梁顶面与平台顶面齐平
          const target = y - h / 2 + this.thickness / 2 - 1;
          if (dy === null) dy = target - p.y;
          p.pinned = true;
        }
      }
    }
    if (dy === null) return;
    for (const p of this.path) p.y += dy;
  }

  get anchored() {
    return this.path.length > 1 && this.path[0].pinned && this.path[this.n - 1].pinned;
  }

  /** 记录某节点承担的荷载（车轮/车体压下来的力，已归一到「一个车身的重量」量级） */
  addLoad(i, w) {
    if (i < 0 || i >= this.n) return;
    this.load[i] += w;
  }

  addLoadAt(x, w) {
    const s = this.nearestSegment(x, 0, true);
    if (s.i < 0) return;
    this.load[s.i] += w * (1 - s.t);
    if (s.i + 1 < this.n) this.load[s.i + 1] += w * s.t;
  }

  /** 垂度松弛求解：梁端钉住，荷载把中间压下去，两侧平滑扩散 */
  relax() {
    const n = this.n;
    const def = this.def;
    for (let it = 0; it < BEAM.relax; it += 1) {
      for (let i = 1; i < n - 1; i += 1) {
        if (this.path[i].pinned) { def[i] = 0; continue; }
        const avg = (def[i - 1] + def[i + 1]) * 0.5;
        const target = avg + this.load[i] * this.softness * this.restLen[i - 1] * this.restLen[i - 1] * 0.0085;
        def[i] += (target - def[i]) * 0.55;
        if (def[i] > 900) def[i] = 900;
        if (def[i] < -220) def[i] = -220;
      }
    }
    for (const i of [0, n - 1]) if (this.path[i] && this.path[i].pinned) this.def[i] = 0;
  }

  /** 垂度最深处的值（相对首末连线） */
  deflection() {
    if (this.n < 3) return { max: 0, idx: 0 };
    const a = this.node(0);
    const b = this.node(this.n - 1);
    const span = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    const dx = (b.x - a.x) / span;
    const dy = (b.y - a.y) / span;
    let max = 0;
    let idx = 0;
    for (let i = 1; i < this.n - 1; i += 1) {
      const nd = this.node(i);
      const d = Math.abs((nd.x - a.x) * dy - (nd.y - a.y) * dx);
      if (d > max) { max = d; idx = i; }
    }
    return { max, idx, span };
  }

  stress() {
    const d = this.deflection();
    const lim = this.sagLimit || BEAM.sagLimit;
    return Math.min(1, d.max / d.span / lim);
  }

  checkBreak() {
    if (this.broken || this.rope || this.n < 3) return null;
    const d = this.deflection();
    const lim = this.sagLimit || BEAM.sagLimit;
    if (d.max / d.span <= lim) return null;
    this.broken = true;
    this.breakAt = clamp(d.idx, 1, this.n - 2);
    const nd = this.node(this.breakAt);
    return { i: this.breakAt, x: nd.x, y: nd.y };
  }

  /** 梁在某个 x 处的表面高度（沿梁走，取最近的段）；没有段在附近返回 null */
  surfaceAt(x, yHint = 0) {
    const s = this.nearestSegment(x, yHint, true);
    if (s.i < 0) return null;
    const a = this.node(s.i);
    const b = this.node(s.i + 1);
    const px = a.x + (b.x - a.x) * s.t;
    const py = a.y + (b.y - a.y) * s.t;
    return { x: px, y: py, i: s.i, t: s.t, a, b };
  }

  nearestSegment(x, y, byX = false) {
    let best = { i: -1, d: Infinity, t: 0 };
    for (let i = 0; i < this.n - 1; i += 1) {
      const a = this.node(i);
      const b = this.node(i + 1);
      const vx = b.x - a.x;
      const vy = b.y - a.y;
      const l2 = vx * vx + vy * vy || 1;
      let t = byX ? (x - a.x) / (vx || 1e-6) : ((x - a.x) * vx + (y - a.y) * vy) / l2;
      t = clamp(t, 0, 1);
      const px = a.x + vx * t;
      const py = a.y + vy * t;
      const d = byX ? Math.abs(x - px) : Math.hypot(x - px, y - py);
      if (d < best.d) best = { i, d, t, px, py };
    }
    return best;
  }

  /** 车轮压在梁上：抬轮 + 法向/切向冲量 + 记荷载 */
  collideCircle(body) {
    if (this.broken) return 0;
    const r = body.r + this.thickness / 2;
    const hits = 0;
    const surf = this.nearestSegment(body.x, body.y);
    if (surf.i < 0 || surf.d > r) return 0;
    let nx = body.x - surf.px;
    let ny = body.y - surf.py;
    const d = Math.hypot(nx, ny) || 1e-6;
    nx /= d;
    ny /= d;
    const pen = r - d;
    if (pen <= 0) return 0;

    body.x += nx * pen * 0.7;
    body.y += ny * pen * 0.7;
    const vn = body.vx * nx + body.vy * ny;
    if (vn < 0) {
      body.vx -= vn * nx * 1.02;
      body.vy -= vn * ny * 1.02;
      const tx = -ny;
      const ty = nx;
      const vt = body.vx * tx + body.vy * ty;
      const lim = BEAM.friction * Math.abs(vn);
      const corr = clamp(-vt, -lim, lim);
      body.vx += corr * tx;
      body.vy += corr * ty;
    }
    // 荷载：一个车轮按「半个车身重」计（单位 = 一个车身重量）
    const w = clamp(0.35 + pen / (r * 3), 0.2, 1) * (body.mass / 110);
    this.addLoadAt(body.x, w);
    return 1;
  }

  /** 车体角点压在梁上 */
  collidePoint(body, lx, ly, radius = 4) {
    if (this.broken) return false;
    const cs = Math.cos(body.angle);
    const sn = Math.sin(body.angle);
    const wx = body.x + lx * cs - ly * sn;
    const wy = body.y + lx * sn + ly * cs;
    const r = radius + this.thickness / 2;
    const surf = this.nearestSegment(wx, wy);
    if (surf.i < 0 || surf.d > r) return false;
    let nx = wx - surf.px;
    let ny = wy - surf.py;
    const d = Math.hypot(nx, ny) || 1e-6;
    nx /= d;
    ny /= d;
    const pen = r - d;
    body.y += ny * pen;
    body.x += nx * pen;
    const vn = body.vx * nx + body.vy * ny;
    if (vn < 0) {
      body.vx -= vn * nx;
      body.vy -= vn * ny;
    }
    this.addLoadAt(wx, clamp(pen / (r * 2), 0, 1) * (body.mass / 110) * 0.5);
    return true;
  }

  extent() {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < this.n; i += 1) {
      const nd = this.node(i);
      if (nd.x < x0) x0 = nd.x;
      if (nd.y < y0) y0 = nd.y;
      if (nd.x > x1) x1 = nd.x;
      if (nd.y > y1) y1 = nd.y;
    }
    return { x0, y0, x1, y1 };
  }

  /** 每帧：荷载衰减 → 松弛 → 断裂检测；两端没搭在岸上就整根往下掉 */
  update(dt) {
    if (this.broken) return null;
    this.age += dt;
    const decay = Math.pow(BEAM.decay, dt * 60);
    for (let i = 0; i < this.n; i += 1) this.load[i] *= decay;
    this.relax();
    if (!this.anchored && this.age > 0.2) {
      // 没锚住：整根往下滑，滑出画面就报废
      this.vy += 900 * dt;
      for (let i = 0; i < this.n; i += 1) this.path[i].y += this.vy * dt;
      if (this.path[0].y > 1400) this.fellOut = true;
    }
    return this.checkBreak();
  }
}

/** 梁的集合：新建 / 删除 / 拾取 / 碰撞 / 断裂通知 */
export class BeamSystem {
  constructor(world, opts = {}) {
    this.world = world;
    this.beams = [];
    this.gravity = opts.gravity == null ? 1500 : opts.gravity;
    this.onBreak = null;
    this.totalLength = 0;
    this.debris = [];
  }

  add(points, opt = {}) {
    const beam = new Beam(points, opt);
    if (beam.n < 2) return null;
    this.beams.push(beam);
    this.totalLength += beam.length;
    return beam;
  }

  remove(beam) {
    const i = this.beams.indexOf(beam);
    if (i >= 0) {
      this.totalLength -= beam.length;
      this.beams.splice(i, 1);
      beam.removed = true;
    }
  }

  clear() {
    for (const b of this.beams) b.removed = true;
    this.beams.length = 0;
    this.totalLength = 0;
    this.debris.length = 0;
  }

  pick(x, y, maxDist = 30) {
    let best = null;
    for (const b of this.beams) {
      const s = b.nearestSegment(x, y);
      if (s.i >= 0 && s.d < maxDist && (!best || s.d < best.d)) best = { beam: b, seg: s, d: s.d };
    }
    return best;
  }

  /** 碰撞（先抬车，再算荷载与断裂） */
  step(dt, bodies) {
    const wheels = [];
    const boxes = [];
    for (const body of bodies) {
      if (body.static) continue;
      if (body.type === "circle") wheels.push(body);
      else boxes.push(body);
    }
    for (const b of this.beams) {
      if (b.broken) continue;
      for (const w of wheels) b.collideCircle(w);
      for (const bx of boxes) {
        const hw = bx.w / 2 - 4;
        const hh = bx.h / 2 - 4;
        for (const [lx, ly] of [[-hw, hh], [hw, hh], [-hw, -hh], [hw, -hh]]) b.collidePoint(bx, lx, ly);
      }
    }
    for (const b of this.beams) {
      const brk = b.update(dt);
      if (brk && this.onBreak) this.onBreak(b, brk);
    }
    // 断裂 / 掉出的梁化为碎片
    for (let i = this.beams.length - 1; i >= 0; i -= 1) {
      const b = this.beams[i];
      if (!b.broken && !b.fellOut) continue;
      this.debris.push({ pts: b.nodes(), vy: b.vy || 0, y: 0, t: 0 });
      this.totalLength -= b.length;
      this.beams.splice(i, 1);
      b.removed = true;
    }
    for (const d of this.debris) {
      d.t += dt;
      d.vy += this.gravity * dt * 0.55;
      d.y += d.vy * dt;
    }
    if (this.debris.length > 24) this.debris.splice(0, this.debris.length - 24);
  }

  nodesSnapshot() {
    return this.beams.map((b) => ({
      id: b.id,
      stress: Math.round(b.stress() * 100) / 100,
      pts: b.nodes().map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }))
    }));
  }
}
