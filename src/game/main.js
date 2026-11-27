// src/game/main.js — LOAD LINE 主玩法：三维场景 + 准静态梁 + 射线悬挂卡车
//
// 结构：Game（状态机） / Level（关卡实例，three 场景件 + 物理件） / BeamMesh（梁的可视化）
// 物理：World（刚体） + Truck（射线悬挂） + BeamSystem（准静态挠度梁）
import * as THREE from "three";
import { GAME } from "config/game.config.js";
import { LEVELS } from "config/levels.js";
import { storyOf } from "config/level-stories.js";
import { t, lang } from "core/i18n.js";
import { World, Body } from "game/physics2d.js";
import { BeamSystem, BEAM, resample, polyLength } from "game/beam.js";
import { Truck, TRUCK } from "game/truck.js";
import { Assist } from "core/assist.js";

const W = GAME.design.width;
const H = GAME.design.height;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

// ---------------------------------------------------------------- 机制注册表
// 每个名字都必须有真实实现：只写在关卡表里的机制等于换皮（check_delivery 会判）
const MECHANIC_HOOKS = {
  /** 基础：画一根梁，两端搭岸 */
  span(level, ctx) {
    ctx.softness = GAME.play.beamSoftness;
    return true;
  },
  /** 载荷表：HUD 显示实时挠度/应力 */
  loadMeter(level, ctx) {
    ctx.showLoad = true;
    return true;
  },
  /** 锚栓：梁端必须落在锚栓上才算焊住 */
  anchor(level, ctx) {
    ctx.bolts = level.bolts || [];
    return true;
  },
  /** 软绳：同样一笔，软度高得多，松着就等于没画 */
  slack(level, ctx) {
    ctx.softness = 1.45;
    ctx.rope = true;
    return true;
  },
  /** 旧裂梁：场上预置一段撑不住的梁，得先擦掉 */
  cut(level, ctx) {
    ctx.preset = level.preset || [];
    return true;
  },
  /** 支撑：助攻可在梁中段打一根支柱 */
  brace(level, ctx) {
    ctx.canBrace = true;
    return true;
  },
  /** 惯性：没有油门，只能靠坡度滑 */
  coast(level, ctx) {
    ctx.noThrottle = true;
    return true;
  },
  /** 打滑：盐壳摩擦低，猛给油只会空转 */
  slippery(level, ctx) {
    ctx.friction = level.slippery || 0.32;
    return true;
  },
  /** 焊接：消耗焊枪次数把接头焊死，梁几乎不弯 */
  weld(level, ctx) {
    ctx.weldLeft = level.weld || 0;
    return true;
  },
  /** 阵风：周期性横风推车 */
  gust(level, ctx) {
    ctx.gust = level.gust || 220;
    return true;
  },
  /** 冰面：低摩擦 + 缆更松（同一个笔迹要同时对付「滑」和「垂」） */
  ice(level, ctx) {
    ctx.friction = level.friction || 0.42;
    ctx.softness = 1.25;
    return true;
  },
  /** 热岩：热应力让挠度门槛收紧，同样的跨更早塌 */
  heat(level, ctx) {
    ctx.sagLimit = level.sagLimit || 0.19;
    return true;
  },
  /** 高原稀薄：驱动力打折，冲不上陡坡 */
  altitude(level, ctx) {
    ctx.driveScale = level.driveScale || 0.82;
    return true;
  },
  /** 抽空的泵：油门越踩越没劲，必须省着用 */
  drain(level, ctx) {
    ctx.throttleFade = true;
    return true;
  },
  /** 风暴：风是越刮越大的，后半程比前半程难 */
  storm(level, ctx) {
    ctx.windRamp = true;
    ctx.gust = level.gust || 220;
    return true;
  },
  /** 白茫茫：可见度最低 + 断裂门槛最严，一次都不能估错 */
  whiteout(level, ctx) {
    ctx.sagLimit = 0.18;
    ctx.gust = level.gust || 200;
    return true;
  }
};

/** 障碍物渲染规格（kind 必须在 src/ 里有真实实现） */
const OBSTACLE_ART = {
  crate: { mat: "wood", w: 56, h: 52, solid: true, role: "tool" },
  pallet: { mat: "wood", w: 84, h: 16, solid: false, role: "tool" },
  oil_drum: { mat: "steel", w: 44, h: 74, solid: true, role: "hazard" },
  sand_pile: { mat: "dirt", w: 120, h: 44, solid: true, role: "tool" },
  fence: { mat: "wood", w: 96, h: 60, solid: true, role: "block" },
  bolt_post: { mat: "steel", w: 26, h: 56, solid: false, role: "tool" },
  mud_pit: { mat: "dirt", w: 160, h: 18, solid: false, role: "hazard" }
};

const to3 = (x, y, z = 0) => new THREE.Vector3(x - W / 2, H / 2 - y, z);

// 相机在 z=CAM_Z 处看，可见高度固定 = 设计高度 720 → 屏幕像素与设计坐标一一对应
const CAM_Z = 900;
const FOV = (2 * Math.atan((H / 2) / CAM_Z) * 180) / Math.PI;

