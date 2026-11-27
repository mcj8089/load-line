// config/game.config.js — 全局配置（本作：LOAD LINE /《承重线》）
export const GAME = {
  id: "load-line",
  name: "LOAD LINE",
  nameZh: "承重线",
  slug: "load-line",
  version: "1.0.0",

  // 1280×720 是逻辑坐标系；真实视口由 core/viewport.js 等比映射
  design: {
    width: 1280,
    height: 720,
    fit: "bleed",           // 背景出血铺满，玩法层居中不裁
    safe: 0.05,
    maxPixelRatio: 3
  },

  // 写实风：three 真 3D 场景 + 照片级纹理（参考 references/fpv-vehicle-3d.md 质感六律）
  art: {
    style: "3d-realistic",
    framing: "three",
    uiPreset: "flat",       // 工业扁平皮：非糖果皮，跳过 candy-pop 计分
    styleLock: "photoreal industrial quarry world, single hard afternoon sun, de-saturated slate and rust palette, weathered concrete and steel PBR materials, no text, no watermark, no cartoon outline, no flat shading"
  },

  identity: {
    genre: "puzzle",
    hook: "你画的不是桥，是一根会弯的钢梁——梁越长中间沉得越深，卡车压过去时正是它最接近断裂的一刻",
    verb: "span",
    world: "wasteland",
    signature: "梁的挠度与断裂点可视化：车轮压上去梁体下沉、卸荷回弹把车顶起来，超过极限就在你脚下断成两截",
    tone: "粗粝 / 有重量感 / 克制安静",
    worldRule: "废弃采石场被雨水冲出一道道断口，废钢梁和旧枕木散落在碎石地上，午后的硬光把断面照成一排排平行的影子"
  },

  theme: { world: "wasteland", hue: 250 },

  // 逐帧资产：本作走 three mesh，不产逐帧条带，manifest 保持空壳
  frames: {
    dir: "assets/images/frames/",
    manifest: "assets/images/frame-manifest.json",
    canvas: 512,
    baseline: 20,
    ext: "webp"
  },

  // 静态背景 ≤3 张（按章节换场景包）+ 五张照片级 PBR 贴图
  images: {
    dir: "assets/images/",
    backgrounds: ["bg_quarry.jpg", "bg_canyon.jpg", "bg_flat.jpg", "bg_yard.jpg", "bg_ice.jpg", "bg_lava.jpg", "bg_station.jpg", "bg_plateau.jpg", "bg_snow.jpg"],
    textures: {
      dirt: "tex_dirt.jpg",
      rock: "tex_rock.jpg",
      steel: "tex_steel.jpg",
      concrete: "tex_concrete.jpg",
      wood: "tex_wood.jpg"
    },
    poster: "poster.jpg"
  },

  audio: {
    dir: "assets/audio/",
    master: 0.8,
    bgm: "bgm_main.wav",
    bgmStyle: "puzzle",     // 与 music_kit --preset puzzle 一致
    bpm: 100,
    files: {
      click: "sfx_click.wav",
      engine: "sfx_engine.wav",
      weld: "sfx_weld.wav",
      star: "sfx_star.wav",
      creak: "sfx_creak.wav",
      snap: "sfx_snap.wav",
      win: "sfx_win.wav",
      fail: "sfx_fail.wav",
      erase: "sfx_erase.wav"
    }
  },

  ads: {
    revive: "revive",
    doubleCoins: "doubleCoins",
    assist: "assist",
    stageClear: "stageClear",
    assists: { perRun: 3, refill: 3, maxRefillPerRun: 2 },
    interstitial: { skipFirstLevels: 3 }
  },

  // 玩法数值：物理参数（px / px² 单位），与 src/game/truck.js 的 TRUCK 常量同源
  play: {
    gravity: 1600,
    truckMass: 108,
    maxSpeed: 330,
    driveForce: 340000,      // 满油门推力
    startSteps: 0.9,         // 起步到满速用时（秒）
    coastDecay: 0.965,       // 松油门后的滚动衰减（不瞬停）
    starsPerLevel: 3,
    starScore: 100,
    clearBonus: 250,
    coinPerStar: 12,
    inkPerLevel: 560,        // 默认墨量（预算字段可在关卡表里覆盖）
    beamSoftness: 0.62,
    sagLimit: 0.24,
    fallY: 820,              // 掉到这个 y 以下算失败
    flipAngle: 2.5,          // 翻车判定角（弧度）
    repairCooldown: 0.35
  }
};
