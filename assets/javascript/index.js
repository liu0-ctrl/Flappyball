/* =========================================================================
 * 蓝焰小鸟 · 高清版
 * -------------------------------------------------------------------------
 * 纯 HTML + CSS + 原生 JS，无后端、无联网依赖。
 * 画面全部用 Canvas 程序化绘制：贝塞尔曲线 + 渐变 + 柔和阴影，
 * 字体使用系统无衬线字体，音效使用本地文件，完全离线可用。
 *
 * 目录：
 *   1. 世界尺寸与手感参数
 *   2. 通用绘图工具（圆角矩形、椭圆、文字）
 *   3. 音效
 *   4. 冰蓝球形主角（西瓜条纹 × 挤压拉伸 × 冻裂状态）
 *   5. 游戏状态与流程
 *   6. 逻辑更新（物理、碰撞、计分、生成管道）
 *   7. 场景绘制（天空、冰山、城市、管道、冰面、主角、HUD、结算卡片）
 *   8. 输入（键盘 + 鼠标 + 触屏）
 *   9. 主循环
 * ========================================================================= */
(() => {
  "use strict";

  /* ======================================================================
   * 1. 世界尺寸与手感参数
   * ==================================================================== */
  const canvas = document.getElementById("canvas");
  const ctx = canvas.getContext("2d");

  // 逻辑分辨率（所有坐标都基于这个尺寸，渲染时再按 DPR 放大）
  const WORLD = { width: 360, height: 640 };
  const GROUND_H = 96;
  const GROUND_Y = WORLD.height - GROUND_H; // 地面顶边

  // 中文系统字体优先，清晰锐利且离线可用
  const FONT_STACK =
    '"Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", "Segoe UI", system-ui, sans-serif';

  // 手感参数（单位：逻辑像素 / 秒）。重力轻、管道慢、判定宽容。
  const CFG = {
    gravity: 900,           // 重力加速度
    flapVelocity: -320,     // 每次点击获得的向上速度
    maxFallSpeed: 430,      // 最大下落速度
    pipeSpeed: 92,          // 管道水平速度
    pipeGap: 184,           // 上下管道之间的空隙
    pipeWidth: 64,          // 管道主体宽度
    capWidth: 78,           // 管口宽度（左右各突出 7px）
    capHeight: 28,          // 管口高度
    pipeSpacing: 315,       // 相邻两组管道的水平间距
    birdX: 100,             // 主角固定横坐标
    hitW: 26,               // 碰撞盒（小于画面，手感更宽容）
    hitH: 20,
    readyY: 292,            // “准备”状态下主角的悬停高度
    groundScroll: 92,       // 游戏时地面滚动速度
    readyScroll: 36,        // 准备时地面缓慢滚动
  };

  // 右下角「蓝焰冲刺」技能按钮
  const SKILL = {
    x: WORLD.width - 44,
    y: GROUND_Y - 44,
    r: 25,
  };

  // 画布缩放比例（CSS 尺寸 × DPR / 逻辑尺寸）
  const view = { sx: 1, sy: 1 };

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    view.sx = canvas.width / WORLD.width;
    view.sy = canvas.height / WORLD.height;
  }

  /* ======================================================================
   * 2. 通用绘图工具
   * ==================================================================== */

  // 小尺寸伪随机数生成器：让地面/城市的布局每次刷新都一致
  function mulberry32(seed) {
    let a = seed;
    return function random() {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 平滑圆角矩形路径
  function roundRectPath(g, x, y, w, h, r) {
    const rr = Math.max(0, Math.min(r, w / 2, h / 2));
    g.beginPath();
    g.moveTo(x + rr, y);
    g.lineTo(x + w - rr, y);
    g.quadraticCurveTo(x + w, y, x + w, y + rr);
    g.lineTo(x + w, y + h - rr);
    g.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    g.lineTo(x + rr, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - rr);
    g.lineTo(x, y + rr);
    g.quadraticCurveTo(x, y, x + rr, y);
    g.closePath();
  }

  function fillEllipse(g, cx, cy, rx, ry, fill) {
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  }

  // 统一样式的文字：深色描边 + 柔和阴影，保证在浅色背景上也清晰
  function drawText(text, x, y, opts = {}) {
    const {
      size = 20,
      weight = 700,
      color = "#ffffff",
      align = "center",
      stroke = null,
      strokeWidth = 4,
      shadowColor = "rgba(12, 58, 92, 0.28)",
      shadowBlur = 6,
      shadowOffsetY = 2,
      baseline = "middle",
    } = opts;

    ctx.save();
    ctx.font = `${weight} ${size}px ${FONT_STACK}`;
    ctx.textAlign = align;
    ctx.textBaseline = baseline;
    ctx.lineJoin = "round";
    ctx.miterLimit = 2;

    if (shadowColor) {
      ctx.shadowColor = shadowColor;
      ctx.shadowBlur = shadowBlur;
      ctx.shadowOffsetY = shadowOffsetY;
    }

    if (stroke) {
      ctx.lineWidth = strokeWidth;
      ctx.strokeStyle = stroke;
      ctx.strokeText(text, x, y);
    }

    // 填充时去掉阴影，避免文字发虚
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  /* ======================================================================
   * 3. 音效（沿用项目自带的本地音频）
   * ==================================================================== */
  const SFX = {
    start: new Audio("assets/audio/Main_sounds/start.wav"),
    flap: new Audio("assets/audio/Main_sounds/flap.wav"),
    score: new Audio("assets/audio/Main_sounds/score.wav"),
    hit: new Audio("assets/audio/Main_sounds/hit.wav"),
    die: new Audio("assets/audio/Main_sounds/die.wav"),
    bg: new Audio("music/G.E.M. 邓紫棋 - 多远都要在一起.mp3"),
  };

  // 背景音乐音量约等于两个动作音效之和，避免音效盖过音乐
  SFX.bg.loop = true;
  SFX.bg.volume = 0.6;
  ["start", "flap", "score", "hit", "die"].forEach((key) => {
    SFX[key].volume = 0.3;
  });

  // 只负责在首次用户交互时启动音乐，之后不再重复调用 play()
  let musicUnlocked = false;
  function unlockMusic() {
    if (musicUnlocked) return;
    musicUnlocked = true;
    playMusic();
  }

  // 播放音效；浏览器自动播放限制导致的失败直接忽略
  function playSfx(name) {
    const audio = SFX[name];
    if (!audio) return;
    try {
      audio.currentTime = 0;
      const promise = audio.play();
      if (promise && typeof promise.catch === "function") promise.catch(() => {});
    } catch (err) {
      /* 忽略 */
    }
  }

  function playMusic() {
    try {
      const promise = SFX.bg.play();
      if (promise && typeof promise.catch === "function") promise.catch(() => {});
    } catch (err) {
      /* 忽略 */
    }
  }

  function pauseMusic() {
    try {
      SFX.bg.pause();
    } catch (err) {
      /* 忽略 */
    }
  }

  /* ======================================================================
   * 4. 冰蓝球形主角
   *    直接在世界坐标中矢量绘制：径向渐变 + 西瓜条纹 + 冰霜高光 + 挤压拉伸。
   * ==================================================================== */
  const BIRD_OUTLINE = "#9ed2ea";
  const BIRD_RADIUS = 24;

  // 冰晶高光：四角星
  function drawIceSparkle(x, y, s, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.22, -s * 0.22);
    ctx.lineTo(s, 0);
    ctx.lineTo(s * 0.22, s * 0.22);
    ctx.lineTo(0, s);
    ctx.lineTo(-s * 0.22, s * 0.22);
    ctx.lineTo(-s, 0);
    ctx.lineTo(-s * 0.22, -s * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 主角本体：圆滚滚的冰蓝球（深蓝西瓜弧形条纹 + 冰霜冰晶，无五官）
  function drawIceBall(dead) {
    const R = BIRD_RADIUS;

    // 主体渐变：浅蓝到深蓝
    ctx.save();
    ctx.shadowColor = "rgba(130, 195, 225, 0.35)";
    ctx.shadowBlur = 9;
    ctx.shadowOffsetY = 4;
    const body = ctx.createRadialGradient(-10, -12, 4, 2, 4, 31);
    body.addColorStop(0, "#ffffff");
    body.addColorStop(0.32, "#eafaff");
    body.addColorStop(0.65, "#b7e3f7");
    body.addColorStop(1, "#7cc4e8");
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.restore();

    // 深蓝西瓜弧形条纹（裁剪在球体内）
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, R - 1, 0, Math.PI * 2);
    ctx.clip();

    const stripes = [
      [[-20, -17], [-27, -3], [-22, 12], [-13, 23]],
      [[0, -27], [5, -8], [3, 9], [0, 25]],
      [[19, -18], [25, -3], [22, 11], [14, 22]],
    ];
    ctx.lineCap = "round";

    // 白色条纹下的浅蓝阴影，勾出西瓜瓣分区
    ctx.strokeStyle = dead ? "rgba(140, 198, 228, 0.5)" : "rgba(118, 178, 214, 0.62)";
    ctx.lineWidth = 8.6;
    for (const s of stripes) {
      ctx.beginPath();
      ctx.moveTo(s[0][0], s[0][1]);
      ctx.bezierCurveTo(s[1][0], s[1][1], s[2][0], s[2][1], s[3][0], s[3][1]);
      ctx.stroke();
    }

    // 纯白西瓜弧形条纹
    ctx.strokeStyle = dead ? "rgba(255, 255, 255, 0.65)" : "rgba(255, 255, 255, 0.96)";
    ctx.lineWidth = 5.6;
    for (const s of stripes) {
      ctx.beginPath();
      ctx.moveTo(s[0][0], s[0][1]);
      ctx.bezierCurveTo(s[1][0], s[1][1], s[2][0], s[2][1], s[3][0], s[3][1]);
      ctx.stroke();
    }
    ctx.restore();

    // 表面薄白霜
    const frost = ctx.createRadialGradient(-9, -11, 2, 0, 0, R - 1);
    frost.addColorStop(0, "rgba(255, 255, 255, 0.55)");
    frost.addColorStop(0.5, "rgba(236, 252, 255, 0.18)");
    frost.addColorStop(1, "rgba(220, 244, 255, 0)");
    ctx.beginPath();
    ctx.arc(0, 0, R - 1, 0, Math.PI * 2);
    ctx.fillStyle = frost;
    ctx.fill();

    // 碎霜斑
    ctx.fillStyle = "rgba(255, 255, 255, 0.5)";
    [[9, -10, 3.2, 1.7], [13, 3, 2.4, 1.5], [-12, 8, 3, 1.4], [4, 15, 2.2, 1.3]].forEach(
      ([x, y, rx, ry]) => {
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    );

    // 顶部与底部的浅白高光
    ctx.beginPath();
    ctx.ellipse(-7, -14, 8.5, 5, -0.45, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.6)";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, R - 5, Math.PI * 0.22, Math.PI * 0.78);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.38)";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.stroke();

    if (dead) {
      // 冰裂纹 + 结霜
      ctx.beginPath();
      ctx.arc(0, 0, R - 1, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(198, 238, 255, 0.2)";
      ctx.fill();

      const cracks = [
        [[-18, -10], [-9, -4], [-13, 3], [-4, 9]],
        [[14, -13], [8, -6], [12, 1], [5, 8]],
        [[-3, -19], [-1, -10], [6, -12], [9, -5]],
      ];
      ctx.lineCap = "round";
      for (const points of cracks) {
        ctx.beginPath();
        ctx.moveTo(points[0][0], points[0][1]);
        for (let i = 1; i < points.length; i++) {
          ctx.lineTo(points[i][0], points[i][1]);
        }
        ctx.strokeStyle = "rgba(120, 180, 215, 0.8)";
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }

      // 外层霜圈
      ctx.beginPath();
      ctx.arc(0, 0, R - 3, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 边缘冰晶高光
    ctx.beginPath();
    ctx.arc(0, 0, R - 1, Math.PI * 1.02, Math.PI * 1.5);
    ctx.strokeStyle = "rgba(220, 252, 255, 0.75)";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.stroke();

    drawIceSparkle(-15, -16, 4.2, 0.85);
    drawIceSparkle(17, -8, 3, 0.7);
    drawIceSparkle(9, 17, 3.4, 0.65);

    // 淡蓝描边（不使用深色线条）
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = BIRD_OUTLINE;
    ctx.stroke();
  }



  /* ======================================================================
   * 5. 游戏状态与流程
   * ==================================================================== */
  function loadBest() {
    try {
      const value = parseInt(localStorage.getItem("best"), 10);
      return Number.isFinite(value) && value > 0 ? value : 0;
    } catch (err) {
      return 0;
    }
  }

  function saveBest(value) {
    try {
      localStorage.setItem("best", String(value));
    } catch (err) {
      /* 隐私模式下可能不可用，忽略即可 */
    }
  }

  const game = {
    state: "ready", // ready | playing | over
    score: 0,
    best: loadBest(),
    time: 0,
    groundOffset: 0,
    hazeOffset: 0,
    farOffset: 0,
    nearOffset: 0,
    pipes: [],
    spawnCarry: 0, // 已移动多少距离，用于按距离生成管道
    overTime: 0,
    newBest: false,
    shake: 0,
    energy: 0,         // 技能充能：0~2，每得 1 分 +1
    fireballs: [],     // 场上的蓝焰火球（同时最多 2 枚）
    particles: [],     // 冰蓝碎裂与烟雾光粒
    bird: {
      y: CFG.readyY,
      vy: 0,
      angle: -6,
      squash: 0, // 负值=向上拉伸，正值=向下压扁
      dead: false,
    },
  };

  function resetToReady() {
    game.state = "ready";
    game.score = 0;
    game.time = 0;
    game.pipes = [];
    game.spawnCarry = 0;
    game.overTime = 0;
    game.newBest = false;
    game.shake = 0;
    game.energy = 0;
    game.fireballs = [];
    game.particles = [];

    const bird = game.bird;
    bird.y = CFG.readyY;
    bird.vy = 0;
    bird.angle = -6;
    bird.squash = 0;
    bird.dead = false;
  }

  function startGame() {
    game.state = "playing";
    game.score = 0;
    game.pipes = [];
    game.spawnCarry = 0;
    game.overTime = 0;
    game.newBest = false;
    game.shake = 0;
    game.energy = 0;
    game.fireballs = [];
    game.particles = [];

    const bird = game.bird;
    bird.dead = false;
    bird.vy = CFG.flapVelocity;
    bird.angle = -18;

    // 第一组管道先放到屏幕外，给玩家留出准备时间
    spawnPipe(WORLD.width + 90);

    // 重开不碰音乐进度：音乐只在首次交互时由 unlockMusic() 启动
    playSfx("start");
  }

  function flap() {
    const bird = game.bird;
    bird.vy = CFG.flapVelocity;
    playSfx("flap");
  }

  function endGame(hitGround) {
    if (game.state !== "playing") return;

    game.state = "over";
    game.overTime = 0;
    game.shake = hitGround ? 8 : 12;
    game.bird.dead = true;
    game.fireballs = [];

    if (game.score > game.best) {
      game.best = game.score;
      game.newBest = true;
      saveBest(game.best);
    }

    playSfx("hit");
    playSfx("die");
  }

  // 生成一组管道：gapTop / gapBottom 是上下管口之间的开口位置
  function spawnPipe(x) {
    const marginTop = 84;
    const marginBottom = 84;
    const halfGap = CFG.pipeGap / 2;
    const minCenter = marginTop + halfGap;
    const maxCenter = GROUND_Y - marginBottom - halfGap;
    const center = minCenter + Math.random() * (maxCenter - minCenter);

    game.pipes.push({
      x,
      gapTop: Math.round(center - halfGap),
      gapBottom: Math.round(center + halfGap),
      scored: false,
    });
  }

  /* ======================================================================
   * 5.1 主动技能「蓝焰冲刺」
   * ==================================================================== */
  const FIREBALL_SPEED = CFG.pipeSpeed + 172; // 比管道快一点的蓝色火球
  const FIREBALL_RADIUS = 8;                 // 判定圈，和视觉大小一致，避免误伤
  const MAX_FIREBALLS = 2;                   // 同屏最多两枚火球
  const MAX_ENERGY = 2;                      // 充能上限：攒满 2 分

  function activateSkill() {
    if (game.state !== "playing") return;
    if (game.energy < MAX_ENERGY) return;
    if (game.fireballs.length >= MAX_FIREBALLS) return;

    // 释放后能量清零，需要重新得分充能
    game.energy = 0;

    // 从圆球主角身侧吐出火球（跟随当前俯仰角）
    const rad = (game.bird.angle * Math.PI) / 180;
    const bx = CFG.birdX + Math.cos(rad) * 30;
    const by = game.bird.y + Math.sin(rad) * 30;

    game.fireballs.push({
      x: bx,
      y: by,
      vx: FIREBALL_SPEED,
      trail: [],
    });

    playSfx("flap");
  }

  // 冰蓝碎裂 + 烟雾光粒：沿整根上下管道喷散
  function spawnShatter(pipe, hitX, hitY) {
    const overhang = (CFG.capWidth - CFG.pipeWidth) / 2;
    const left = pipe.x - overhang;
    const right = pipe.x + CFG.pipeWidth + overhang;
    const shardColors = ["#ffffff", "#dff6ff", "#b9e8fb", "#8fd3ef"];

    function randomY(y0, y1) {
      return y0 + Math.random() * Math.max(1, y1 - y0);
    }

    // 冰晶碎片：上下两段管道都覆盖
    const segments = [
      [0, pipe.gapTop],
      [pipe.gapBottom, GROUND_Y],
    ];
    for (const [y0, y1] of segments) {
      for (let i = 0; i < 16; i++) {
        const life = 0.6 + Math.random() * 0.55;
        game.particles.push({
          type: "shard",
          x: left + Math.random() * (right - left),
          y: randomY(y0, y1),
          vx: (Math.random() - 0.5) * 200,
          vy: (Math.random() - 0.5) * 200 - 40,
          gy: 330,
          drag: 0.6,
          life,
          maxLife: life,
          size: 3 + Math.random() * 4,
          rot: Math.random() * Math.PI * 2,
          spin: (Math.random() - 0.5) * 12,
          color: shardColors[Math.floor(Math.random() * shardColors.length)],
        });
      }
    }

    // 烟雾团
    for (let i = 0; i < 12; i++) {
      const life = 0.8 + Math.random() * 0.5;
      game.particles.push({
        type: "smoke",
        x: left + Math.random() * (right - left),
        y:
          Math.random() > 0.5
            ? randomY(0, pipe.gapTop)
            : randomY(pipe.gapBottom, GROUND_Y),
        vx: (Math.random() - 0.5) * 40,
        vy: -20 - Math.random() * 40,
        gy: -8,
        drag: 1.2,
        life,
        maxLife: life,
        size: 9 + Math.random() * 10,
      });
    }

    // 撞击点的光粒
    for (let i = 0; i < 16; i++) {
      const life = 0.35 + Math.random() * 0.35;
      const speed = 90 + Math.random() * 190;
      const angle = Math.random() * Math.PI * 2;
      game.particles.push({
        type: "spark",
        x: hitX,
        y: hitY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gy: 140,
        drag: 1.4,
        life,
        maxLife: life,
        size: 1.6 + Math.random() * 2,
      });
    }
  }

  function updateFireballs(dt) {
    const overhang = (CFG.capWidth - CFG.pipeWidth) / 2;

    for (let i = game.fireballs.length - 1; i >= 0; i--) {
      const fb = game.fireballs[i];

      // 尾迹历史
      fb.trail.push({ x: fb.x, y: fb.y, life: 0.3 });
      for (const point of fb.trail) point.life -= dt;
      fb.trail = fb.trail.filter((point) => point.life > 0);

      fb.x += fb.vx * dt;
      fb.y += Math.sin(game.time * 22) * 14 * dt;

      // 与管道矩形做圆形碰撞：只打管身，不从开口穿过
      let hit = false;
      for (const pipe of game.pipes) {
        const left = pipe.x - overhang;
        const right = pipe.x + CFG.pipeWidth + overhang;

        if (fb.x + FIREBALL_RADIUS < left || fb.x - FIREBALL_RADIUS > right) continue;
        if (fb.y > pipe.gapTop && fb.y < pipe.gapBottom) continue;

        // 整根管道（上下两段）一起消失
        spawnShatter(pipe, fb.x, fb.y);
        game.pipes = game.pipes.filter((item) => item !== pipe);
        hit = true;
        break;
      }

      // 命中管道或飞出屏幕后销毁火球
      if (hit || fb.x > WORLD.width + 40) game.fireballs.splice(i, 1);
    }
  }

  function updateParticles(dt) {
    for (const p of game.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.gy || 0) * dt;
      if (p.drag) {
        const damp = Math.max(0, 1 - p.drag * dt);
        p.vx *= damp;
        p.vy *= damp;
      }
      if (p.spin) p.rot += p.spin * dt;
      p.life -= dt;
    }
    game.particles = game.particles.filter((p) => p.life > 0);
  }

  /* ======================================================================
   * 6. 逻辑更新
   * ==================================================================== */
  const clouds = [];

  function initClouds() {
    clouds.length = 0;
    const presets = [
      { x: 48, y: 108, s: 1.0, speed: 7 },
      { x: 246, y: 76, s: 0.7, speed: 5 },
      { x: 148, y: 188, s: 0.5, speed: 10 },
      { x: 316, y: 236, s: 0.8, speed: 8 },
      { x: 28, y: 300, s: 0.55, speed: 9 },
      { x: 208, y: 342, s: 0.42, speed: 12 },
    ];
    presets.forEach((cloud) => {
      clouds.push({ ...cloud, w: 54 * cloud.s });
    });
  }

  function birdHitbox() {
    return {
      x: CFG.birdX - CFG.hitW / 2,
      y: game.bird.y - CFG.hitH / 2,
      w: CFG.hitW,
      h: CFG.hitH,
    };
  }

  function checkPipeCollision() {
    const bird = birdHitbox();
    const overhang = (CFG.capWidth - CFG.pipeWidth) / 2;

    for (const pipe of game.pipes) {
      const left = pipe.x - overhang;
      const right = pipe.x + CFG.pipeWidth + overhang;

      // 横向不重叠就跳过
      if (bird.x + bird.w < left || bird.x > right) continue;
      // 在管道开口之外即为撞管
      if (bird.y < pipe.gapTop || bird.y + bird.h > pipe.gapBottom) return true;
    }
    return false;
  }

  function updateBird(dt) {
    const bird = game.bird;

    // 准备状态：原地上下漂浮，保持轻微斜飞
    if (game.state === "ready") {
      bird.y = CFG.readyY + Math.sin(game.time * 3.2) * 7;
      bird.angle = -6 + Math.sin(game.time * 3.2) * 3;
      bird.vy = 0;
      // 待机时保持圆球形状，只做轻微的弹性回正
      bird.squash += (0 - bird.squash) * Math.min(1, dt * 10);
      return;
    }

    // 游戏中：重力 + 跳跃 + 俯仰角
    if (game.state === "playing") {
      bird.vy = Math.min(bird.vy + CFG.gravity * dt, CFG.maxFallSpeed);
      bird.y += bird.vy * dt;

      // 撞到画布顶部时夹住，避免飞出画面
      if (bird.y < BIRD_RADIUS - 2) {
        bird.y = BIRD_RADIUS - 2;
        bird.vy = Math.max(bird.vy, 0);
      }

      // 整体轻微旋转：上升时略抬头，下落时略低头
      const target =
        bird.vy < 0
          ? -12 * Math.min(1, bird.vy / CFG.flapVelocity)
          : Math.min(26, (bird.vy / CFG.maxFallSpeed) * 26);
      bird.angle += (target - bird.angle) * Math.min(1, dt * 12);

      // 挤压拉伸：上升拉长、下落压扁，弹性过渡
      const stretch = Math.max(-1, Math.min(1, bird.vy / CFG.maxFallSpeed));
      const targetSquash = stretch * 0.15;
      bird.squash += (targetSquash - bird.squash) * Math.min(1, dt * 12);

      // 触地：让西瓜底部正好贴住冰面上沿
      if (bird.y + BIRD_RADIUS >= GROUND_Y) {
        bird.y = GROUND_Y - BIRD_RADIUS;
        endGame(true);
      }
      return;
    }

    // 阵亡后：继续下落到冰面并倾斜倒地
    if (bird.y + BIRD_RADIUS < GROUND_Y) {
      bird.vy = Math.min(bird.vy + CFG.gravity * 1.15 * dt, CFG.maxFallSpeed);
      bird.y += bird.vy * dt;
      bird.angle = Math.min(78, bird.angle + 220 * dt);
      bird.squash += (0 - bird.squash) * Math.min(1, dt * 8);
    } else {
      bird.y = GROUND_Y - BIRD_RADIUS;
      bird.angle = 78;
      bird.vy = 0;
    }
  }

  function update(dt) {
    game.time += dt;

    // ---- 地面滚动（准备时慢速，游戏中全速，结束后停止） ----
    let scrollSpeed = 0;
    if (game.state === "playing") scrollSpeed = CFG.groundScroll;
    else if (game.state === "ready") scrollSpeed = CFG.readyScroll;
    game.groundOffset = (game.groundOffset + scrollSpeed * dt) % GROUND_TILE_W;

    // ---- 云朵缓慢漂移 ----
    for (const cloud of clouds) {
      cloud.x -= cloud.speed * dt;
      if (cloud.x + cloud.w < -20) {
        cloud.x = WORLD.width + 30 + Math.random() * 90;
        cloud.y = 64 + Math.random() * 240;
      }
    }

    // ---- 城市视差（越远越慢） ----
    if (game.state !== "over") {
      const bgSpeed = game.state === "playing" ? CFG.pipeSpeed : 26;
      game.hazeOffset = (game.hazeOffset + bgSpeed * 0.06 * dt) % WORLD.width;
      game.farOffset = (game.farOffset + bgSpeed * 0.12 * dt) % WORLD.width;
      game.nearOffset = (game.nearOffset + bgSpeed * 0.24 * dt) % WORLD.width;
    }

    updateBird(dt);

    if (game.state === "playing") {
      // 管道向左移动
      for (const pipe of game.pipes) pipe.x -= CFG.pipeSpeed * dt;

      // 蓝焰火球飞行与管道碰撞
      updateFireballs(dt);

      // 按“移动距离”生成新管道，帧率变化时节奏依然一致
      game.spawnCarry += CFG.pipeSpeed * dt;
      if (game.spawnCarry >= CFG.pipeSpacing) {
        game.spawnCarry -= CFG.pipeSpacing;
        spawnPipe(WORLD.width + 20);
      }

      // 通过管道后计分
      for (const pipe of game.pipes) {
        if (!pipe.scored && pipe.x + CFG.pipeWidth < CFG.birdX) {
          pipe.scored = true;
          game.score += 1;
          // 每得 1 分充一半能量，满格后不再溢出
          game.energy = Math.min(MAX_ENERGY, game.energy + 1);
          playSfx("score");
        }
      }

      // 回收已经离开屏幕的管道
      game.pipes = game.pipes.filter((pipe) => pipe.x + CFG.capWidth > -24);

      // 撞管判定
      if (checkPipeCollision()) endGame(false);
    } else if (game.state === "over") {
      game.overTime += dt;
      game.shake = Math.max(0, game.shake - dt * 26);
    }

    // ---- 碎裂粒子（任何状态下都继续衰减） ----
    updateParticles(dt);
  }

  /* ======================================================================
   * 7. 场景绘制
   * ==================================================================== */

  // ---- 7.1 地面：浅蓝色冰面（可横向无缝平铺） ----
  const GROUND_TILE_W = 96;
  const GROUND_TILE = (() => {
    const scale = 3;
    const w = GROUND_TILE_W;
    const h = GROUND_H;
    const tile = document.createElement("canvas");
    tile.width = w * scale;
    tile.height = h * scale;
    const g = tile.getContext("2d");
    g.scale(scale, scale);
    g.lineCap = "round";
    g.lineJoin = "round";

    // 浅蓝冰面渐变
    const ice = g.createLinearGradient(0, 0, 0, h);
    ice.addColorStop(0, "#d9f5ff");
    ice.addColorStop(0.3, "#b4e5f6");
    ice.addColorStop(0.68, "#8fd0e8");
    ice.addColorStop(1, "#5a9dc2");
    g.fillStyle = ice;
    g.fillRect(0, 0, w, h);

    // 顶部亮边：明确可站立的冰面上沿
    g.fillStyle = "#f2fdff";
    g.fillRect(0, 0, w, 3);
    g.fillStyle = "rgba(255, 255, 255, 0.55)";
    g.fillRect(0, 3, w, 4);

    // 底部深蓝冰层
    const deep = g.createLinearGradient(0, h - 32, 0, h);
    deep.addColorStop(0, "rgba(74, 138, 176, 0)");
    deep.addColorStop(1, "rgba(40, 86, 122, 0.78)");
    g.fillStyle = deep;
    g.fillRect(0, h - 32, w, 32);

    // 不规则冰裂纹（用左右偏移复制保证无缝）
    const random = mulberry32(20241205);
    const drawCrack = (points, color, width) => {
      for (const off of [-w, 0, w]) {
        g.beginPath();
        g.moveTo(points[0][0] + off, points[0][1]);
        for (let i = 1; i < points.length; i++) {
          g.lineTo(points[i][0] + off, points[i][1]);
        }
        g.strokeStyle = color;
        g.lineWidth = width;
        g.stroke();
      }
    };

    for (let i = 0; i < 5; i++) {
      let x = random() * w;
      let y = 10 + random() * (h - 30);
      const points = [[x, y]];
      for (let k = 0; k < 3; k++) {
        x += (random() - 0.5) * 36;
        y += 7 + random() * 14;
        points.push([x, y]);
      }
      drawCrack(points, "rgba(72, 136, 170, 0.22)", 2.6);
      drawCrack(points, "rgba(255, 255, 255, 0.4)", 1.1);
    }

    // 少量碎冰反光
    g.fillStyle = "rgba(255, 255, 255, 0.62)";
    [[10, 14], [42, 24], [70, 12], [86, 40], [26, 52], [58, 64], [14, 74]].forEach(
      ([x, y]) => {
        g.save();
        g.translate(x, y);
        g.rotate(random() * Math.PI);
        g.fillRect(-2, -1, 4, 2);
        g.restore();
      }
    );

    // 稀疏霜点
    g.fillStyle = "rgba(255, 255, 255, 0.4)";
    for (let i = 0; i < 18; i++) {
      const x = Math.floor(random() * w);
      const y = 7 + Math.floor(random() * (h - 16));
      g.fillRect(x, y, 1.5, 1.5);
      if (x + 2 > w) g.fillRect(x - w, y, 1.5, 1.5);
    }

    return tile;
  })();

  // ---- 7.2 远景城市剪影（干净渐变，无噪点） ----
  function makeCityTile(width, height, topColor, bottomColor, seed) {
    const scale = 2;
    const tile = document.createElement("canvas");
    tile.width = width * scale;
    tile.height = height * scale;
    const g = tile.getContext("2d");
    g.scale(scale, scale);

    const random = mulberry32(seed);
    const grad = g.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, topColor);
    grad.addColorStop(1, bottomColor);
    g.fillStyle = grad;

    let x = 0;
    while (x < width) {
      const bw = 24 + random() * 40;
      const bh = height * (0.35 + random() * 0.55);
      const top = height - bh;
      const r = Math.min(7, bw * 0.22);

      // 顶部圆角的楼体
      g.beginPath();
      g.moveTo(x, height);
      g.lineTo(x, top + r);
      g.quadraticCurveTo(x, top, x + r, top);
      g.lineTo(x + bw - r, top);
      g.quadraticCurveTo(x + bw, top, x + bw, top + r);
      g.lineTo(x + bw, height);
      g.closePath();
      g.fill();

      // 屋顶小细节：天线或水塔
      if (random() > 0.62) {
        const ax = x + bw * 0.5;
        g.fillRect(ax, top - 7 - random() * 8, 1.4, 8);
        g.beginPath();
        g.arc(ax + 0.7, top - 8, 1.3, 0, Math.PI * 2);
        g.fill();
      } else if (random() > 0.5) {
        g.fillRect(x + bw * 0.24, top - 5, 10, 5);
      }

      x += bw + 3 + random() * 9;
    }

    return tile;
  }

  // 三层城市：越远越浅、移动越慢，拉开纵深层次
  const CITY_W = WORLD.width;
  const cityHaze = makeCityTile(CITY_W, 100, "#e0f3fb", "#cbe8f4", 3);
  const cityFar = makeCityTile(CITY_W, 120, "#c3e6f4", "#a6d3e6", 7);
  const cityNear = makeCityTile(CITY_W, 85, "#9fd0e6", "#86bdd8", 19);

  // 淡蓝冰山背景层（在城市剪影之后）
  const ICEBERG_H = 200;
  const icebergTile = (() => {
    const scale = 2;
    const w = CITY_W;
    const h = ICEBERG_H;
    const tile = document.createElement("canvas");
    tile.width = w * scale;
    tile.height = h * scale;
    const g = tile.getContext("2d");
    g.scale(scale, scale);

    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#eaf9ff");
    grad.addColorStop(0.55, "#c7e7f5");
    grad.addColorStop(1, "#a6d6e9");

    const mountains = [
      [52, 70, 50],
      [178, 30, 90],
      [300, 80, 58],
    ];
    for (const [cx, peak, halfW] of mountains) {
      g.beginPath();
      g.moveTo(cx - halfW, h);
      g.lineTo(cx - halfW * 0.62, peak + 18);
      g.lineTo(cx - halfW * 0.2, peak + 26);
      g.lineTo(cx + 6, peak);
      g.lineTo(cx + halfW * 0.5, peak + 20);
      g.lineTo(cx + halfW, h);
      g.closePath();
      g.fillStyle = grad;
      g.fill();

      // 受光面
      g.beginPath();
      g.moveTo(cx + 6, peak);
      g.lineTo(cx + halfW * 0.5, peak + 20);
      g.lineTo(cx + halfW * 0.22, h);
      g.lineTo(cx + 2, h);
      g.closePath();
      g.fillStyle = "rgba(255, 255, 255, 0.4)";
      g.fill();
    }

    return tile;
  })();

  // ---- 7.3 冰蓝半透明玻璃管道 ----
  function makePipeGradient(x, w) {
    const grad = ctx.createLinearGradient(x, 0, x + w, 0);
    grad.addColorStop(0, "rgba(220, 246, 255, 0.95)");
    grad.addColorStop(0.16, "rgba(155, 214, 244, 0.86)");
    grad.addColorStop(0.48, "rgba(96, 166, 210, 0.74)");
    grad.addColorStop(0.76, "rgba(66, 132, 180, 0.78)");
    grad.addColorStop(1, "rgba(176, 224, 250, 0.9)");
    return grad;
  }

  function drawPipeBody(x, y, w, h) {
    if (h <= 0) return;

    ctx.save();
    ctx.shadowColor = "rgba(128, 199, 232, 0.35)";
    ctx.shadowBlur = 12;
    ctx.fillStyle = makePipeGradient(x, w);
    ctx.fillRect(x, y, w, h);
    ctx.restore();

    // 玻璃描边
    ctx.strokeStyle = "rgba(72, 134, 174, 0.65)";
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y - 1, w - 2, h + 2);

    // 竖向高光与暗部
    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    roundRectPath(ctx, x + 4, y + 5, 4, Math.max(0, h - 10), 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255, 255, 255, 0.22)";
    roundRectPath(ctx, x + 11, y + 5, 7, Math.max(0, h - 10), 3.5);
    ctx.fill();
    ctx.fillStyle = "rgba(78, 140, 180, 0.2)";
    roundRectPath(ctx, x + w - 14, y + 5, 6, Math.max(0, h - 10), 3);
    ctx.fill();
  }

  function drawPipeCap(x, y, w, h) {
    // 柔和外发光 + 玻璃主体
    ctx.save();
    ctx.shadowColor = "rgba(128, 199, 232, 0.45)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 2;
    roundRectPath(ctx, x, y, w, h, 9);
    ctx.fillStyle = makePipeGradient(x, w);
    ctx.fill();
    ctx.restore();

    roundRectPath(ctx, x, y, w, h, 9);
    ctx.strokeStyle = "rgba(64, 126, 168, 0.7)";
    ctx.lineWidth = 2;
    ctx.stroke();

    // 顶部高光 + 底部厚度
    ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
    roundRectPath(ctx, x + 5, y + 4, w - 10, 4, 2);
    ctx.fill();
    ctx.fillStyle = "rgba(58, 118, 158, 0.3)";
    roundRectPath(ctx, x + 5, y + h - 7, w - 10, 3, 1.5);
    ctx.fill();
  }

  // ---- 7.4 天空与云 ----
  function drawSky() {
    // 淡蓝到冰蓝的清冷天空
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    sky.addColorStop(0, "#a7daf1");
    sky.addColorStop(0.55, "#d3f0fb");
    sky.addColorStop(1, "#eefbff");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WORLD.width, GROUND_Y);

    // 右上角的清冷光晕（避开 HUD 数字）
    const glow = ctx.createRadialGradient(296, 108, 6, 296, 108, 76);
    glow.addColorStop(0, "rgba(255, 255, 255, 0.85)");
    glow.addColorStop(0.3, "rgba(206, 242, 255, 0.45)");
    glow.addColorStop(1, "rgba(200, 240, 255, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(296, 108, 76, 0, Math.PI * 2);
    ctx.fill();

    const core = ctx.createRadialGradient(292, 102, 2, 296, 108, 24);
    core.addColorStop(0, "#ffffff");
    core.addColorStop(0.6, "#e6f9ff");
    core.addColorStop(1, "rgba(214, 246, 255, 0)");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(296, 108, 24, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawCloud(cloud) {
    ctx.save();
    ctx.translate(Math.round(cloud.x), Math.round(cloud.y));
    ctx.scale(cloud.s, cloud.s);

    // 云底阴影
    ctx.fillStyle = "rgba(122, 190, 226, 0.28)";
    fillEllipse(ctx, 0, 9, 26, 9.5);
    fillEllipse(ctx, -17, 11, 14, 8);
    fillEllipse(ctx, 18, 10, 15, 8);

    // 白色云体
    const grad = ctx.createLinearGradient(0, -17, 0, 10);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(1, "#eefaff");
    ctx.fillStyle = grad;
    fillEllipse(ctx, 0, 0, 25, 11);
    fillEllipse(ctx, -16, 3, 14, 9);
    fillEllipse(ctx, 17, 3, 15, 9);
    fillEllipse(ctx, -5, -8, 12, 9);
    fillEllipse(ctx, 9, -6, 10, 8);

    // 顶部高光
    ctx.fillStyle = "rgba(255, 255, 255, 0.85)";
    fillEllipse(ctx, -6, -9, 7, 4.5);

    ctx.restore();
  }

  function drawCity() {
    // 最远层城市
    let offset = -(game.hazeOffset % CITY_W);
    ctx.drawImage(cityHaze, Math.round(offset), GROUND_Y - 100 + 10, CITY_W, 100);
    ctx.drawImage(cityHaze, Math.round(offset) + CITY_W, GROUND_Y - 100 + 10, CITY_W, 100);

    // 冰山层（在城市之后、近景之前）
    offset = -(game.hazeOffset % CITY_W);
    ctx.drawImage(icebergTile, Math.round(offset), GROUND_Y - ICEBERG_H + 6, CITY_W, ICEBERG_H);
    ctx.drawImage(
      icebergTile,
      Math.round(offset) + CITY_W,
      GROUND_Y - ICEBERG_H + 6,
      CITY_W,
      ICEBERG_H
    );

    // 中景
    offset = -(game.farOffset % CITY_W);
    ctx.drawImage(cityFar, Math.round(offset), GROUND_Y - 120 + 5, CITY_W, 120);
    ctx.drawImage(cityFar, Math.round(offset) + CITY_W, GROUND_Y - 120 + 5, CITY_W, 120);

    // 近景
    offset = -(game.nearOffset % CITY_W);
    ctx.drawImage(cityNear, Math.round(offset), GROUND_Y - 85 + 2, CITY_W, 85);
    ctx.drawImage(cityNear, Math.round(offset) + CITY_W, GROUND_Y - 85 + 2, CITY_W, 85);

    // 地平线薄雾，让城市和地面衔接更自然
    const haze = ctx.createLinearGradient(0, GROUND_Y - 70, 0, GROUND_Y);
    haze.addColorStop(0, "rgba(226, 246, 255, 0)");
    haze.addColorStop(1, "rgba(226, 246, 255, 0.55)");
    ctx.fillStyle = haze;
    ctx.fillRect(0, GROUND_Y - 70, WORLD.width, 70);
  }

  function drawPipes() {
    const overhang = (CFG.capWidth - CFG.pipeWidth) / 2;

    for (const pipe of game.pipes) {
      const x = Math.round(pipe.x);
      const capX = x - overhang;

      // 上管：从画面顶部延伸到开口
      const topBodyH = pipe.gapTop - CFG.capHeight + 2;
      drawPipeBody(x, -2, CFG.pipeWidth, topBodyH + 2);
      drawPipeCap(capX, pipe.gapTop - CFG.capHeight, CFG.capWidth, CFG.capHeight);

      // 下管：从开口一直延伸到地面以下
      const bottomY = pipe.gapBottom + CFG.capHeight - 2;
      drawPipeBody(x, bottomY, CFG.pipeWidth, GROUND_Y - bottomY + 20);
      drawPipeCap(capX, pipe.gapBottom, CFG.capWidth, CFG.capHeight);
    }
  }

  function drawGround() {
    const offset = game.groundOffset % GROUND_TILE_W;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, GROUND_Y, WORLD.width, GROUND_H);
    ctx.clip();
    for (let x = -GROUND_TILE_W; x < WORLD.width + GROUND_TILE_W; x += GROUND_TILE_W) {
      ctx.drawImage(GROUND_TILE, Math.round(x - offset), GROUND_Y, GROUND_TILE_W, GROUND_H);
    }
    ctx.restore();

    // 顶部冷光，突出冰面边缘
    ctx.fillStyle = "rgba(240, 253, 255, 0.85)";
    ctx.fillRect(0, GROUND_Y, WORLD.width, 1.5);
  }

  function drawBird() {
    const bird = game.bird;
    const squash = bird.squash || 0;

    ctx.save();
    ctx.translate(CFG.birdX, Math.round(bird.y));
    ctx.rotate((bird.angle * Math.PI) / 180);
    // 挤压拉伸形变
    ctx.scale(1 + squash * 0.65, 1 - squash);
    drawIceBall(game.state === "over");
    ctx.restore();
  }

  // ---- 7.5 蓝焰火球与碎裂粒子 ----
  function drawFireball(fb) {
    if (!fb) return;

    // 尾迹光轨
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const point of fb.trail) {
      const a = point.life / 0.3;
      const r = 4 + 10 * a;
      const grad = ctx.createRadialGradient(point.x, point.y, 0, point.x, point.y, r);
      grad.addColorStop(0, `rgba(226, 250, 255, ${0.5 * a})`);
      grad.addColorStop(0.45, `rgba(112, 206, 255, ${0.32 * a})`);
      grad.addColorStop(1, "rgba(64, 150, 255, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(point.x, point.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    const flick = 1 + Math.sin(game.time * 40) * 0.07;
    ctx.save();
    ctx.translate(fb.x, fb.y);
    ctx.scale(flick, flick);

    // 外圈冰蓝光晕
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
    glow.addColorStop(0, "rgba(255, 255, 255, 0.95)");
    glow.addColorStop(0.28, "rgba(196, 242, 255, 0.85)");
    glow.addColorStop(0.55, "rgba(92, 190, 255, 0.48)");
    glow.addColorStop(1, "rgba(50, 140, 255, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();

    // 向后飘的蓝焰火舌
    const tongues = [
      { x: -8, y: 0, s: 1.5, rot: 0.02 },
      { x: -5, y: -5.5, s: 1.0, rot: -0.55 },
      { x: -5, y: 5.5, s: 1.0, rot: 0.55 },
    ];
    for (const t of tongues) {
      ctx.save();
      ctx.translate(t.x, t.y);
      ctx.rotate(t.rot);
      ctx.scale(t.s, t.s);
      const flame = ctx.createLinearGradient(4, 0, -14, 0);
      flame.addColorStop(0, "rgba(236, 252, 255, 0.95)");
      flame.addColorStop(0.5, "rgba(132, 214, 255, 0.75)");
      flame.addColorStop(1, "rgba(74, 160, 246, 0)");
      ctx.beginPath();
      ctx.moveTo(4, 0);
      ctx.bezierCurveTo(-2, -6.5, -10, -3.5, -14, 0);
      ctx.bezierCurveTo(-10, 3.5, -2, 6.5, 4, 0);
      ctx.closePath();
      ctx.fillStyle = flame;
      ctx.fill();
      ctx.restore();
    }

    // 亮白核心
    const core = ctx.createRadialGradient(-1, -1, 0, 0, 0, 9);
    core.addColorStop(0, "#ffffff");
    core.addColorStop(0.5, "#e7fbff");
    core.addColorStop(1, "rgba(163, 230, 255, 0)");
    ctx.fillStyle = core;
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();

    ctx.restore();
  }

  function drawFireballs() {
    for (const fb of game.fireballs) drawFireball(fb);
  }

  function drawParticles() {
    for (const p of game.particles) {
      const a = Math.max(0, p.life / p.maxLife);

      if (p.type === "smoke") {
        const r = p.size * (1 + (1 - a) * 0.9);
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        grad.addColorStop(0, `rgba(214, 244, 255, ${0.26 * a})`);
        grad.addColorStop(0.6, `rgba(170, 224, 250, ${0.16 * a})`);
        grad.addColorStop(1, "rgba(150, 210, 245, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      if (p.type === "spark") {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const r = p.size * 3;
        const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
        grad.addColorStop(0, `rgba(255, 255, 255, ${0.9 * a})`);
        grad.addColorStop(0.4, `rgba(158, 228, 255, ${0.55 * a})`);
        grad.addColorStop(1, "rgba(90, 180, 255, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        continue;
      }

      // 冰晶碎片
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      roundRectPath(ctx, -p.size / 2, -p.size / 3, p.size, p.size * 0.66, 1.2);
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.7)";
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
    }
  }

  // 技能按钮内的蓝色火焰球标志
  function drawSkillEmblem(cx, cy, active) {
    ctx.save();
    ctx.translate(cx, cy);

    // 上方火苗
    const flame = ctx.createLinearGradient(0, -16, 0, 2);
    if (active) {
      flame.addColorStop(0, "#ffffff");
      flame.addColorStop(0.5, "#c8efff");
      flame.addColorStop(1, "#63bce9");
    } else {
      flame.addColorStop(0, "#f2f6f8");
      flame.addColorStop(0.5, "#d5dfe5");
      flame.addColorStop(1, "#a3b4bf");
    }
    ctx.beginPath();
    ctx.moveTo(0, -17);
    ctx.bezierCurveTo(7, -9, 5, -2, 0, 0);
    ctx.bezierCurveTo(-5, -2, -7, -9, 0, -17);
    ctx.closePath();
    ctx.fillStyle = flame;
    ctx.fill();

    // 蓝色火焰球
    const ball = ctx.createRadialGradient(-2.5, -2.5, 1, 0, 1, 10);
    if (active) {
      ball.addColorStop(0, "#ffffff");
      ball.addColorStop(0.45, "#cdf3ff");
      ball.addColorStop(1, "#4fb1e6");
    } else {
      ball.addColorStop(0, "#f7fafb");
      ball.addColorStop(0.45, "#d6e0e6");
      ball.addColorStop(1, "#a0b2bd");
    }
    ctx.beginPath();
    ctx.arc(0, 1, 9, 0, Math.PI * 2);
    ctx.fillStyle = ball;
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
    ctx.stroke();

    // 球心高光
    ctx.beginPath();
    ctx.arc(-2.5, -2, 2.1, 0, Math.PI * 2);
    ctx.fillStyle = active
      ? "rgba(255, 255, 255, 0.9)"
      : "rgba(255, 255, 255, 0.65)";
    ctx.fill();

    ctx.restore();
  }

  // 右下角技能按钮：按充能比例显示进度环，满格时蓝色高亮
  function drawSkillButton() {
    if (game.state === "over") return;
    const { x: cx, y: cy, r } = SKILL;
    const full = game.energy >= MAX_ENERGY;
    const ratio = Math.max(0, Math.min(1, game.energy / MAX_ENERGY));

    ctx.save();
    if (!full) ctx.globalAlpha = 0.68;

    // 外圈白色底 + 柔和阴影
    ctx.save();
    ctx.shadowColor = "rgba(8, 50, 80, 0.4)";
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
    ctx.fill();
    ctx.restore();

    // 主体渐变：未满置灰，满格冰蓝高亮
    const grad = ctx.createLinearGradient(cx, cy - r, cx, cy + r);
    if (full) {
      grad.addColorStop(0, "#d8f6ff");
      grad.addColorStop(0.5, "#8fdcfb");
      grad.addColorStop(1, "#53b2e4");
    } else {
      grad.addColorStop(0, "#e4ebef");
      grad.addColorStop(1, "#aab9c3");
    }

    if (full) {
      ctx.save();
      ctx.shadowColor = "rgba(96, 210, 250, 0.85)";
      ctx.shadowBlur = 16;
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    if (full) ctx.restore();

    // 白色描边 + 内圈
    ctx.lineWidth = 3;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
    ctx.stroke();

    drawSkillEmblem(cx, cy, full);
    ctx.restore();

    // 外圈充能进度环
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r + 5, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.3)";
    ctx.lineWidth = 3;
    ctx.stroke();

    if (ratio > 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, r + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
      ctx.strokeStyle = full ? "rgba(110, 225, 255, 1)" : "rgba(94, 188, 228, 0.95)";
      ctx.lineWidth = 3.5;
      ctx.lineCap = "round";
      ctx.shadowColor = "rgba(96, 210, 250, 0.9)";
      ctx.shadowBlur = full ? 12 : 5;
      ctx.stroke();
    }
    ctx.restore();

    // 满格闪光
    if (full) {
      const pulse = 0.55 + 0.45 * Math.sin(game.time * 5);
      drawIceSparkle(cx + r + 6, cy - r - 2, 4.5, pulse);
      drawIceSparkle(cx - r - 3, cy + r - 2, 3.2, pulse * 0.9);
    }
  }

  // ---- 7.6 HUD：左上「得分」，右上「最高」 ----
  function drawHUD() {
    const topShade = ctx.createLinearGradient(0, 0, 0, 104);
    topShade.addColorStop(0, "rgba(10, 48, 80, 0.28)");
    topShade.addColorStop(1, "rgba(10, 48, 80, 0)");
    ctx.fillStyle = topShade;
    ctx.fillRect(0, 0, WORLD.width, 104);

    drawText("得分", 20, 28, {
      size: 12,
      color: "#ecf9ff",
      align: "left",
      stroke: "#123a5a",
      strokeWidth: 3,
      shadowBlur: 4,
    });
    drawText(String(game.score), 20, 62, {
      size: 34,
      color: "#ffffff",
      align: "left",
      stroke: "#123a5a",
      strokeWidth: 6,
      shadowBlur: 8,
      shadowOffsetY: 3,
    });

    drawText("最高", WORLD.width - 20, 28, {
      size: 12,
      color: "#ecf9ff",
      align: "right",
      stroke: "#123a5a",
      strokeWidth: 3,
      shadowBlur: 4,
    });
    drawText(String(game.best), WORLD.width - 20, 62, {
      size: 34,
      color: "#ffffff",
      align: "right",
      stroke: "#123a5a",
      strokeWidth: 6,
      shadowBlur: 8,
      shadowOffsetY: 3,
    });
  }

  function drawReadyOverlay() {
    ctx.fillStyle = "rgba(255, 255, 255, 0.1)";
    ctx.fillRect(0, 0, WORLD.width, GROUND_Y);

    drawText("准备开始", WORLD.width / 2, 170, {
      size: 34,
      color: "#ffffff",
      stroke: "#14557f",
      strokeWidth: 7,
      shadowColor: "rgba(10, 60, 95, 0.35)",
      shadowBlur: 10,
      shadowOffsetY: 4,
    });

    // 提示文字闪烁
    if (Math.floor(game.time * 2) % 2 === 0) {
      drawText("点击屏幕起飞", WORLD.width / 2, 228, {
        size: 15,
        color: "#ffffff",
        stroke: "#14557f",
        strokeWidth: 4,
        shadowBlur: 5,
      });
    }
  }

  // 结算卡片角落悬挂的小冰锥
  function drawIcicle(x, y, w, h) {
    const grad = ctx.createLinearGradient(0, y, 0, y + h);
    grad.addColorStop(0, "#f2fdff");
    grad.addColorStop(0.6, "#c8ebf9");
    grad.addColorStop(1, "#8fcee9");
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y);
    ctx.lineTo(x + w / 2, y);
    ctx.lineTo(x + 1, y + h);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.75)";
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  // ---- 7.6 结算卡片：冰冻质感面板 ----
  function drawGameOverOverlay() {
    // 暗层淡入
    const fade = Math.min(1, game.overTime / 0.35);
    ctx.fillStyle = `rgba(10, 40, 65, ${0.3 * fade})`;
    ctx.fillRect(0, 0, WORLD.width, GROUND_Y);

    const appear = Math.min(1, Math.max(0, (game.overTime - 0.1) / 0.24));
    if (appear <= 0) return;
    const ease = 1 - Math.pow(1 - appear, 3);

    const panelW = 300;
    const panelH = 226;
    const px = (WORLD.width - panelW) / 2;
    const py = 232;
    const centerX = WORLD.width / 2;

    ctx.save();
    // 轻微弹入动画
    ctx.translate(centerX, py + panelH / 2);
    ctx.scale(0.9 + 0.1 * ease, 0.9 + 0.1 * ease);
    ctx.translate(-centerX, -(py + panelH / 2));
    ctx.globalAlpha = ease;

    // 冰冻卡片阴影（柔和冷光）
    ctx.save();
    ctx.shadowColor = "rgba(60, 150, 190, 0.35)";
    ctx.shadowBlur = 30;
    ctx.shadowOffsetY = 12;
    roundRectPath(ctx, px, py, panelW, panelH, 24);
    ctx.fillStyle = "rgba(246, 253, 255, 0.9)";
    ctx.fill();
    ctx.restore();

    // 厚冰棱边缘
    roundRectPath(ctx, px, py, panelW, panelH, 24);
    ctx.lineWidth = 9;
    const rim = ctx.createLinearGradient(px, py, px + panelW, py + panelH);
    rim.addColorStop(0, "rgba(238, 252, 255, 0.95)");
    rim.addColorStop(0.5, "rgba(170, 222, 244, 0.85)");
    rim.addColorStop(1, "rgba(118, 188, 220, 0.92)");
    ctx.strokeStyle = rim;
    ctx.stroke();

    // 冰蓝色描边
    roundRectPath(ctx, px + 2, py + 2, panelW - 4, panelH - 4, 22);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "rgba(88, 162, 200, 0.7)";
    ctx.stroke();

    // 四周碎霜
    ctx.save();
    roundRectPath(ctx, px, py, panelW, panelH, 24);
    ctx.clip();
    const frostSpots = [
      [px + 18, py + 16, 36],
      [px + panelW - 22, py + 24, 30],
      [px + 24, py + panelH - 20, 34],
      [px + panelW - 28, py + panelH - 24, 28],
    ];
    for (const [fx, fy, fr] of frostSpots) {
      const patch = ctx.createRadialGradient(fx, fy, 1, fx, fy, fr);
      patch.addColorStop(0, "rgba(255, 255, 255, 0.6)");
      patch.addColorStop(0.6, "rgba(226, 248, 255, 0.28)");
      patch.addColorStop(1, "rgba(220, 245, 255, 0)");
      ctx.fillStyle = patch;
      ctx.beginPath();
      ctx.arc(fx, fy, fr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 角落小冰锥
    drawIcicle(px + 24, py + panelH - 6, 13, 22);
    drawIcicle(px + 48, py + panelH - 4, 9, 15);
    drawIcicle(px + panelW - 30, py + panelH - 6, 14, 24);
    drawIcicle(px + panelW - 52, py + panelH - 4, 9, 16);

    // 内部柔和高光
    roundRectPath(ctx, px + 7, py + 7, panelW - 14, panelH - 14, 18);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
    ctx.stroke();

    // 标题：冰蓝冰霜字 + 白色高光
    const titleGrad = ctx.createLinearGradient(0, py + 20, 0, py + 64);
    titleGrad.addColorStop(0, "#e8fbff");
    titleGrad.addColorStop(0.35, "#8fd8f2");
    titleGrad.addColorStop(0.75, "#4aa9d6");
    titleGrad.addColorStop(1, "#2f86b8");
    drawText("游戏结束", centerX, py + 42, {
      size: 38,
      color: titleGrad,
      stroke: "rgba(255, 255, 255, 0.95)",
      strokeWidth: 2,
      shadowColor: "rgba(90, 190, 230, 0.55)",
      shadowBlur: 12,
      shadowOffsetY: 2,
    });

    // 新纪录提示
    if (game.newBest && Math.floor(game.overTime * 3) % 2 === 0) {
      drawText("新纪录!", centerX, py + 72, {
        size: 13,
        color: "#5db8df",
        shadowColor: null,
      });
    }

    // 分栏标签
    drawText("得分", centerX - 72, py + 103, {
      size: 12,
      color: "#8aa4b6",
      shadowColor: null,
    });
    drawText("最高纪录", centerX + 72, py + 103, {
      size: 12,
      color: "#8aa4b6",
      shadowColor: null,
    });

    // 大号白色数字 + 深蓝描边
    drawText(String(game.score), centerX - 72, py + 138, {
      size: 36,
      color: "#ffffff",
      stroke: "#1d4d75",
      strokeWidth: 6,
      shadowColor: "rgba(29, 77, 117, 0.28)",
      shadowBlur: 4,
      shadowOffsetY: 2,
    });
    drawText(String(game.best), centerX + 72, py + 138, {
      size: 36,
      color: "#ffffff",
      stroke: "#1d4d75",
      strokeWidth: 6,
      shadowColor: "rgba(29, 77, 117, 0.28)",
      shadowBlur: 4,
      shadowOffsetY: 2,
    });

    // 中间分隔线
    ctx.fillStyle = "rgba(24, 64, 100, 0.1)";
    ctx.fillRect(centerX - 0.75, py + 88, 1.5, 66);

    // 浅蓝色圆角重启按钮
    const btnW = 216;
    const btnH = 40;
    const bx = centerX - btnW / 2;
    const by = py + 166;

    ctx.save();
    ctx.shadowColor = "rgba(48, 140, 180, 0.3)";
    ctx.shadowBlur = 12;
    ctx.shadowOffsetY = 4;
    roundRectPath(ctx, bx, by, btnW, btnH, 20);
    const btnGrad = ctx.createLinearGradient(0, by, 0, by + btnH);
    btnGrad.addColorStop(0, "#e8fbff");
    btnGrad.addColorStop(0.5, "#ace3f7");
    btnGrad.addColorStop(1, "#6fc3e9");
    ctx.fillStyle = btnGrad;
    ctx.fill();
    ctx.restore();

    // 冰晶描边
    roundRectPath(ctx, bx, by, btnW, btnH, 20);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = "rgba(255, 255, 255, 0.95)";
    ctx.stroke();

    roundRectPath(ctx, bx + 4, by + 4, btnW - 8, btnH - 8, 16);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = "rgba(74, 150, 190, 0.45)";
    ctx.stroke();

    // 按钮顶部高光与冰晶反光
    roundRectPath(ctx, bx + 9, by + 4, btnW - 18, 7, 3.5);
    ctx.fillStyle = "rgba(255, 255, 255, 0.55)";
    ctx.fill();
    drawIceSparkle(bx + 20, by + 13, 3, 0.8);
    drawIceSparkle(bx + btnW - 22, by + 16, 2.4, 0.65);

    drawText("点击重新开始", centerX, by + btnH / 2 + 1, {
      size: 14,
      color: "#ffffff",
      stroke: "#1b4a73",
      strokeWidth: 4,
      shadowBlur: 4,
    });

    ctx.restore();
  }

  function render() {
    // 每帧重设缩放，保证高分屏与窗口缩放后依然清晰
    ctx.setTransform(view.sx, 0, 0, view.sy, 0, 0);
    ctx.imageSmoothingEnabled = true;

    // 撞击时的轻微屏幕震动
    if (game.shake > 0.2) {
      ctx.translate(
        (Math.random() - 0.5) * game.shake,
        (Math.random() - 0.5) * game.shake
      );
    }

    drawSky();
    drawCity();
    for (const cloud of clouds) drawCloud(cloud);
    drawPipes();
    drawGround();
    drawBird();
    drawFireballs();
    drawParticles();
    drawHUD();

    if (game.state === "ready") drawReadyOverlay();
    else if (game.state === "over") drawGameOverOverlay();

    // 技能按钮始终浮在画面上层（结算时隐藏）
    drawSkillButton();
  }

  /* ======================================================================
   * 8. 输入：键盘 / 鼠标 / 触屏
   * ==================================================================== */
  // 把屏幕坐标换算到逻辑坐标，用于判断技能按钮点击
  function pointerToWorld(event) {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: ((event.clientX - rect.left) / rect.width) * WORLD.width,
      y: ((event.clientY - rect.top) / rect.height) * WORLD.height,
    };
  }

  function isSkillButtonHit(point) {
    if (!point) return false;
    const dx = point.x - SKILL.x;
    const dy = point.y - SKILL.y;
    // 触摸目标比视觉半径略大，方便手机点击
    return dx * dx + dy * dy <= 30 * 30;
  }

  function handlePress(event) {
    if (event && event.cancelable) event.preventDefault();

    // 首次交互解锁背景音乐（仅此一次）
    unlockMusic();

    // 点在技能按钮上时只释放技能，不触发跳跃
    if (event && event.type === "pointerdown") {
      const point = pointerToWorld(event);
      if (game.state !== "over" && isSkillButtonHit(point)) {
        activateSkill();
        return;
      }
    }

    if (game.state === "ready") {
      startGame();
    } else if (game.state === "playing") {
      flap();
    } else if (game.state === "over" && game.overTime > 0.65) {
      // 结束 0.65 秒后允许点击重开，避免死亡瞬间误触
      resetToReady();
      startGame();
    }
  }

  canvas.addEventListener("pointerdown", handlePress, { passive: false });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  window.addEventListener("keydown", (event) => {
    if (event.repeat) return;

    // S 键释放「蓝焰冲刺」，与跳跃互不干扰
    if (event.code === "KeyS") {
      event.preventDefault();
      unlockMusic();
      activateSkill();
      return;
    }

    if (
      event.code === "Space" ||
      event.code === "ArrowUp" ||
      event.code === "KeyW" ||
      event.code === "Enter"
    ) {
      handlePress(event);
    }
  });

  // 切到后台时暂停音乐并丢弃时间差，避免回来时瞬间移动
  let lastTime = 0;
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      lastTime = 0;
      pauseMusic();
    } else if (musicUnlocked) {
      // 从后台回来时从原进度继续，不重置 currentTime
      playMusic();
    }
  });

  /* ======================================================================
   * 9. 主循环
   * ==================================================================== */
  function loop(now) {
    if (!lastTime) lastTime = now;
    let dt = (now - lastTime) / 1000;
    lastTime = now;

    // 限制单帧最大时间，避免切后台回来时“瞬移”穿过管道
    if (dt > 1 / 30) dt = 1 / 30;

    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  function init() {
    resizeCanvas();
    initClouds();
    requestAnimationFrame(loop);
  }

  window.addEventListener("resize", resizeCanvas);
  window.addEventListener("orientationchange", resizeCanvas);
  init();
})();
