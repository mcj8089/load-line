// src/ui/ui.js — 全部 UI 组件（HUD / 开屏 / 覆盖层 / 引导 / 提示）
// 原则：结构在 index.html，文字全部走 t()，样式全在 styles.css；不做分享面板。
import { t, applyStatic } from "core/i18n.js";

const $ = (id) => document.getElementById(id);

export class UI {
  constructor() {
    this.el = {
      boot: $("boot"), bootFill: $("boot-fill"), bootPct: $("boot-pct"), bootTip: $("boot-tip"),
      hud: $("hud"), level: $("hud-level"), score: $("hud-score"), coins: $("hud-coins"), goal: $("hud-goal"),
      barFill: $("hud-bar-fill"), hearts: $("hud-hearts"),
      load: $("hud-load"), loadFill: $("hud-load-fill"),
      keybar: $("keybar"), keyMove: $("keybar-move"), keyPause: $("keybar-pause"),
      hint: $("hint"), hintText: $("hint-text"),
      touch: $("touch"), padLeft: $("pad-left"), padRight: $("pad-right"),
      toast: $("toast"), banner: $("banner"),
      drawGuide: $("draw-guide"), drawGuidePath: $("draw-guide-path"), drawGuideTrail: $("draw-guide-trail"),
      drawGuideHand: $("draw-guide-hand"), drawGuideLabel: $("draw-guide-label"),
      menu: $("ov-menu"), pause: $("ov-pause"), over: $("ov-over"),
      overScore: $("over-score"), overBest: $("over-best"), overCoins: $("over-coins"),
      btnPlay: $("btn-play"), btnResume: $("btn-resume"), btnRetry: $("btn-retry"),
      btnHome: $("btn-home"), btnRevive: $("btn-revive"), btnDouble: $("btn-double"),
      btnAssist: $("btn-assist"), assistBadge: $("assist-badge"),
      btnPause: $("btn-pause"), btnSound: $("btn-sound"), menuTitle: $("menu-title"),
      btnUndo: $("btn-undo"), undoTag: $("undo-tag"),
      brief: $("brief"), briefTheme: $("brief-theme"), briefTitle: $("brief-title"),
      briefStory: $("brief-story"), briefRule: $("brief-rule")
    };
    this._handlers = new Map();
    this._bannerTimer = 0;
    this._toastTimer = 0;
    applyStatic(document);
    this._bind();
  }

  on(name, fn) {
    if (!this._handlers.has(name)) this._handlers.set(name, []);
    this._handlers.get(name).push(fn);
  }

  _emit(name, data) {
    for (const fn of this._handlers.get(name) || []) fn(data);
  }

  _bind() {
    const click = (el, name) => {
      if (!el) return;
      el.addEventListener("click", (e) => { e.preventDefault(); this._emit(name); });
    };
    click(this.el.btnPlay, "play");
    click(this.el.btnResume, "resume");
    click(this.el.btnRetry, "retry");
    click(this.el.btnHome, "home");
    click(this.el.btnRevive, "revive");
    click(this.el.btnDouble, "double");
    click(this.el.btnAssist, "assist");
    click(this.el.btnPause, "pause");
    click(this.el.btnSound, "sound");
    click(document.getElementById("btn-restart"), "restart");
    click(document.getElementById("btn-home-2"), "home");
    // 先墨按钮是双态：有梁可撤→undo；没梁可撤→restart（墨量见底时它自己切过去）
    click(this.el.btnUndo, "undowhatever");
    this.on("undowhatever", () => {
      const mode = (this.el.btnUndo && this.el.btnUndo.dataset.mode) || "undo";
      this._emit(mode === "restart" ? "restartLevel" : "undo");
    });
  }

