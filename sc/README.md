# 海洋崛起 · P0–P2 美术素材

按 [美术素材.md](../美术素材.md) 第 4.1–4.9 节交付。确认过的正午和夜晚样张保留在 `preview/`。

## 文件索引

| 路径 | 内容 |
| --- | --- |
| [manifest.json](manifest.json) | 统一查询入口。帧 ID 映射到三档图集，独立文件记录优先级和输出尺寸 |
| [meta/counts.json](meta/counts.json) | 交付数量、动画组数和各分辨率图集页数 |
| [atlas/](atlas/) | 直通 alpha PNG、PixiJS JSON、逐级 PNG mipmap。贴图页后缀 `_02`、`_03` 表示续页 |
| [meta/](meta/) | 建筑占地、北角锚点、灯光、烟点、部件中心、船径向、变体、12 fps 动画 |
| [src/](src/) | 4× OpenRaster 分层母版、可编辑等距网格、ImageGen 原始底稿 |
| [tex/](tex/) | 平铺海纹、泡沫带、云和雨云 |
| [ui/](ui/) | SVG 图标、建筑缩略图、头像、标题、雷达和面板装饰、指针与热点 |
| [art/](art/) | 标题、五张开场、胜利、失败、升空视差层、星海和两种宣传横幅 |
| [preview/](preview/) | 确认过的昼夜样张与本次输出的分组总览 |

## 分组总览

[建筑全部朝向](preview/buildings.webp) · [人物与船只](preview/actors.webp) · [海岛与甲板](preview/world.webp) · [特效](preview/effects.webp) · [SVG 图标](preview/icons.webp) · [开局素材原尺寸 1×](preview/opening_1x.webp)

[正午样张](preview/style_noon.png) · [夜晚样张](preview/style_night.png) · [昼夜切换](preview/index.html)

## 文件使用

1. 在 `manifest.json` 按 ID 找到所需分辨率的图集 JSON。默认选择 `@2x`，低配选择 `@1x`，4× 按需加载。图集按分辨率合页，清单会指向帧所在的实际页。
2. 按标准 PixiJS JSON 读取 `frame`、`sourceSize`、`spriteSourceSize` 和归一化 `anchor`。建筑元数据以画布左上角为原点，锚点和灯光、粒子坐标使用逻辑像素。
3. 底图、窗光、霓虹和活动部件有各自帧。动画序列及播放属性在 `meta/animations.json`，可选外观在 `meta/variants.json`。用加色混合单独绘制自发光层。建筑发光应在场景中随供电、夜间或设备状态启闭。
4. `meta.mipmaps` 指向从二分之一尺寸到 1×1 的离线 PNG 链。采用自动生成 mipmap 的纹理加载路径时，在渲染端开启 mipmap 和线性过滤。用 HTTP 服务读取图集，Windows 环境可在仓库根目录运行 `python -m http.server 8765`。

## 制作和项目差异

插画、云、头像、三类树木和一部分建筑由内置 ImageGen 生成，并保留[提示词](meta/imagegen_prompts.json)与原稿。其余游戏帧按样张色板和 2:1 网格绘制或从同一母版派生，船只和长方形建筑的第二方向按各自投影重绘，角色西向使用东向镜像。场景光照、可控发光和动画部件使用独立图层。

当前工作区使用 Canvas 2D 和 CSS，文档所述的 PixiJS 和旧版内容表不在该工作区。素材以文档 ID 建档，当前版本能明确映射的 ID 可在清单的 `aliases` 中查找。36 个科技节点按文档的科技线和项目中可对应的节点命名。已验证文件和图集结构，正式游戏接入和 PixiJS GPU 渲染还未验证。


