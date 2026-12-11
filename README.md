# 雨中醒来 · Wake in the Rain

一款第一人称潜行单机小游戏（网页版，Three.js / WebGL2），可直接部署到 GitHub Pages，并在 iPhone 上“添加到主屏幕”后像 App 一样全屏游玩。

**v2 画面与射击重制**：写实 PBR 贴图、月光实时阴影、环境光遮蔽（GTAO）、泛光、湿地积水与雨滴涟漪、高度雾、程序化云杉林；Gewehr 98 栓动步枪（拉栓、桥夹装填、逐发补弹）+ 鲁格 P08 手枪，两骨 IK 手臂、弹簧后坐力、机瞄、枪口焰照明、抛壳、按材质区分的弹着效果与弹孔、骨骼级命中判定（爆头/躯干/四肢）、合成枪声与村庄回声。

本仓库包含 **第一章《雨中醒来》**。完整剧本与五章结构见 [STORY.md](STORY.md)（含剧透）。

## 部署到 GitHub Pages（约 3 分钟）

1. 在 GitHub 新建一个仓库（例如 `raintown`），公开（Public）。
2. 把本文件夹里的**全部文件**上传到仓库根目录（网页上直接拖拽上传即可，注意 `.nojekyll` 也要上传）。
3. 进入仓库 **Settings → Pages**，Source 选 **Deploy from a branch**，Branch 选 `main`、目录选 `/ (root)`，保存。
4. 等 1–2 分钟，页面会给出地址：`https://你的用户名.github.io/raintown/`。

> 用 git 的话：`git init && git add . && git commit -m "chapter 1" && git branch -M main && git remote add origin https://github.com/你的用户名/raintown.git && git push -u origin main`

## 在 iPhone 上安装

1. 用 **Safari** 打开上面的地址（必须是 Safari）。
2. 点底部「分享」→「添加到主屏幕」。
3. 从桌面图标启动：全屏、横屏游玩；第一次加载后可离线运行（Service Worker 缓存）。
4. 建议戴耳机——所有声音（雨、雷、脚步、哨声、钟声）都是实时合成的。

## 操作

| | 触屏 | 键鼠 |
|---|---|---|
| 移动 | 左半屏拖动（推到边缘奔跑） | WASD，Shift 奔跑 |
| 视角 | 右半屏拖动 | 鼠标 |
| 开火 / 瞄准 | 右下大按钮 / 准星按钮 | 左键 / 右键（按住） |
| 换枪 | 换枪按钮 | 1 / 2 / Q / 滚轮 |
| 蹲伏 / 装填 | 按钮 | C / R（弹仓空：桥夹压满；未空：逐发补弹，开火可打断） |
| 交互 / 刀杀 | “查看”按钮（出现时） | E |
| 日志 / 暂停 | 右上角暂停按钮 | J / Esc |

## 本地运行

浏览器不允许直接双击打开（ES 模块需要 HTTP）。在本目录执行任一命令，然后打开 `http://localhost:8000`：

```
python3 -m http.server 8000
npx serve .
```

## 目录

```
index.html            页面与 UI
css/style.css         界面样式（含 iOS 安全区、横屏提示）
js/main.js            状态机、开场/结尾演出、HUD、存档
js/gfx.js             渲染管线：后处理链（GTAO/泛光/调色/FXAA）、雨湿材质补丁、高度雾、画质分档
js/world.js           地形（四层材质混合）、小镇拼装、月光阴影、雨与溅射、雾、闪电、碰撞与寻路、BVH 射线
js/vegetation.js      程序化云杉、落叶枯树、灌木、草丛、岩石（实例化）
js/fx.js              粒子（烟/尘/火花/血雾）、碎屑与弹壳物理、弹孔贴花、曳光、瞬时闪光
js/enemies.js         守卫：视野/听觉状态机、骨骼命中盒、受击与倒地、开火曳光与近失弹
js/player.js          第一人称移动、姿态、隐蔽度、镜头后坐力
js/weapons/           Gewehr 98 / 鲁格 P08：模型、动作（拉栓/桥夹/补弹/换枪/刀杀）、射击逻辑
js/vm/                第一人称手臂 IK 与动作系统（移植自 Claude-of-Duty，MIT）
js/audio.js           全程序化音效（WebAudio）：环境、枪声与回声、机械声、命中声
js/story.js           剧情文本与章节表
assets/tex/           程序化生成的 PBR 贴图（tools 生成，无外部素材）
assets/*.glb          村庄模块与守卫模型（来源见 CREDITS.md）
dev/vm.html           开发用：单独预览第一人称枪模与动作
sw.js / manifest      PWA：离线缓存、主屏幕图标
```

## 更新版本

修改文件后，把 `sw.js` 第一行的缓存名加一（当前 `raintown-v2`），否则已安装的手机会继续用旧缓存。

## 调试参数

- `?q=high` 高画质（4096 阴影、GTAO、4×MSAA），`?q=medium` 中（手机默认），`?q=low` 流畅
- 浏览器限制说明：画面基于 WebGL2（iOS 上 WebGPU 早期版本有闪烁问题，暂不启用）；瓶颈主要在美术资产和下载体积，而非渲染 API
- `?dpr=1` 指定渲染分辨率倍率（手机发热时可用 `?dpr=1`）