  /** 关卡计量条：墨量（剩余可画长度）+ 载荷（实时挠度占断裂极限的比例） */
  setMeters({ ink = 0, inkMax = 1, load = 0, showLoad = false } = {}) {
    if (this.el.barFill) {
      const pct = Math.max(0, Math.min(1, ink / Math.max(1, inkMax)));
      this.el.barFill.style.width = `${pct * 100}%`;
      this.el.barFill.dataset.low = pct < 0.25 ? "1" : "0";
    }
    if (this.el.load) this.el.load.hidden = !showLoad;
    if (this.el.loadFill) {
      const pct = Math.max(0, Math.min(1, load));
      this.el.loadFill.style.width = `${pct * 100}%`;
      this.el.loadFill.dataset.hot = pct > 0.6 ? "1" : "0";
    }
  }

  // ---------------------------------------------------------------- 开屏
  /** 真实进度：0..1 → 数字百分比 + 进度条（禁止静态假进度） */
  setBoot(p) {
    const pct = Math.max(0, Math.min(1, Number(p) || 0));
    const n = Math.round(pct * 100);
    if (this.el.bootPct) this.el.bootPct.textContent = String(n);
    if (this.el.bootFill) this.el.bootFill.style.width = `${n}%`;
  }

  bootDone() {
    if (!this.el.boot) return;
    this.el.boot.classList.add("is-done");
    setTimeout(() => { this.el.boot.hidden = true; }, 500);
  }

  // ---------------------------------------------------------------- HUD
  showHud(on = true) {
    if (this.el.hud) this.el.hud.hidden = !on;
  }

  setHud({ level = 1, score = 0, coins = 0, caught = 0, goal = 1, lives = 3, maxLives = 3 } = {}) {
    if (this.el.level) this.el.level.textContent = String(level);
    if (this.el.score) this.el.score.textContent = String(score);
    if (this.el.coins) this.el.coins.textContent = String(coins);
    if (this.el.goal) this.el.goal.textContent = `${Math.min(caught, goal)}/${goal}`;
    if (this.el.barFill) this.el.barFill.style.width = `${Math.max(0, Math.min(1, caught / Math.max(goal, 1))) * 100}%`;
    if (this.el.hearts) {
      const shown = Math.max(maxLives, lives);
      if (this.el.hearts.childElementCount !== shown) {
        this.el.hearts.textContent = "";
        for (let i = 0; i < shown; i += 1) {
          const s = document.createElement("span");
          s.className = "heart";
          s.textContent = "♥";
          this.el.hearts.appendChild(s);
        }
      }
      [...this.el.hearts.children].forEach((s, i) => s.classList.toggle("is-off", i >= lives));
    }
  }

  /**
   * 助攻按钮三态（次数常显，用光不消失）：
   *   ready  有次数 → 徽标显示剩余数，点击消耗
   *   refill 用光且还有补充额度 → 徽标显示 +N，点击走激励视频
   *   empty  本局补充额度用尽 → 禁用，徽标显示 0
   */
  setAssist({ left = 0, canRefill = false, refillSize = 3 } = {}) {
    const btn = this.el.btnAssist;
    if (!btn) return;
    const state = left > 0 ? "ready" : canRefill ? "refill" : "empty";
    btn.dataset.state = state;
    btn.disabled = state === "empty";
    if (this.el.assistBadge) this.el.assistBadge.textContent = state === "refill" ? `+${refillSize}` : String(left);
    btn.setAttribute("aria-label", t(state === "refill" ? "btn.assistRefill" : "btn.assist", { n: state === "refill" ? refillSize : left }));
  }

  // ---------------------------------------------------------------- 覆盖层
  _open(el, on) {
    if (!el) return;
    el.classList.toggle("is-open", !!on);
  }

  showMenu(on) { this._open(this.el.menu, on); }
  showPause(on) { this._open(this.el.pause, on); }

  showOver({ score = 0, best = 0, coins = 0, canRevive = false, canDouble = false } = {}) {
    if (this.el.overScore) this.el.overScore.textContent = String(score);
    if (this.el.overBest) this.el.overBest.textContent = String(best);
    if (this.el.overCoins) this.el.overCoins.textContent = String(coins);
    if (this.el.btnRevive) this.el.btnRevive.hidden = !canRevive;
    if (this.el.btnDouble) this.el.btnDouble.hidden = !canDouble;
    this._open(this.el.over, true);
  }

