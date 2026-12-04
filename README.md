# 海洋崛起 · Ocean Rise

单机 2.5D 海上求生建造游戏（赛博朋克 × 宫崎骏画风）。纯 HTML5 + Canvas，无需安装任何依赖。

## 在线试玩

<https://liuhongtao1981.github.io/seaworld/>（GitHub Pages，由 `gh-pages` 分支发布）

更新线上版本：`git push origin main main:gh-pages`

## 运行

- 直接双击 `index.html` 用浏览器打开即可；或
- `python serve.py`，然后访问 http://localhost:8642

## 声音

背景音乐和环境声由 `js/audio.js` 用 Web Audio 实时合成，不需要音频文件。海浪、风、雨是环境声；音乐是 D 小调的慢速铺底和弦加稀疏的八音盒旋律，会随昼夜、天气、战斗和升空变化（有电之后的夜晚会加入合成器琶音）。浏览器要求先有一次点击才能发声。按 M 或底部的 🔊 静音，帮助（H）里可以分别调音乐和环境声的音量。

## 美术素材

正式素材放在 `sc/`（按 `美术素材.md` 制作）。游戏启动时加载 `@2x` 图集和界面图标；任何一项缺失都会自动退回代码绘制的画面，地址后加 `?noart` 可以强制关闭素材。

- 素材更新后运行一次 `python tools/build_assets.py`，它会把 `sc/atlas`、`sc/meta` 的索引打包成 `js/assets_data.js`（双击打开时浏览器不允许直接读取本地 JSON）。
- 双击 `index.html` 时只能用 Canvas2D 渲染（浏览器不允许把本地图片上传成 WebGL 纹理）。想在有显卡的机器上用 PixiJS，请双击 `启动游戏.bat` 或运行 `python serve.py`。

## 渲染器

启动时自动选择，按 H 打开帮助可以看到当前用的是哪个：

- 有显卡加速 → **PixiJS (WebGL)**
- WebGL 只是由 CPU 模拟（例如显卡显示为 "Microsoft Basic Render Driver"）→ **Canvas2D**，这种环境下它实测更快
- 地址后加 `?pixi` 或 `?canvas` 可强制指定；帧率持续偏低时两种渲染器都会自动降低渲染分辨率

存档自动保存在浏览器 localStorage（每 60 秒、关闭页面时；也可点 💾）。

## 操作

| 操作 | 说明 |
|---|---|
| 左键 | 打捞漂浮物 / 选择建筑、船只、海岛、敌人 |
| 右键海面 | 设定航向（需要风帆或发动机）；建造模式下取消 |
| WASD / 方向键 | 手动驾驶基地 |
| 拖动 / 滚轮 | 平移 / 缩放视角，空格回到基地 |
| F E X T P V H | 捕鱼、扩建、拆除、科技树、人员、船队、帮助 |
| M | 静音 / 恢复声音 |
| R | 放置建筑时旋转 90° |
| 双击建筑 / G | 搬迁：再点新位置放下（免费，可按 R 旋转） |
| Del | 拆除当前选中的建筑（返还一半材料） |
| X 后点空地块 | 把空的浮力单元收回库存，可重新铺到别处 |
| 选中捕鱼船后右键 | 亲自指挥它驶向某片海域或鱼群（面板里可恢复自动） |
| 雷达 | 点击直接设定航向 |

## 文件

- `js/data.js` —— 全部数值配置（建筑、科技树、船只、武器、海岛……），调平衡改这里
- `js/state.js` —— 存档状态、资源/人口/科技工具函数
- `js/sim.js` —— 经济生产、人口生存、舰队、航行、战斗
- `js/world.js` —— 海上世界：漂浮物、求救者、海岛、商船、海盗、非玩家基地、交易与拼接
- `js/render_pixi.js` —— PixiJS (WebGL) 渲染器：水面着色器、烘焙精灵、叠加灯光、粒子
- `js/render.js` —— Canvas2D 画师：为 PixiJS 烘焙贴图（建筑、甲板、海岛、船），同时是没有显卡加速时的备用渲染器
- `lib/pixi.min.js` —— PixiJS 8.23.0（MIT 许可，见 `lib/pixi.LICENSE`）
- `js/assets.js` / `js/assets_data.js` —— 素材加载器与图集索引（后者由 `tools/build_assets.py` 生成）
- `js/render_art.js` —— 用素材绘制甲板、建筑、人物、船只、海岛、敌方基地（素材缺失时返回给程序化画法）
- `js/ui_art.js` —— 界面图标、缩略图、头像、插画的映射
- `sc/` —— 美术素材；`tools/build_assets.py` —— 素材索引打包脚本
- `js/ui.js` / `js/main.js` —— 界面面板、输入、主循环
