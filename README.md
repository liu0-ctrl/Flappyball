<div align="center">

# Flappyball（软球）

一颗觉醒的冰球躲开冰管、闯关得分的小游戏。

</div>

---

## 玩法

- **点击屏幕 / 按空格键**：冰球向上跃起
- **按 S 键**（或点右下角技能按钮）：释放技能
- 每得 **2 分**充满一次技能，充满后才能释放
- 撞到冰管或落到冰面，游戏结束

---

## 本地运行

1. 下载或克隆本项目到本地。
2. 直接双击根目录下的 `index.html`，浏览器会打开并开始游戏。
3. 如果浏览器没有自动打开，右键 `index.html` → **打开方式** → 选择浏览器。

全部资源都在本地：画面由 Canvas 程序化绘制，音效与背景音乐为本地文件，不需要联网，也没有后端依赖。

---

## 目录结构

```
index.html                  游戏入口
assets/css/style.css        页面样式
assets/javascript/index.js  游戏逻辑与画面绘制
assets/audio/Main_sounds/   动作音效（开始、扇动、得分、撞击、死亡）
music/                      背景音乐
```

---

## 署名与许可

本项目基于 **DSDmark** 的 [FlappyBrid](https://github.com/DSDmark/FlappyBrid) 二次修改。

开源许可、行为准则与贡献指南见 [LICENSE](LICENSE)、[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)、[CONTRIBUTING.md](CONTRIBUTING.md)、[SECURITY.md](SECURITY.md)。
