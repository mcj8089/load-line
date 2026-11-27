// src/game/input.js — 键鼠 + 触屏统一输入：方向轴 + 画梁笔迹（设计坐标 1280×720）
// 玩法只读 axis / stroke，不关心来源是键盘、鼠标还是手指。
import { GAME } from "config/game.config.js";

const LEFT = new Set(["ArrowLeft", "a", "A"]);
const RIGHT = new Set(["ArrowRight", "d", "D"]);
const PAUSE = new Set(["Escape", "p", "P"]);
const UNDO = new Set(["z", "Z", "Backspace"]);

export class Input {
  constructor(stageEl, { onPause, onFirstAction, onStrokeStart, onStrokeEnd, onTap, onUndo } = {}) {
    this.stage = stageEl;
    this.onPause = onPause;
    this.onFirstAction = onFirstAction;
    this.onStrokeStart = onStrokeStart;
    this.onStrokeEnd = onStrokeEnd;
    this.onTap = onTap;
    this.onUndo = onUndo;
    this.keys = { left: false, right: false };
    this.pointer = { x: 0, y: 0, down: false, inside: false };
    this.stroke = [];             // 正在画的笔迹（设计坐标）
    this.used = false;
    this._bind();
  }

  get axis() {
    return (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
  }

  get dragging() { return this.pointer.down; }
  get pointerX() { return this.pointer.x; }
  get pointerY() { return this.pointer.y; }

  _markUsed() {
    if (this.used) return;
    this.used = true;
    if (this.onFirstAction) this.onFirstAction();
  }

  _toDesign(e) {
    // 渲染层铺满视口（背景出血），但相机固定让 720 设计高度贴满视口高度：
    // 所以可见的设计宽度 = 720 × 画布宽高比，指针要按这个矩形反算，否则宽屏上画梁会偏。
    const canvas = document.querySelector("#game-root canvas");
    const r = (canvas || this.stage).getBoundingClientRect();
    const vh = GAME.design.height;
    const vw = vh * (r.width / Math.max(r.height, 1));
    const nx = (e.clientX - r.left) / Math.max(r.width, 1) - 0.5;
    const ny = (e.clientY - r.top) / Math.max(r.height, 1);
    return { x: GAME.design.width / 2 + nx * vw, y: ny * vh };
  }

  _bind() {
    this._onKeyDown = (e) => {
      if (LEFT.has(e.key)) { this.keys.left = true; this._markUsed(); e.preventDefault(); }
      else if (RIGHT.has(e.key)) { this.keys.right = true; this._markUsed(); e.preventDefault(); }
      else if (PAUSE.has(e.key)) { if (this.onPause) this.onPause(); e.preventDefault(); }
      else if (UNDO.has(e.key)) { if (this.onUndo) this.onUndo(); e.preventDefault(); }
    };
    this._onKeyUp = (e) => {
      if (LEFT.has(e.key)) this.keys.left = false;
      else if (RIGHT.has(e.key)) this.keys.right = false;
    };
    this._onBlur = () => {
      this.keys.left = false;
      this.keys.right = false;
      this._cancelStroke();
    };
    window.addEventListener("keydown", this._onKeyDown);
    window.addEventListener("keyup", this._onKeyUp);
    window.addEventListener("blur", this._onBlur);

    const canvas = this._canvasEl();

    this._onDown = (e) => {
      if (e.target.closest && e.target.closest("button")) return;
      const cv = this._canvasEl();
      const p = this._toDesign(e);
      this.pointer.x = p.x;
      this.pointer.y = p.y;
      this.pointer.down = true;
      this.pointer.inside = true;
      this.stroke = [{ x: p.x, y: p.y }];
      this._markUsed();
      if (cv && cv.setPointerCapture && e.pointerId != null) {
        try { cv.setPointerCapture(e.pointerId); } catch (_) { /* 忽略 */ }
      }
      if (this.onStrokeStart) this.onStrokeStart(this.stroke[0]);
      e.preventDefault();
    };

    this._onMove = (e) => {
      const p = this._toDesign(e);
      this.pointer.x = p.x;
      this.pointer.y = p.y;
      if (!this.pointer.down) return;
      const last = this.stroke[this.stroke.length - 1];
      if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 5) {
        this.stroke.push({ x: p.x, y: p.y });
      }
    };

    this._onUp = () => {
      if (!this.pointer.down) return;
      this.pointer.down = false;
      const path = this.stroke.slice();
      this.stroke = [];
      if (path.length < 2) {
        if (this.onTap) this.onTap(path[0] || { x: this.pointer.x, y: this.pointer.y });
      } else if (this.onStrokeEnd) {
        this.onStrokeEnd(path);
      }
    };

    canvas.addEventListener("pointerdown", this._onDown);
    window.addEventListener("pointermove", this._onMove);
    window.addEventListener("pointerup", this._onUp);
    window.addEventListener("pointercancel", this._onUp);
    this._canvas = canvas;
  }

  /** 渲染画布（延迟取：boot 顺序上 canvas 可能晚于 Input 就绪） */
  _canvasEl() {
    return document.querySelector("#game-root canvas") || this.stage;
  }

  _cancelStroke() {
    this.pointer.down = false;
    this.stroke = [];
  }

  /** 触屏方向键（DOM 按钮）：按住生效，抬起失效 */
  bindPad(btn, dir) {
    if (!btn) return;
    const on = (e) => {
      e.preventDefault();
      this.keys[dir] = true;
      this._markUsed();
      btn.classList.add("is-on");
    };
    const off = () => { this.keys[dir] = false; btn.classList.remove("is-on"); };
    btn.addEventListener("pointerdown", on);
    btn.addEventListener("pointerup", off);
    btn.addEventListener("pointerleave", off);
    btn.addEventListener("pointercancel", off);
  }

  destroy() {
    window.removeEventListener("keydown", this._onKeyDown);
    window.removeEventListener("keyup", this._onKeyUp);
    window.removeEventListener("blur", this._onBlur);
    window.removeEventListener("pointermove", this._onMove);
    window.removeEventListener("pointerup", this._onUp);
    window.removeEventListener("pointercancel", this._onUp);
  }
}

/** 触摸设备才显示方向键（PC 用键盘/鼠标拖动） */
export function isTouchDevice() {
  return (navigator.maxTouchPoints || 0) > 0 || "ontouchstart" in window;
}