  hideOver() { this._open(this.el.over, false); }
  hideAll() { this.showMenu(false); this.showPause(false); this.hideOver(); }

  // ---------------------------------------------------------------- 提示
  banner(text, ms = 1500) {
    if (!this.el.banner) return;
    this.el.banner.textContent = text;
    this.el.banner.classList.add("is-open");
    clearTimeout(this._bannerTimer);
    this._bannerTimer = setTimeout(() => this.el.banner.classList.remove("is-open"), ms);
  }

  toast(text, ms = 1800) {
    if (!this.el.toast) return;
    this.el.toast.textContent = text;
    this.el.toast.classList.add("is-open");
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => this.el.toast.classList.remove("is-open"), ms);
  }

  // ---------------------------------------------------------------- 新手引导
  /** 底部按键图例：随引导阶段出现/变淡/退出 */
  keybar(on, { dim = false } = {}) {
    if (!this.el.keybar) return;
    this.el.keybar.classList.toggle("is-open", !!on);
    this.el.keybar.classList.toggle("is-dim", !!dim);
    if (this.el.keyMove) this.el.keyMove.textContent = t("key.left");
    if (this.el.keyPause) this.el.keyPause.textContent = t("key.pause");
  }

  /** 游戏内手势提示：照做后由调用方关闭 */
  hint(on, text = "", { x = 640, y = 470 } = {}) {
    if (!this.el.hint) return;
    if (text && this.el.hintText) this.el.hintText.textContent = text;
    this.el.hint.style.left = `${x}px`;
    this.el.hint.style.top = `${y}px`;
    this.el.hint.classList.toggle("is-open", !!on);
  }

  // ------------------------------------------------ 首屏画梁引导（虚线 + 手势）
  /**
   * 新玩家进入时在断口上画一条虚线，用一只手指沿虚线来回走一遍，
   * 一眼就知道「从这里拖到那里」。画完第一根梁或超时后由调用方 drawGuide(false) 收起。
   * 坐标用的是舞台逻辑坐标（1280×720），与相机世界坐标同值，直接传 gap 端点即可。
   */
  drawGuide({ x1 = 0, y1 = 0, x2 = 0, y2 = 0, on = true, text = "" } = {}) {
    const root = this.el.drawGuide;
    if (!root) return;
    const stop = () => {
      if (this._guideRaf) cancelAnimationFrame(this._guideRaf);
      this._guideRaf = 0;
    };
    if (!on) {
      root.classList.remove("is-open");
      stop();
      setTimeout(() => { if (!root.classList.contains("is-open")) root.hidden = true; }, 280);
      return;
    }

    // 路径：起点→终点之间带一点下垂，形似即将画出来的梁
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2 + Math.max(14, Math.abs(x2 - x1) * 0.07);
    const d = `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`;
    const trail = this.el.drawGuideTrail;
    const path = this.el.drawGuidePath;
    if (path) path.setAttribute("d", d);
    if (trail) {
      trail.setAttribute("d", d);
      // 实迹长度用采样近似，控制「画到哪」
      let len = 0;
      let px = x1;
      let py = y1;
      for (let i = 1; i <= 24; i += 1) {
        const t = i / 24;
        const qx = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * cx + t * t * x2;
        const qy = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * cy + t * t * y2;
        len += Math.hypot(qx - px, qy - py);
        px = qx;
        py = qy;
      }
      this._guideLen = len;
      trail.style.strokeDasharray = `${len} ${len}`;
      trail.style.strokeDashoffset = String(len);
    }

    const label = this.el.drawGuideLabel;
    if (label) {
      label.textContent = text || "";
      label.style.left = `${cx}px`;
      label.style.top = `${Math.max(y1, y2) - 46}px`;
      label.hidden = !text;
    }

    root.hidden = false;
    requestAnimationFrame(() => root.classList.add("is-open"));

    const hand = this.el.drawGuideHand;
    const PRESS = 460;                        // 先在起点按住（让学生看懂「从这头起笔」）
    const DRAW = 1700;                        // 再沿虚线拖过去
    const HOLD = 560;                         // 末端停一下，然后重来
    const cycle = PRESS + DRAW + HOLD;
    const t0 = performance.now();
    const tick = (now) => {
      const el = (now - t0) % cycle;
      const raw = el < PRESS ? 0 : Math.min(1, (el - PRESS) / DRAW);
      const t = raw < 0.5 ? 2 * raw * raw : 1 - ((-2 * raw + 2) ** 2) / 2;   // ease-in-out
      const qx = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * cx + t * t * x2;
      const qy = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * cy + t * t * y2;
      const waiting = el < PRESS;
      const press = waiting ? 1.16 : raw < 1 ? 1 : 1.04;      // 起点按下去 → 拖行 → 末端轻抬
      if (hand) {
        hand.style.transform = `translate3d(${qx}px, ${qy}px, 0) scale(${press})`;
        hand.style.opacity = waiting || raw < 1 ? "1" : "0.55";
      }
      if (trail && this._guideLen) {
        trail.style.strokeDashoffset = String(this._guideLen * (1 - t));
        trail.style.opacity = t > 0.03 ? "0.7" : "0";
      }
      this._guideRaf = requestAnimationFrame(tick);
    };
    stop();
    this._guideRaf = requestAnimationFrame(tick);
  }

  setTouch(on) {
    if (this.el.touch) this.el.touch.classList.toggle("is-on", !!on);
  }

  /**
   * 先墨按钮两态：
   *   mode=undo 有梁可撤 → 橡皮，点了退回上一根的墨量
   *   mode=restart 没梁可撤（墨已见底、无处可退）→ 重开本关，别让玩家卡死
   *   empty=true 墨量见底时按钮发光 + 下面挂一行提示词
   */
  setUndoState({ mode = "undo", empty = false, label = "" } = {}) {
    const btn = this.el.btnUndo;
    if (!btn) return;
    btn.dataset.mode = mode;
    btn.dataset.empty = empty ? "1" : "0";
    // 开局没梁可撤、墨也不缺时整颗隐掉，别在 HUD 上摆一个按了没意义的按钮
    btn.dataset.show = mode === "undo" || empty ? "1" : "0";
    btn.setAttribute("aria-label", t(mode === "restart" ? "btn.restart" : "btn.undo"));
    if (this.el.undoTag) {
      // 徽章只报一个数：还剩多少墨（见底时是 0）。怎么做放在横幅里说。
      this.el.undoTag.textContent = empty ? String(label || 0) : "";
    }
  }

  /** 关卡简报：主题 / 关名 / 剧情 / 这关的规矩。5 秒后由调用方收起 */
  showBrief({ theme = "", title = "", story = "", rule = "" } = {}) {
    const el = this.el.brief;
    if (!el) return;
    if (this.el.briefTheme) this.el.briefTheme.textContent = theme;
    if (this.el.briefTitle) this.el.briefTitle.textContent = title;
    if (this.el.briefStory) this.el.briefStory.textContent = story;
    if (this.el.briefRule) this.el.briefRule.textContent = rule;
    el.hidden = false;
    // 下一帧再上 is-open，否则 hidden → 显示的过渡不会触发
    requestAnimationFrame(() => el.classList.add("is-open"));
  }

  hideBrief() {
    const el = this.el.brief;
    if (!el) return;
    el.classList.remove("is-open");
    setTimeout(() => { el.hidden = true; }, 260);
  }

  setMuted(muted) {
    document.body.classList.toggle("is-muted", !!muted);
    if (this.el.btnSound) {
      this.el.btnSound.setAttribute("aria-label", muted ? t("btn.soundOn") : t("btn.soundOff"));
    }
  }

  setTitle(text) {
    if (this.el.menuTitle) this.el.menuTitle.textContent = text;
  }

  /** 广告按钮可用性：频控外隐藏，点了没填充就提示，绝不白送奖励 */
  setAdButtons(canRevive, canDouble) {
    if (this.el.btnRevive) this.el.btnRevive.hidden = !canRevive;
    if (this.el.btnDouble) this.el.btnDouble.hidden = !canDouble;
  }
}