// ---------------------------------------------------------------- 贴图
function fallbackTexture(kind) {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d");
  const base = { dirt: "#6d6154", rock: "#5d6068", steel: "#6a6f74", concrete: "#8a8780", wood: "#7a5b3c" }[kind] || "#6f7276";
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i += 1) {
    const v = Math.random();
    g.fillStyle = `rgba(${v > 0.5 ? 255 : 0},${v > 0.5 ? 250 : 0},${v > 0.5 ? 240 : 0},${Math.random() * 0.16})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 3, 2 + Math.random() * 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

export class Game {
  constructor({ canvas, ui, audio, ads, animator, input = null, isTouch = false, viewport }) {
    this.canvas = canvas;
    this.ui = ui;
    this.audio = audio;
    this.ads = ads;
    this.animator = animator;
    this.input = input;
    this.isTouch = isTouch;
    this.viewport = viewport;
    this.state = "menu";
    this.levelIndex = 0;
    this.score = 0;
    this.coins = 0;
    this.stars = 0;
    this.runCoins = 0;
    this.best = this._loadBest();
    this.assist = new Assist(GAME.ads.assists);
    this.time = 0;
    this.hintTimer = 0;
    this.bannerTimer = 0;
    this.history = [];          // 画梁历史（undo / restartStep 用）
    this.lastStroke = null;
    this.clearTimer = 0;
    this.adsSinceClear = 0;

    this._initRenderer();
    this._initScene();
    this._loadTextures();
    this.loadLevel(0);
  }

  // ------------------------------------------------------------ 渲染基础
  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, GAME.design.maxPixelRatio));
    this.renderer.shadowMap.enabled = false;      // 手机端不跑实时阴影，用 AO 贴片替代
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.resize();
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xb9bfc4, 420, 1500);

    // 视口高度恒定对应 720 设计单位：指针映射才与画面严格一致（见 input.js: _toDesign）
    this.camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 1, 4000);
    this.camera.position.set(0, 0, 900);
    this.camera.lookAt(0, 0, 0);

    this.ambLight = new THREE.AmbientLight(0xc8d2dc, 1.7);
    this.scene.add(this.ambLight);
    const sun = new THREE.DirectionalLight(0xffe9cc, 2.1);
    sun.position.set(360, 620, 780);
    this.scene.add(sun);
    this.sunLight = sun;
    const rim = new THREE.DirectionalLight(0x9fb6c9, 0.8);
    rim.position.set(-420, -260, -300);
    this.scene.add(rim);
    this.rimLight = rim;

    // 天空：地平线色 = 雾色（否则远山会出现灰带硬边）
    const skyGeo = new THREE.SphereGeometry(1800, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.55);
    const skyCanvas = document.createElement("canvas");
    skyCanvas.width = 8;
    skyCanvas.height = 128;
    const sg = skyCanvas.getContext("2d");
    const grad = sg.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, "#8ea3b6");
    grad.addColorStop(0.62, "#bcc3c7");
    grad.addColorStop(1, "#c8cdd2");
    sg.fillStyle = grad;
    sg.fillRect(0, 0, 8, 128);
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    this.skyCanvas = skyCanvas;
    this.skyCtx = sg;
    this.skyTex = skyTex;
    this.sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }));
    this.scene.add(this.sky);

    // 背景板（按章节换图）
    this.bgMat = new THREE.MeshBasicMaterial({ color: 0x9aa0a6, fog: false, depthWrite: false });
    this.bg = new THREE.Mesh(new THREE.PlaneGeometry(3000, 1700), this.bgMat);
    this.bg.position.set(0, -120, -620);
    this.scene.add(this.bg);

    this.levelGroup = new THREE.Group();
    this.scene.add(this.levelGroup);
    this.debrisGroup = new THREE.Group();
    this.scene.add(this.debrisGroup);

    // 环境光遮蔽贴片：脚下一条暗边，把物件「踩」在地上
    this.aoTex = this._aoTexture();

    this.mats = {};
  }

  _aoTexture() {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const g = c.getContext("2d");
    const rg = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    rg.addColorStop(0, "rgba(0,0,0,0.55)");
    rg.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = rg;
    g.fillRect(0, 0, 64, 64);
    return new THREE.CanvasTexture(c);
  }

  _loadTextures() {
    const loader = new THREE.TextureLoader();
    this.tex = {};
    for (const [name, file] of Object.entries(GAME.images.textures || {})) {
      const fallback = fallbackTexture(name);
      this.tex[name] = fallback;
      loader.load(
        GAME.images.dir + file,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
          tex.anisotropy = 4;
          this.tex[name] = tex;
          this._refreshMaterials(name);
        },
        undefined,
        () => { /* 贴图缺失：保留程序化底纹，游戏照常可玩 */ }
      );
    }
    for (const file of GAME.images.backgrounds || []) {
      loader.load(GAME.images.dir + file, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        this.bgTextures = this.bgTextures || {};
        this.bgTextures[file] = tex;
        if (this.bgFile === file) {
          this.bgMat.map = tex;
          this.bgMat.color.set(0xffffff);
          this.bgMat.needsUpdate = true;
        }
      }, undefined, () => { /* 缺背景：用灰底兜住 */ });
    }
  }

  _mat(kind, repeat = 3, tint = 0xffffff) {
    const key = `${kind}:${repeat}:${tint}`;
    if (this.mats[key]) return this.mats[key];
    const map = (this.tex[kind] || fallbackTexture(kind)).clone();
    map.needsUpdate = true;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(repeat, repeat);
    const rough = kind === "steel" ? 0.55 : kind === "concrete" ? 0.92 : 0.85;
    const metal = kind === "steel" ? 0.55 : 0.05;
    this.mats[key] = new THREE.MeshStandardMaterial({ map, color: tint, roughness: rough, metalness: metal });
    this.matRegistry = this.matRegistry || new Map();
    this.matRegistry.set(key, { kind, repeat });
    return this.mats[key];
  }

  /** 把某个颜色压暗/提亮 k 倍（k<1 压暗），用于同色系的地面分层 */
  _shade(hex, k) {
    const c = new THREE.Color(hex == null ? 0x928d85 : hex);
    c.multiplyScalar(k);
    return c.getHex();
  }

  /** 贴图到位：就地换 map，不重建任何网格（重建会丢物理体与已收的星） */
  _refreshMaterials(kind) {
    if (!this.matRegistry || !this.tex[kind]) return;
    for (const [key, rec] of this.matRegistry) {
      if (rec.kind !== kind) continue;
      const m = this.mats[key];
      if (!m) continue;
      const map = this.tex[kind].clone();
      map.needsUpdate = true;
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(rec.repeat, rec.repeat);
      m.map = map;
      m.needsUpdate = true;
    }
  }

  resize() {
    if (!this.renderer) return;
    const cw = Math.max(1, this.canvas.clientWidth || W);
    const ch = Math.max(1, this.canvas.clientHeight || H);
    this.renderer.setSize(cw, ch, false);
    if (this.camera) {
      this.camera.aspect = cw / ch;
      this.camera.updateProjectionMatrix();
    }
  }

  // ------------------------------------------------------------ 关卡
  get level() { return LEVELS[this.levelIndex]; }

  loadLevel(index) {
    if (this._guideOn) this._hideGuide({ learned: false });   // 换关/重开时把虚线引导收掉
    this.levelIndex = clamp(index, 0, LEVELS.length - 1);
    const level = LEVELS[this.levelIndex];
    this.history = [];
    this.lastStroke = null;
    this.stars = 0;
    this.time = 0;
    this.clearTimer = 0;
    this.hintTimer = 0;
    this.briefTimer = 0;
    this.ink = level.budget || GAME.play.inkPerLevel;

    // 机制落地
    this.ctx = {
      softness: GAME.play.beamSoftness,
      showLoad: false,
      bolts: [],
      rope: false,
      preset: [],
      canBrace: false,
      noThrottle: false,
      friction: 0.75,
      weldLeft: 0,
      gust: 0,
      sagLimit: 0.24,
      driveScale: 1,
      throttleFade: false,
      windRamp: false,
      throttleHeat: 0
    };
    for (const lv of [level]) {
      if (lv.newMechanic && MECHANIC_HOOKS[lv.newMechanic]) MECHANIC_HOOKS[lv.newMechanic](lv, this.ctx);
      // 复用机制（关卡表只写一次名字，但参数要按关开关）
      if (!this.ctx.showLoad && this.isTaught("loadMeter", this.levelIndex)) this.ctx.showLoad = true;
      if (!this.ctx.canBrace && this.isTaught("brace", this.levelIndex)) this.ctx.canBrace = true;
      if (this.ctx.friction === 0.75 && this.isTaught("slippery", this.levelIndex) && lv.slippery) this.ctx.friction = lv.slippery;
      if (this.isTaught("coast", this.levelIndex) && lv.coast) this.ctx.noThrottle = true;
      if (this.isTaught("gust", this.levelIndex) && lv.gust) this.ctx.gust = lv.gust;
      if (this.isTaught("weld", this.levelIndex) && lv.weld) this.ctx.weldLeft = lv.weld;
      if (this.isTaught("slack", this.levelIndex) && lv.rope) { this.ctx.rope = true; this.ctx.softness = 1.45; }
      if (lv.bolts) this.ctx.bolts = lv.bolts;
      if (lv.preset) this.ctx.preset = lv.preset;
    }
    this.meterHold = 0;
    this.failedReason = "";

    // 清场
    this.levelGroup.clear();
    this.debrisGroup.clear();
    this.world = new World({ gravity: GAME.play.gravity, iterations: 12 });
    this.solids = [];
    this.bodies = [];
    this.beams = new BeamSystem(this.world, { gravity: GAME.play.gravity });
    this.beams.onBreak = (beam) => {
      this._flashBreak();
      this.audio.play("snap", { volume: 0.9 });
      this._bannerMsg(t("banner.broken"));
    };

    // 场景换肤：每关一套独立主题（天空渐变 / 雾色 / 地面色 / 主光 / 背景板）
    this._applyLevelTheme(level);

    this._buildPlatforms(level);
    this._buildObstacles(level);
    this._buildStars(level);
    this._buildFlag(level);
    this._buildPreset(level);
    this._buildSecret(level);

    // 卡车
    const startY = level.start.y - TRUCK.H / 2 - 2;
    this.truck = new Truck(this.world, level.start.x, startY);
    this._buildTruck();

    // 梁集合渲染
    this.beamMeshes = new Map();

    this._syncMeters(true);
    if (this.state !== "menu") {
      // 开场先报「这是哪儿、谁在说话、这关改了什么规矩」，然后才放难点提示
      const copy = storyOf(level.id, lang);
      if (this.ui.showBrief && copy) {
        this.ui.showBrief({
          theme: copy.theme,
          title: `LV ${level.id} · ${copy.name}`,
          story: copy.story,
          rule: `${copy.mechanic}　·　${copy.goal}`
        });
        this.briefTimer = 5.2;
        this.briefCopy = copy;
      }
      this.hintTimer = 0;
      if (!this.ui.showBrief) {
        this._bannerMsg(t("banner.level", { n: level.id }));
        this.ui.hint(true, t(level.hintKey || "hint.1"), { x: 640, y: 560 });
        this.hintTimer = 6;
      }
    }
    return level;
  }

  isTaught(mech, upto) {
    for (let i = 0; i <= upto; i += 1) {
      if (LEVELS[i].newMechanic === mech) return true;
    }
    return false;
  }

  /**
   * 每关一套独立主题：天空渐变、雾色、地面色、主光、背景板。
   *
   * 关键做法：不直接给每关写死雾色，而是给背景图叠一层「调色」(theme.tint)，雾色 =
   * 这张图地平线采样色 × 调色。这样无论怎么换色调，雾色永远等于图上地平线，不会出现灰带硬边。
   * 雾距也按真实深度给：背景板在 z=-620（距相机 ~1520），台地在 z=-120（~1030），
   * 所以雾的 near 必须放到 1500 以上，否则场景物件会被整体糊成剪影。
   */
  _applyLevelTheme(level) {
    const th = level.theme || {};
    const bgFile = th.bg || "bg_quarry.jpg";
    const HORIZON = {
      "bg_quarry.jpg": 0x7d867b, "bg_canyon.jpg": 0x6e3a25, "bg_flat.jpg": 0x617a81,
      "bg_yard.jpg": 0x7a8789, "bg_ice.jpg": 0xc0d8e8, "bg_lava.jpg": 0x2b303c,
      "bg_station.jpg": 0xc0b398, "bg_plateau.jpg": 0xb6cacf, "bg_snow.jpg": 0xcce3f2
    };
    const tin = new THREE.Color(th.tint != null ? th.tint : 0xffffff);
    const grade = tin.clone().multiplyScalar(th.tintScale != null ? th.tintScale : 1);
    const fogCol = new THREE.Color(HORIZON[bgFile] || 0x9aa0a6).multiply(grade);
    this.bgFile = bgFile;

    // 天空渐变：天顶也过一遍同一层调色，才不会出现「天上一个色、地平线另一个色」
    if (this.skyCtx) {
      const zen = new THREE.Color(th.sky && th.sky[0] ? th.sky[0] : "#8ea3b6").multiply(grade);
      const g = this.skyCtx.createLinearGradient(0, 0, 0, 128);
      g.addColorStop(0, `#${zen.getHexString()}`);
      g.addColorStop(0.62, `#${fogCol.getHexString()}`);
      g.addColorStop(1, `#${fogCol.getHexString()}`);
      this.skyCtx.fillStyle = g;
      this.skyCtx.fillRect(0, 0, 8, 128);
      this.skyTex.needsUpdate = true;
    }

    // 雾：颜色 = 图的地平线 × 调色；距离放到背景板之后，只在天与地衔接处轻微咬合
    if (this.scene.fog) {
      this.scene.fog.color.copy(fogCol);
      this.scene.fog.near = 1500;
      this.scene.fog.far = 3200;
    }

    // 背景板：叠调色（照片自带大气透视，调色只做冷暖/明度）
    if (this.bgTextures && this.bgTextures[bgFile]) {
      this.bgMat.map = this.bgTextures[bgFile];
      this.bgMat.color.copy(grade);
    } else {
      this.bgMat.map = null;
      this.bgMat.color.copy(fogCol);
    }
    this.bgMat.needsUpdate = true;
    // 光
    if (th.amb) {
      this.ambLight.color.set(th.amb.color);
      this.ambLight.intensity = th.amb.intensity;
    }
    if (th.sun) {
      this.sunLight.color.set(th.sun.color);
      this.sunLight.intensity = th.sun.intensity;
      const d = th.sun.dir || [-0.4, -0.9, 0.3];
      const len = Math.hypot(d[0], d[1], d[2]) || 1;
      this.sunLight.position.set((d[0] / len) * 900, (-d[1] / len) * 900, (d[2] / len) * 900 + 300);
    }
    if (th.accent != null) {
      this.rimLight.color.set(th.accent);
      this.rimLight.intensity = th.fog && th.fog < 0x404040 ? 0.35 : 0.55;
    }
    // 地面色：平台 / 顶板 / 断面都吃这一份 tint
    this.groundTint = th.ground != null ? th.ground : 0x928d85;
    this.themeAccent = th.accent != null ? th.accent : 0xff5637;
  }

  _bgForScene(scene) {
    if (scene === "canyon-span" || scene === "canyon-night") return "bg_canyon.jpg";
    if (scene === "salt-flat-depot" || scene === "salt-flat-storm") return "bg_flat.jpg";
    return "bg_quarry.jpg";
  }

  _buildPlatforms(level) {
    this.platformBodies = [];
    for (const p of level.platforms) {
      const body = new Body({ type: "box", x: p.x + p.w / 2, y: p.y + 70, w: p.w, h: 140, static: true, friction: this.ctx.friction, tag: "platform" });
      this.world.add(body);
      this.solids.push(body);
      this.platformBodies.push(body);

      const geo = new THREE.BoxGeometry(p.w, 140, 240);
      const tint = this.groundTint != null ? this.groundTint : 0x928d85;
      const mesh = new THREE.Mesh(geo, this._mat(p.mat || "rock", Math.max(3, Math.round(p.w / 130)), tint));
      mesh.position.copy(to3(p.x + p.w / 2, p.y + 70, -120));
      this.levelGroup.add(mesh);

      // 顶面薄板：与侧面错开材质，让边缘有一条明确的「路肩」；压暗一档，不再像贴了白瓷砖
      const cap = new THREE.Mesh(new THREE.BoxGeometry(p.w, 10, 240), this._mat("concrete", Math.max(3, Math.round(p.w / 140)), this._shade(this.groundTint, 0.86)));
      cap.position.copy(to3(p.x + p.w / 2, p.y + 5, -120));
      this.levelGroup.add(cap);

      // 顶面压边：一条深色窄条，把岸沿和天空切开（写实场景里全是靠这条线读「地面」
      const lip = new THREE.Mesh(new THREE.BoxGeometry(p.w, 4, 240), new THREE.MeshStandardMaterial({ color: 0x3a3630, roughness: 0.9, metalness: 0.05 }));
      lip.position.copy(to3(p.x + p.w / 2, p.y + 1, -118));
      this.levelGroup.add(lip);

      // 断面：平台两侧的碎岩（与平台同宽，不做外凸，避免断口出现「台阶」轮廓）
      for (const side of [0, 1]) {
        const rock = new THREE.Mesh(new THREE.BoxGeometry(20, 140, 240), this._mat("rock", 2, this._shade(this.groundTint, 0.62)));
        const rx = side === 0 ? p.x - 10 : p.x + p.w + 10;
        rock.position.copy(to3(rx, p.y + 70, -120));
        this.levelGroup.add(rock);
      }
    }
  }

  _buildObstacles(level) {
    this.obstacleMeshes = [];
    const list = level.obstacles || [];
    const count = list.length;
    for (let i = 0; i < count; i += 1) {
      const ob = list[i];
      const art = OBSTACLE_ART[ob.kind];
      if (!art) continue;
      // 数据里给了坐标就照坐标摆（否则按平台自动散布）；给了坐标的杂物不会压在起步点到断口那条线上
      const p = level.platforms[i % level.platforms.length];
      const x = ob.x != null ? ob.x : p.x + p.w * (0.24 + 0.5 * ((i * 37) % 100) / 100);
      const y = ob.y != null ? ob.y - art.h / 2 : p.y - art.h / 2;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(art.w, art.h, art.w * 0.9), this._mat(art.mat, 2, this._shade(this.groundTint, 0.9)));
      mesh.position.copy(to3(x, y, 6));
      this.levelGroup.add(mesh);
      this.obstacleMeshes.push(mesh);
      // 只有不带坐标的杂物才生成碰撞体：带坐标的是摆件（散布到车道上会把路封死）
      if (art.solid && ob.x == null) {
        const body = new Body({ type: "box", x, y, w: art.w, h: art.h, static: true, friction: 0.7, tag: ob.kind });
        this.world.add(body);
        this.solids.push(body);
      }
    }
    // 锚栓
    for (const b of this.ctx.bolts || []) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(7, 9, 54, 10), this._mat("steel", 2));
      post.position.copy(to3(b.x, b.y + 16, 8));
      this.levelGroup.add(post);
      const nut = new THREE.Mesh(new THREE.BoxGeometry(22, 10, 22), this._mat("steel", 1));
      nut.position.copy(to3(b.x, b.y - 6, 8));
      this.levelGroup.add(nut);
    }
  }

  /**
   * 关卡彩蛋：场上的一个小物件，车开过去才算「发现」。
   * 五个形状族覆盖 18 关的彩蛋（critter/panel/box/lamp/snowman），文案在 level-stories.js。
   */
  _buildSecret(level) {
    this.secretMesh = null;
    this.secretDone = false;
    const s = level.secret;
    if (!s) return;
    const accent = this.themeAccent != null ? this.themeAccent : 0xff5637;
    const g = new THREE.Group();
    const steel = this._mat("steel", 1, 0xb9b3a8);
    const dark = new THREE.MeshStandardMaterial({ color: 0x3b3a37, roughness: 0.75, metalness: 0.2 });
    if (s.kind === "critter") {
      const body = new THREE.Mesh(new THREE.SphereGeometry(15, 12, 10), dark);
      body.scale.set(1.5, 1, 1.1);
      g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(9, 10, 8), dark);
      head.position.set(13, 8, 0);
      g.add(head);
      const tail = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 3, 16, 6), dark);
      tail.position.set(-20, 6, 0);
      tail.rotation.z = 0.7;
      g.add(tail);
    } else if (s.kind === "panel") {
      const plate = new THREE.Mesh(new THREE.BoxGeometry(26, 32, 3), steel);
      plate.position.y = 16;
      g.add(plate);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 22, 6), this._mat("steel", 1));
      leg.position.y = 6;
      g.add(leg);
    } else if (s.kind === "box") {
      const b = new THREE.Mesh(new THREE.BoxGeometry(28, 22, 22), this._mat("wood", 1, 0xa89476));
      b.position.y = 11;
      g.add(b);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(30, 3, 24), steel);
      lid.position.y = 22;
      g.add(lid);
    } else if (s.kind === "lamp") {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 3.5, 46, 8), this._mat("steel", 1));
      post.position.y = 23;
      g.add(post);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(7, 10, 8), new THREE.MeshStandardMaterial({
        color: 0xffe6b0, emissive: accent, emissiveIntensity: 1.4, roughness: 0.4
      }));
      bulb.position.y = 48;
      g.add(bulb);
      this.secretBulb = bulb;
    } else {
      // snowman：三只轮胎堆出来的雪人 + 锚栓鼻子
      for (let i = 0; i < 3; i += 1) {
        const r = 13 - i * 3;
        const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), new THREE.MeshStandardMaterial({ color: 0xe8f2f8, roughness: 0.9 }));
        ball.position.y = 10 + i * 16;
        g.add(ball);
      }
      const nose = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.5, 10, 6), this._mat("steel", 1));
      nose.rotation.x = Math.PI / 2;
      nose.position.set(0, 42, 8);
      g.add(nose);
    }
    g.position.copy(to3(s.x, s.y - 6, 14));
    this.levelGroup.add(g);
    this.secretMesh = g;
  }

  _checkSecret() {
    const s = this.level && this.level.secret;
    if (!s || this.secretDone || !this.truck) return;
    const tx = this.truck.body.x;
    const ty = this.truck.body.y;
    if (Math.hypot(tx - s.x, ty - (s.y - 18)) > 58) return;
    this.secretDone = true;
    const reward = s.reward || 8;
    this.coins += reward;
    this.audio.play("star", { volume: 0.6 });
    const copy = storyOf(this.level.id, lang);
    this.ui.toast(copy && copy.secret ? `★ ${copy.secret}` : `★ +${reward}`, 2600);
    this._syncMeters(true);
    if (this.secretMesh) this.secretMesh.scale.setScalar(1.0);
  }

  _buildStars(level) {
    this.starMeshes = [];
    this.starTaken = [];
    for (const s of level.stars) {
      // 真正的五角星（挤出的金属星牌），比八面体一眼更像「金工件」
      const geo = this._starGeometry();
      const mat = new THREE.MeshStandardMaterial({
        color: 0xe8a23c, emissive: 0xff7a1f, emissiveIntensity: 0.85,
        roughness: 0.32, metalness: 0.85
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(to3(s.x, s.y, 10));
      this.levelGroup.add(mesh);
      this.starMeshes.push(mesh);
      this.starTaken.push(false);
    }
  }

  _starGeometry() {
    if (this.starGeo) return this.starGeo;
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i += 1) {
      const r = i % 2 === 0 ? 17 : 7;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) shape.moveTo(x, y); else shape.lineTo(x, y);
    }
    shape.closePath();
    this.starGeo = new THREE.ExtrudeGeometry(shape, { depth: 7, bevelEnabled: true, bevelSize: 1.6, bevelThickness: 1.6, bevelSegments: 1 });
    this.starGeo.center();
    return this.starGeo;
  }

  _buildFlag(level) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(4, 4, 120, 8), this._mat("steel", 1));
    pole.position.copy(to3(level.flag.x, level.flag.y - 60, 6));
    this.levelGroup.add(pole);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(56, 34), new THREE.MeshStandardMaterial({ color: 0xd8452f, roughness: 0.8, side: THREE.DoubleSide }));
    cloth.position.copy(to3(level.flag.x + 30, level.flag.y - 104, 6));
    this.levelGroup.add(cloth);
    this.flagCloth = cloth;
    this.flagPos = { x: level.flag.x, y: level.flag.y };
  }

  _buildPreset(level) {
    for (const seg of this.ctx.preset || []) {
      const pts = resample([{ x: seg.x1, y: seg.y1 }, { x: seg.x2, y: seg.y2 }], 16);
      const beam = this.beams.add(pts, { softness: 2.4, cracked: true, thickness: 16 });
      if (beam) beam.anchorTo(this.platformBodies);
    }
  }

  /** 怪物卡车：低模但件件齐全（车架/机盖/驾驶室/挡风玻璃/滚架/排气/大灯/悬挂/带花纹的越野胎）
   *  写实六律下「几何可以糙，材质与比例不能糙」——比例一旦不对，一眼就是玩具。 */
  _buildTruck() {
    if (this.truckMesh) this.levelGroup.remove(this.truckMesh);
    const g = new THREE.Group();
    const paint = new THREE.MeshStandardMaterial({ color: 0xc4471f, roughness: 0.34, metalness: 0.45 });
    const paintDark = new THREE.MeshStandardMaterial({ color: 0x8f3316, roughness: 0.42, metalness: 0.4 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x5a5f64, roughness: 0.42, metalness: 0.75 });
    const chrome = new THREE.MeshStandardMaterial({ color: 0xa8b0b6, roughness: 0.22, metalness: 0.9 });
    const rubber = new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.95, metalness: 0.02 });
    const tread = new THREE.MeshStandardMaterial({ color: 0x35383d, roughness: 0.88, metalness: 0.05 });
    const glass = new THREE.MeshStandardMaterial({ color: 0x25313a, roughness: 0.12, metalness: 0.6 });
    const lampMat = new THREE.MeshStandardMaterial({ color: 0xffe6b8, emissive: 0xffd48a, emissiveIntensity: 1.1, roughness: 0.4 });
    const tailMat = new THREE.MeshStandardMaterial({ color: 0xd0322c, emissive: 0x8a1512, emissiveIntensity: 0.9, roughness: 0.5 });

    const add = (mesh, x, y, z) => { mesh.position.set(x, y, z); g.add(mesh); return mesh; };
    const box = (w, h, d, mat) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);

    const halfW = TRUCK.W / 2;
    const halfH = TRUCK.H / 2;

    // 大梁：两根纵向钢梁贴在车底，车才不会像一块砖
    for (const zx of [-11, 11]) add(box(92, 6, 11, steel), 0, -halfH + 3, zx);
    add(box(96, 9, 52, paintDark), 0, -halfH + 10, 0);        // 底板
    add(box(100, 16, 58, paint), 0, 1, 0);                     // 主车厢（一条完整腰线）

    // 后斗：底板 + 三面围板（围板矮，比车顶低一截，侧影才有怪物卡车那种「敞着」的感觉）
    add(box(44, 3, 58, paintDark), -26, 10, 0);
    add(box(44, 4, 58, paint), -26, 13, 0);
    for (const [zz, d] of [[28, 4], [-28, 4]]) {
      add(box(44, 16, d, paintDark), -26, 6, zz);             // 侧围板
    }
    add(box(4, 18, 58, paintDark), -47, 5, 0);                // 尾板

    // 驾驶室：比主车厢窄、比车斗高，前挡风斜着立起来
    add(box(32, 20, 50, paint), -4, 15, 0);
    add(box(30, 3, 52, paintDark), -4, 26, 0);                // 车顶压条
    add(box(7, 15, 40, glass), 12, 17, 0).rotation.z = 0.18;   // 前挡风
    add(box(3, 12, 38, glass), -19.5, 16, 0);                  // 后窗
    for (const zz of [26, -26]) add(box(3, 8, 2, glass), 0, 18, zz);  // 侧窗

    // 机盖：比驾驶室低一头，中间起一条进气鼓包
    add(box(40, 10, 56, paint), 30, 6, 0);                     // 机盖
    add(box(20, 4, 30, steel), 30, 12, 0);                     // 进气鼓包
    add(box(4, 11, 50, new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.6, metalness: 0.6 })), 50, 5, 0); // 格栅

    // 滚架：车斗上四根竖管 + 顶部横管（怪物卡车最识别的一个轮廓）
    for (const zx of [-16, 16]) {
      for (const xx of [-44, -12]) add(box(4, 30, 4, steel), xx, 28, zx);
      add(box(34, 4, 4, steel), -28, 44, zx);
    }

    // 双排气筒（朝上），镀铬
    for (const zx of [-14, 14]) {
      const pipe = add(new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 32, 8), chrome), -12, 34, zx);
      add(new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 3, 8), steel), -12, 50, zx);
    }

    // 保险杠 / 大灯 / 尾灯
    add(box(8, 8, 52, steel), 52, -6, 0);
    add(box(6, 8, 50, steel), -52, -6, 0);
    for (const zx of [-16, 16]) add(box(4, 7, 9, lampMat), 51, 6, zx);
    for (const zx of [-16, 16]) add(box(3, 5, 7, tailMat), -52, 3, zx);

    // 轮眉：轮子上方一块弧形挡泥板（用扁圆柱切一半的做法太贵，用 3 段盒子拼出弧度）
    this.wheelMeshes = [];
    this.wheelAxis = [];        // 每个轮组对应哪个物理轮：0=后桥 1=前桥（物理只有两个轮，视觉四个）
    const wheelGeo = new THREE.CylinderGeometry(TRUCK.wheelRadius, TRUCK.wheelRadius, 20, 20);
    const rimGeo = new THREE.CylinderGeometry(11, 11, 21, 16);
    const hubGeo = new THREE.CylinderGeometry(4, 4, 23, 10);
    const lugGeo = new THREE.BoxGeometry(6, 4, 21);
    for (let i = 0; i < 2; i += 1) {
      const sx = i === 0 ? -1 : 1;
      // 一侧两个轮（近侧 + 远侧），共 4 个；转动量给同一个 wheelSpin
      const sideGroups = [];
      for (const sz of [-1, 1]) {
        // 近侧轮必须画在车身前面：车身前表面在 z≈29，轮胎若还在 z=±12 就整个被车壳吃掉
        //（这就是「只有后轮没有前轮」的真相：后轮露在车身轮廓外，前轮正好被机盖+保险杠压住）
        const zz = sz * 34;
        const wg = new THREE.Group();                  // 轮组：轮胎+轮毂+花纹一起转
        wg.position.set(sx * TRUCK.axleX, -TRUCK.axleY, zz);
        const tire = new THREE.Mesh(wheelGeo, rubber);
        tire.rotation.x = Math.PI / 2;
        wg.add(tire);
        const rim = new THREE.Mesh(rimGeo, steel);
        rim.rotation.x = Math.PI / 2;
        rim.position.z = sz * 1.2;
        wg.add(rim);
        const hub = new THREE.Mesh(hubGeo, chrome);
        hub.rotation.x = Math.PI / 2;
        hub.position.z = sz * 1.6;
        wg.add(hub);
        for (let k = 0; k < 8; k += 1) {               // 越野胎花纹
          const a = (k / 8) * Math.PI * 2;
          const lug = new THREE.Mesh(lugGeo, tread);
          lug.position.set(Math.cos(a) * (TRUCK.wheelRadius - 1), Math.sin(a) * (TRUCK.wheelRadius - 1), 0);
          lug.rotation.z = a;
          wg.add(lug);
        }
        g.add(wg);
        sideGroups.push(wg);
        // 悬挂：一根斜置减震筒，谁看都知道这车有行程
        const shock = add(new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 20, 6), chrome), sx * (TRUCK.axleX - 6), -TRUCK.axleY + 12, zz * 0.6);
        shock.rotation.z = sx > 0 ? 0.32 : -0.32;
      }
      this.wheelMeshes.push(...sideGroups);
      for (let k = 0; k < sideGroups.length; k += 1) this.wheelAxis.push(i);
      // 轮眉
      add(box(30, 4, 26, paintDark), sx * TRUCK.axleX, -TRUCK.axleY + TRUCK.wheelRadius + 3, 0);
      add(box(8, 8, 26, paintDark), sx * TRUCK.axleX + (sx > 0 ? 15 : -15), -TRUCK.axleY + TRUCK.wheelRadius - 1, 0);
    }

    if (this.level.cargo) {
      const cargo = new THREE.Mesh(new THREE.BoxGeometry(34, 24, 42), this._mat("wood", 2));
      cargo.position.set(-26, 26, 0);
      g.add(cargo);
      this.cargoMesh = cargo;
    } else {
      this.cargoMesh = null;
    }
    // 接地阴影：只留轮子底下一道薄暗带（原来 34 高的竖片正好压在轮胎上，把轮子糊成一团灰）
    const ao = new THREE.Mesh(new THREE.PlaneGeometry(TRUCK.W * 1.5, 12), new THREE.MeshBasicMaterial({ map: this.aoTex, transparent: true, depthWrite: false, opacity: 0.5 }));
    ao.position.set(0, -TRUCK.H / 2 - TRUCK.axleY - 1, 0);
    g.add(ao);

    g.position.copy(to3(this.truck.x, this.truck.y, 12));
    this.levelGroup.add(g);
    this.truckMesh = g;
  }

  // ------------------------------------------------------------ 画梁
  onStrokeStart() {
    if (this.state !== "play") return;
    if (this._guideOn) this._hideGuide();      // 一动手就把虚线引导收掉，把画面还给玩家
    this.audio.play("weld", { volume: 0.25 });
  }

  onStrokeEnd(path) {
    if (this.state !== "play") return;
    const cost = polyLength(path);
    // 三段式反馈：太短 / 墨见底 / 这根画不起。统统给出「还剩多少、差多少、怎么拿回来」
    if (cost < BEAM.minLen) {
      this._bannerMsg(t("banner.tooShort", { min: Math.round(BEAM.minLen) }));
      return;
    }
    const left = Math.max(0, Math.round(this.ink));
    if (left <= 0) {
      this._bannerMsg(t("banner.inkGone"));
      this.audio.play("erase", { volume: 0.4 });
      this._syncMeters(true);
      return;
    }
    if (cost > this.ink + 4) {
      // 墨量不足：直接拒绝，不做半根梁（免得玩家以为画成功）
      this._bannerMsg(t("banner.inkNeed", { need: Math.round(cost), left }));
      this.audio.play("erase", { volume: 0.4 });
      this._syncMeters(true);
      return;
    }
    const pts = resample(path, 14);
    const beam = this.beams.add(pts, { softness: this.ctx.softness, thickness: 20, sagLimit: this.ctx.sagLimit });
    if (!beam) return;
    beam.anchorTo(this.platformBodies);
    if (this.ctx.bolts.length) {
      for (const i of [0, beam.n - 1]) {
        const nd = beam.path[i];
        for (const b of this.ctx.bolts) {
          if (Math.hypot(nd.x - b.x, nd.y - b.y) < 34) nd.pinned = true;
        }
      }
    }
    if (!beam.anchored) {
      this._bannerMsg(t("banner.unanchored"));
    }
    this.ink -= cost;
    this.lastStroke = beam;
    this.history.push({ beam, cost });
    this.audio.play("weld", { volume: 0.5 });
    this._syncMeters(true);
  }

  /** 橡皮：擦掉最近一根梁，墨量全额退回（这是「墨见底后唯一的活路」，HUD 上有常驻入口） */
  undo() {
    const rec = this.history.pop();
    if (!rec) return false;
    this.beams.remove(rec.beam);
    this.ink = Math.min(this.level.budget, this.ink + rec.cost);
    this.audio.play("erase", { volume: 0.5 });
    this.ui.toast(t("toast.undo", { n: Math.round(rec.cost) }), 1400);
    this._syncMeters(true);
    return true;
  }

  /** 关卡内回到起始状态（不换关、不扣分） */
  restartStep() {
    this.loadLevel(this.levelIndex);
    this.state = "play";
    return true;
  }

  /** 提示：高亮薄弱点（本关关键跨距） */
  hint() {
    if (!this.level) return;
    const gaps = this._gaps();
    const widest = gaps.reduce((a, b) => (b.w > a.w ? b : a), { w: 0, x: 640, y: 500 });
    this.ui.hint(true, t(this.level.hintKey || "hint.1"), { x: clamp(widest.x, 200, 1080), y: clamp(widest.y - 70, 120, 620) });
    this.hintTimer = 8;
    return widest;
  }

  /** 助攻：把最宽断口在上面标出来（不是代画，只给位置） */
  assistAction() {
    if (this.state !== "play" && this.state !== "pause") return;
    if (this.assist.use()) {
      this.hint();
      this.ui.toast(t("toast.assistUsed"), 1400);
      this._syncAssist();
      return;
    }
    // 次数用光 → 走激励视频补充；没广告就不给，绝不白送
    Promise.resolve(this.ads.rewarded(GAME.ads.assist)).then((granted) => {
      if (!granted) {
        this.ui.toast(t("toast.adFail"), 1600);
        this._syncAssist();
        return;
      }
      if (this.assist.refill()) {
        this.ui.toast(t("assist.refill", { n: this.assist.cfg.refill }), 1600);
      }
      this._syncAssist();
    });
    this._syncAssist();
  }

  _syncAssist() {
    const s = this.assist.snapshot();
    this.ui.setAssist({ left: s.left, canRefill: s.canRefill, refillSize: s.refillSize });
  }

  _gaps() {
    const out = [];
    const plats = this.level.platforms;
    for (let i = 0; i < plats.length - 1; i += 1) {
      const a = plats[i];
      const b = plats[i + 1];
      out.push({ x: (a.x + a.w + b.x) / 2, y: Math.min(a.y, b.y), w: b.x - (a.x + a.w) });
    }
    return out.length ? out : [{ x: 640, y: 500, w: 0 }];
  }

  // ------------------------------------------------------------ 状态机
  startRun() {
    this.state = "play";
    this.score = 0;
    this.coins = 0;
    this.runCoins = 0;
    this.levelIndex = 0;
    this.assist.reset();
    this.ads.newRun?.();
    this.ui.hideAll();
    this.ui.showHud(true);
    this.ui.keybar(false);
    this.loadLevel(0);
    this._syncAssist();
    this.ui.setHud({ level: this.level.id, score: this.score, coins: this.coins, caught: 0, goal: this.level.stars.length, lives: 0, maxLives: 0 });
    this._bannerMsg(t("banner.level", { n: this.level.id }));
    if (this.level.tutorial) {
      // 首次进入先上「虚线 + 手势」画梁引导；收起后再跑文案 tips，避免两套提示同时抢眼
      if (this._firstRunGuide()) this._pendingTutorial = true;
      else this._tutorial();
    }
  }

  /** 首次进入的画梁引导：断口上一条流动虚线 + 一只手指沿它走一遍。画过梁就不再出现 */
  _firstRunGuide() {
    if (this.state !== "play" || this.levelIndex !== 0) return false;
    let seen = false;
    try { seen = localStorage.getItem("loadline.tut.v1") === "1"; } catch (_) { seen = false; }
    if (seen) return false;
    const gaps = this._gaps().filter((g) => g.w > 0);
    const gap = gaps[0] || this._widestGapAhead();
    if (!gap) return false;
    const left = this.level.platforms[0];
    const x1 = left ? left.x + left.w + 8 : gap.x - gap.w / 2 + 8;
    const x2 = x1 + Math.max(40, gap.w - 16);
    this.ui.drawGuide({
      x1, y1: gap.y - 12, x2, y2: gap.y - 12,
      on: true,
      text: t(this.isTouch ? "guide.drawTouch" : "guide.draw")
    });
    this.ui.hint(false);
    this._guideOn = true;
    clearTimeout(this._guideTimer);
    this._guideTimer = setTimeout(() => this._hideGuide(), 12000);   // 一直不画也会自己退场，不挡视线
    return true;
  }

  _hideGuide({ learned = true } = {}) {
    if (!this._guideOn) return;
    this._guideOn = false;
    clearTimeout(this._guideTimer);
    this.ui.drawGuide({ on: false });
    if (learned) {
      try { localStorage.setItem("loadline.tut.v1", "1"); } catch (_) { /* 隐私模式忽略 */ }
    }
    if (this._pendingTutorial) {
      this._pendingTutorial = false;
      this._tutorial();
    }
  }

  _tutorial() {
    const tips = this.isTouch
      ? ["guide.drawTouch", "guide.ink", "guide.stars", "guide.flag"]
      : ["guide.drive", "guide.draw", "guide.ink", "guide.stars"];
    let step = 0;
    const next = () => {
      if (this.state !== "play" || this.levelIndex !== 0) return;
      if (step >= tips.length) { this.ui.keybar(false); return; }
      this.ui.hint(true, t(tips[step]), { x: 640, y: 520 });
      step += 1;
      setTimeout(next, 2600);
    };
    next();
  }

  pause() {
    if (this.state !== "play" && this.state !== "clear") return;
    this.prevState = this.state;       // 结算面板上也能暂停：回来时还停在结算，不吞掉过关
    this.state = "pause";
    this.ui.showPause(true);
  }

  resume() {
    if (this.state !== "pause") return;
    this.state = this.prevState || "play";
    this.prevState = null;
    this.ui.showPause(false);
  }

  togglePause() {
    if (this.state === "play") this.pause();
    else if (this.state === "pause") this.resume();
  }

  revive() {
    Promise.resolve(this.ads.rewarded(GAME.ads.revive)).then((granted) => {
      if (!granted) { this.ui.toast(t("toast.adFail"), 1600); return; }
      this._respawn();
    });
  }

  _respawn() {
    this.state = "play";
    this.ui.hideOver();
    this.ui.showHud(true);
    const startY = this.level.start.y - TRUCK.H / 2 - 2;
    this.truck.reset(this.level.start.x, startY);
    this._buildTruck();
    this.ui.banner(t("ad.revive.title"), 1200);
  }

  doubleCoins() {
    Promise.resolve(this.ads.rewarded(GAME.ads.doubleCoins)).then((granted) => {
      if (!granted) { this.ui.toast(t("toast.adFail"), 1600); return; }
      this.coins *= 2;                    // 广告奖励到账才翻倍，没到账绝不白送
      this.ui.setHud({ level: this.level.id, score: this.score, coins: this.coins, caught: this.stars, goal: 3, lives: 0, maxLives: 0 });
      this.ui.toast(t("ad.double.title"), 1400);
    });
  }

  levelClear() {
    const level = this.level;
    const timeBonus = Math.max(0, Math.round((level.parTimeSec || 60) - this.time) * 3);
    this.score += GAME.play.clearBonus + timeBonus + this.stars * GAME.play.starScore;
    this.ui.banner(t("banner.clear"), 1400);
    this.audio.play("win");
    this.ads.levelCleared?.(this._funnelPayload());
    this.adsSinceClear += 1;
    if (this.adsSinceClear >= 3 && level.id > GAME.ads.interstitial.skipFirstLevels) {
      this.adsSinceClear = 0;
      this.ads.interstitial(GAME.ads.stageClear);
    }
    this.state = "clear";
    this.clearTimer = 1.4;
  }

  _funnelPayload() {
    return {
      slug: GAME.slug,
      level: this.level.id,
      scene: this.level.scene,
      score: this.score,
      stars: this.stars,
      seconds: Math.round(this.time),
      inkLeft: Math.round(this.ink),
      beams: this.beams.beams.length
    };
  }

  gameOver(reason = "") {
    this.state = "over";
    this.best = Math.max(this.best, this.score);
    this._saveBest(this.best);
    this.runCoins += this.coins;
    this.audio.play("fail");
    this.ads.gameOver?.(this._funnelPayload());
    this.ui.showHud(false);
    this.ui.showOver({
      score: this.score,
      best: this.best,
      coins: this.coins,
      canRevive: this.ads.canShow(GAME.ads.revive),
      canDouble: this.ads.canShow(GAME.ads.doubleCoins) && this.coins > 0
    });
    if (reason) this.ui.banner(reason, 1200);
  }

  // ------------------------------------------------------------ 主循环
  update(dt) {
    this.time += dt;
    if (this.iFrame > 0) this.iFrame -= dt;

    if (this.state === "clear") {
      this.clearTimer -= dt;
      if (this.clearTimer <= 0) {
        if (this.levelIndex + 1 < LEVELS.length) {
          this.state = "play";
          this.loadLevel(this.levelIndex + 1);
          this.ui.setHud({ level: this.level.id, score: this.score, coins: this.coins, caught: 0, goal: 3, lives: 0, maxLives: 0 });
        } else {
          this.gameOver();
        }
      }
    }

    if (this.state === "play") this._stepPhysics(dt);
    if (this.state === "play") this._checkSecret();

    // 场景动画：星自转、旗飘、轮子转
    const rt = this.time;
    for (let i = 0; i < (this.starMeshes || []).length; i += 1) {
      const m = this.starMeshes[i];
      if (this.starTaken[i]) continue;
      m.rotation.y = rt * 1.6 + i;
      m.position.z = 10 + Math.sin(rt * 1.8 + i * 2) * 8;
    }
    if (this.flagCloth) this.flagCloth.rotation.y = Math.sin(rt * 2.4) * 0.22;
    if (this.briefTimer > 0 && this.state === "play") {
      this.briefTimer -= dt;
      if (this.briefTimer <= 0) {
        if (this.ui.hideBrief) this.ui.hideBrief();
        const copy = this.briefCopy;
        if (copy && copy.challenge) {
          this.ui.hint(true, copy.challenge, { x: 640, y: 566 });
          this.hintTimer = 7;
        }
      }
    }
    if (this.hintTimer > 0) {
      this.hintTimer -= dt;
      if (this.hintTimer <= 0) this.ui.hint(false);
    }
  }

  _stepPhysics(dt) {
    const truck = this.truck;
    const axis = this.input ? this.input.axis : 0;
    let drive = this.ctx.driveScale || 1;
    if (this.ctx.throttleFade) {
      // 抽干的油泵：一直踩着会热衰减，松脚才回劲
      this.ctx.throttleHeat = axis === 0
        ? Math.max(0, this.ctx.throttleHeat - dt * 1.6)
        : Math.min(1.3, this.ctx.throttleHeat + dt * 0.55);
      drive *= Math.max(0.35, 1 - this.ctx.throttleHeat * 0.45);
    }
    if (this.ctx.noThrottle) {
      truck.throttle = 0;
    } else {
      truck.throttle = axis === 0 ? 0 : axis * drive;
    }
    truck.brake = axis === 0 ? false : false;

    // 阵风（风暴关越刮越大）
    let gust = 0;
    if (this.ctx.gust) {
      const amp = this.ctx.gust * (this.ctx.windRamp ? 1 + Math.min(1, this.time / 26) * 0.9 : 1);
      const phase = Math.sin(this.time * 1.05);
      gust = phase > 0.35 ? amp * (phase - 0.35) : 0;
    }

    // 定步长：物理与梁求解都用同一 dt，避免不同帧率下断裂点漂移
    const steps = Math.max(1, Math.min(4, Math.round(dt / (1 / 90))));
    const h = dt / steps;
    for (let k = 0; k < steps; k += 1) {
      truck.update(h, { solids: this.solids, beams: this.beams.beams });
      if (gust) truck.body.vx += gust * h / TRUCK.mass * 900;
      this.world.step(h);
      this.beams.step(h, this.bodies.length ? this.bodies : [truck.body]);
      this.time += 0;
    }

    // 同步卡车位姿
    if (this.truckMesh) {
      this.truckMesh.position.copy(to3(truck.x, truck.y, 12));
      this.truckMesh.rotation.z = -truck.angle;
      for (let i = 0; i < this.wheelMeshes.length; i += 1) {
        // 4 个轮组共 2 个物理轮：以前直接取 wheelSpin[i]，i≥2 拿到 undefined → NaN → 前轮整组消失
        const spin = truck.wheelSpin[this.wheelAxis[i] ?? 0];
        this.wheelMeshes[i].rotation.z = Number.isFinite(spin) ? -spin : 0;
      }
    }

    this._syncBeamMeshes();

    // 引擎声：按速度变调，10Hz 节流（每帧改 rate 会糊）
    this.engineTick = (this.engineTick || 0) + dt;
    if (this.engineTick > 0.1) {
      this.engineTick = 0;
      const speed = Math.abs(truck.body.vx);
      this.audio.engine?.(axis !== 0 || speed > 40, 0.85 + (speed / TRUCK.maxSpeed) * 1.15);
    }

    // 收星
    for (let i = 0; i < this.starMeshes.length; i += 1) {
      if (this.starTaken[i]) continue;
      const s = this.level.stars[i];
      if (Math.hypot(truck.x - s.x, truck.y - s.y) < 46) {
        this.starTaken[i] = true;
        this.stars += 1;
        this.score += GAME.play.starScore;
        this.coins += GAME.play.coinPerStar;
        this.audio.play("star", { volume: 0.6 });
        this.ui.setHud({ level: this.level.id, score: this.score, coins: this.coins, caught: this.stars, goal: 3, lives: 0, maxLives: 0 });
      }
    }

    // 到旗
    if (Math.hypot(truck.x - this.flagPos.x, truck.y - this.flagPos.y) < 70) this.levelClear();

    // 掉下去 / 翻车
    if (truck.y > GAME.play.fallY) this.gameOver(t("banner.failed"));
    else if (Math.abs(truck.angle) > GAME.play.flipAngle) this.gameOver(t("banner.failed"));

    this._syncMeters(false);
  }

  _syncBeamMeshes() {
    for (const beam of this.beams.beams) {
      let mesh = this.beamMeshes.get(beam);
      if (!mesh) {
        mesh = this._makeBeamMesh();
        this.beamMeshes.set(beam, mesh);
        this.levelGroup.add(mesh);
      }
      this._updateBeamMesh(mesh, beam);
    }
    for (const [beam, mesh] of this.beamMeshes) {
      if (beam.removed || beam.broken || beam.fellOut) {
        this.levelGroup.remove(mesh);
        mesh.geometry.dispose();
        this.beamMeshes.delete(beam);
        continue;
      }
      if (beam.cracked) mesh.material.color.set(0x9b6152);
      else if (beam.strainWarn) mesh.material.color.set(0xffa75c);
      else mesh.material.color.set(0xffffff);
    }
    // 碎片
    if (this.beams.debris.length) {
      for (const d of this.beams.debris) {
        if (d.mesh) continue;
        const geo = new THREE.BoxGeometry(1, 1, 1);
        const mesh = new THREE.Mesh(geo, this._mat("steel", 1));
        this.debrisGroup.add(mesh);
        d.mesh = mesh;
      }
      for (const d of this.beams.debris) {
        if (!d.mesh) continue;
        const yOff = d.y;
        const a = d.pts[0];
        const b = d.pts[d.pts.length - 1];
        d.mesh.scale.set(Math.max(6, Math.abs(b.x - a.x)), 12, 10);
        d.mesh.position.copy(to3((a.x + b.x) / 2, (a.y + b.y) / 2 + yOff, 6));
        d.mesh.material = this._mat("steel", 1);
      }
    }
  }

  _makeBeamMesh() {
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(120 * 2 * 3);
    // 顶点色：上排亮、下排暗 → 2D 带子也能读成一根有厚度、被光打在上面的钢梁
    const col = new Float32Array(120 * 2 * 3);
    for (let i = 0; i < 120; i += 1) {
      col[i * 6 + 0] = 0.66; col[i * 6 + 1] = 0.69; col[i * 6 + 2] = 0.72;
      col[i * 6 + 3] = 0.20; col[i * 6 + 4] = 0.22; col[i * 6 + 5] = 0.24;
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    const idx = [];
    for (let i = 0; i < 119; i += 1) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(idx);
    geo.setDrawRange(0, 0);
    const mat = new THREE.MeshStandardMaterial({
      map: this._steelMap(), color: 0xffffff, vertexColors: true,
      roughness: 0.42, metalness: 0.65, side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    return mesh;
  }

  /** 钢梁贴图：沿长度方向的拉丝 + 侧向锈迹，避免整根梁是一块纯色板 */
  _steelMap() {
    if (this.beamTex) return this.beamTex;
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 16;
    const g2 = c.getContext("2d");
    g2.fillStyle = "#5f676d";
    g2.fillRect(0, 0, 64, 16);
    for (let i = 0; i < 220; i += 1) {
      const y = Math.random() * 16;
      g2.fillStyle = `rgba(${Math.random() > 0.5 ? "255,255,255" : "0,0,0"},${0.04 + Math.random() * 0.12})`;
      g2.fillRect(Math.random() * 64, y, 2 + Math.random() * 14, 1);
    }
    for (let i = 0; i < 26; i += 1) {
      g2.fillStyle = `rgba(150,86,44,${0.05 + Math.random() * 0.15})`;
      g2.fillRect(Math.random() * 64, Math.random() * 16, 3 + Math.random() * 8, 1 + Math.random() * 2);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(6, 1);
    this.beamTex = t;
    return t;
  }

  _updateBeamMesh(mesh, beam) {
    const arr = mesh.geometry.attributes.position.array;
    const nodes = beam.nodes();
    const th = beam.thickness / 2;
    for (let i = 0; i < nodes.length; i += 1) {
      const p = nodes[i];
      const q = nodes[Math.min(i + 1, nodes.length - 1)];
      const r = nodes[Math.max(i - 1, 0)];
      const dx = q.x - r.x;
      const dy = q.y - r.y;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len;
      const ny = dx / len;
      const o = i * 6;
      arr[o + 0] = p.x - W / 2 + nx * th;
      arr[o + 1] = H / 2 - (p.y + ny * th);
      arr[o + 2] = 4;
      arr[o + 3] = p.x - W / 2 - nx * th;
      arr[o + 4] = H / 2 - (p.y - ny * th);
      arr[o + 5] = 4;
    }
    mesh.geometry.attributes.position.needsUpdate = true;
    mesh.geometry.setDrawRange(0, Math.max(0, (nodes.length - 1) * 6));
    mesh.geometry.computeBoundingSphere();
  }

  _syncMeters(force) {
    if (!this.beams) return;
    const beam = this.beams.beams[0];
    let sagPct = 0;
    for (const b of this.beams.beams) {
      const d = b.deflection();
      sagPct = Math.max(sagPct, d.max / Math.max(1, b.span));
    }
    this.loadPct = clamp(sagPct / (this.ctx.sagLimit || 0.24), 0, 1);
    if (this.meterHold > 0) this.meterHold -= 1;
    if (force || this.loadPct > 0.02) this.meterHold = 6;
    if (this.ui.setMeters) {
      this.ui.setMeters({
        ink: Math.max(0, Math.round(this.ink)),
        inkMax: this.level.budget,
        load: this.loadPct,
        showLoad: this.ctx.showLoad || this.loadPct > 0.35
      });
    }
    if (beam && beam.stress && this.loadPct > 0.7) beam.strainWarn = true;
    // 先墨按钮：还有梁可撤就是橡皮，否则是重开本关；墨见底时点亮提示
    if (this.ui.setUndoState) {
      const canUndo = this.history.length > 0;
      const empty = this.ink < Math.max(BEAM.minLen, 40);
      this.ui.setUndoState({ mode: canUndo ? "undo" : "restart", empty, label: Math.max(0, Math.round(this.ink)) });
    }
  }

  _flashBreak() {
    this.shake = 0.5;
  }

  _bannerMsg(text) {
    this.ui.banner(text, 1500);
  }

  render() {
    if (!this.renderer) return;
    // 断梁时相机轻抖（幅度小、衰减快，不做全屏 postprocess）
    if (this.shake > 0) {
      this.shake -= 0.016;
      const s = Math.max(0, this.shake) * 6;
      this.camera.position.set(Math.sin(this.time * 70) * s, Math.cos(this.time * 61) * s, 900);
    }
    this.renderer.render(this.scene, this.camera);
  }

  snapshot() {
    const truck = this.truck;
    const startX = this.level.start.x;
    const endX = this.level.flag.x;
    const progress = clamp((truck ? truck.x - startX : 0) / Math.max(1, endX - startX), 0, 1);
    const gap = this._widestGapAhead();
    return {
      state: this.state,
      level: this.level.id,
      levelIndex: this.levelIndex,
      score: this.score,
      coins: this.coins,
      stars: this.stars,
      caught: this.stars,
      goal: 3,
      progress: +progress.toFixed(3),
      ink: Math.round(this.ink),
      load: +(this.loadPct || 0).toFixed(3),
      beams: this.beams.beams.length,
      beamDebris: this.beams.debris.length,
      beamInfo: this.beams.beams.map((b) => ({
        n: b.n,
        anchored: !!b.anchored,
        stress: +b.stress().toFixed(3),
        sag: Math.round(b.deflection().max)
      })),
      needsBeam: this.beams.beams.length === 0,
      gap,
      player: truck ? { x: Math.round(truck.x), y: Math.round(truck.y) } : { x: 0, y: 0 },
      items: this.level.stars.map((s, i) => ({ x: s.x, y: s.y - 200, kind: this.starTaken[i] ? "taken" : "star" })),
      truck: truck ? {
        x: Math.round(truck.x),
        y: Math.round(truck.y),
        angle: +truck.angle.toFixed(2),
        vx: Math.round(truck.body.vx),
        grounded: !!(truck.grounded[0] || truck.grounded[1]),
        wheels: [0, 1].map((i) => {
          const w = truck.wheelPos(i);
          const c = truck.contacts[i];
          return {
            x: Math.round(w.x),
            y: Math.round(w.y),
            g: !!truck.grounded[i],
            surf: c ? c.surface : null,
            pen: c ? Math.round(c.pen) : 0
          };
        })
      } : null,
      mech: this.level.newMechanic,
      scene: this.level.scene
    };
  }

  /** 车前方最近的一个断口（冒烟脚本据此画梁；也是关卡设计的读数） */
  _widestGapAhead() {
    const x = this.truck ? this.truck.x : 0;
    let best = null;
    for (const g of this._gaps()) {
      if (g.w <= 0) continue;
      if (g.x <= x + 20 && g.x + g.w / 2 <= x + 20) continue;
      if (!best || g.w > best.w) best = g;
    }
    if (!best) return null;
    const plats = this.level.platforms;
    for (let i = 0; i < plats.length - 1; i += 1) {
      const a = plats[i];
      const b = plats[i + 1];
      const gx = (a.x + a.w + b.x) / 2;
      if (Math.abs(gx - best.x) < 2) {
        return { x1: a.x + a.w - 8, y1: a.y - 12, x2: b.x + 8, y2: b.y - 12, w: b.x - (a.x + a.w) };
      }
    }
    return { x1: best.x - best.w / 2, y1: best.y - 12, x2: best.x + best.w / 2, y2: best.y - 12, w: best.w };
  }

  // ------------------------------------------------------------ 存档
  _loadBest() {
    try {
      const v = JSON.parse(localStorage.getItem("pipy:load-line:v1") || "{}");
      return Number(v.best) || 0;
    } catch (_) { return 0; }
  }

  _saveBest(best) {
    try {
      localStorage.setItem("pipy:load-line:v1", JSON.stringify({ best, coins: this.coins }));
    } catch (_) { /* 隐私模式写不进去，不影响玩法 */ }
  }
}
