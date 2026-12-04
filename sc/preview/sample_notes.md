# 海洋崛起美术风格样张

这是《美术素材.md》第 5 节要求的量产前样张。画面包含木屋、火电厂一代、浮城公寓、主角、捕鱼船和森林岛。

- `preview/style_noon.png` 和 `preview/style_night.png` 是同一机位的正午、夜晚输出。打开 `preview/index.html` 可切换照明，预览页引用项目原有海面与木板纹理。
- `src/grid_template.svg` 覆盖宽 1–5 格、深 1–4 格的 20 种占地。黄色圆点是北角锚点，紫色标尺每格 16 lp。SVG 的输出尺寸为逻辑尺寸的四倍。`src/*.ora` 是可用 Krita 或 GIMP 打开的 4× 分层源文件。发光层默认关闭。
- `atlas/` 提供 `build`、`actor`、`world` 三类图集的 `@1x / @2x / @4x` PNG 与 PixiJS JSON。透明留白按比例缩放，图集带透明边缘的 RGB 外溢。样张里的甲板沿用项目纹理，图集中的帧均为样张新素材。
- `meta/` 记录画布、锚点、发光图层及烟点等。坐标基于画布左上角，单位为逻辑像素。

预览用项目的 Canvas 2D 路线与现有夜晚 CSS 滤镜，另加一层紫色叠色和按元数据合成的加色灯光。当前工作区没有文档提到的 PixiJS 渲染路径，因此无法在该引擎验证 mipmap 和正式接入。建筑层只覆盖样张使用的外观。角色为单个站姿，捕鱼船为 `d00`，森林岛为整岛样张。等风格确认后，再制作清单中的变体、动画、模块与其余 P0–P2 项目。

## 图像生成提示词

使用内置 ImageGen 生成六个透明底底稿。随后按网格校正建筑、拆分发光形状并导出三档图集。提示词如下。

### cabin

Use case: stylized-concept. A single isolated production game sprite for Ocean Rise, original hand-painted gouache miniature, matte hand-painted textures and visible restrained brushwork, calm warm post-flood maritime world, cream/teal/rust-muted palette, readable silhouette of a strategy game, neutral sunny midday with diffuse upper-left light, top face brightest and right front face darkest. Orthographic 2:1 dimetric isometric camera with parallel world axes projecting at +26.565 and -26.565 degrees from horizontal, matched geometry and absolutely no convergence. True transparent background, no floor, drop shadow, ground-plane, water, glowing accents, sky, any text, border, labels or watermarks. Full object centered, fill frame with generous clear padding.
Subject: 2×2 square-footprint small recycled floating settlement timber cottage. Warm cream plank walls, compact symmetrical brick red gable tile roof in terracotta #c8553d, squat tiny chimney above back roof, muted non-luminous teal-dark window panes grouped in a pair on the left front wall, front wood door, potted pink flowers and a small patched shutter. The building sits straight on the environment deck so do not illustrate an extra platform. Charmed, clear iconic cottage silhouette.

### pp1

Use case: stylized-concept. A single isolated production game sprite for Ocean Rise, original hand-painted gouache miniature, matte hand-painted textures and visible restrained brushwork, calm warm post-flood maritime world, cream/teal/rust-muted palette, readable silhouette of a strategy game, neutral sunny midday with diffuse upper-left light, top face brightest and right front face darkest. Orthographic 2:1 dimetric isometric camera with parallel world axes projecting at +26.565 and -26.565 degrees from horizontal, matched geometry and absolutely no convergence. True transparent background, no floor, drop shadow, ground-plane, water, glowing accents, sky, any text, border, labels or watermarks. Full object centered, fill frame with generous clear padding.
Subject: 2×2 square-footprint compact first-generation coal power plant. One low brick workshop with weathered steel roof, one tall cylindrical chimney with a single faded red band at the rear, curved muted warm brass feed pipes and an attached rounded boiler. Small dark window panels with distinct rectangular edges on the left front face, pipe patchwork, small coiled cable. Exclude smoke, steam, lights and shadow. Building sits directly on the environment deck, no extra platform. Distinct robust red-brick silhouette.

### apartment

Use case: stylized-concept. A single isolated production game sprite for Ocean Rise, original hand-painted gouache miniature, matte hand-painted textures and visible restrained brushwork, calm warm post-flood maritime world, cream/teal/rust-muted palette, readable silhouette of a strategy game, neutral sunny midday with diffuse upper-left light, top face brightest and right front face darkest. Orthographic 2:1 dimetric isometric camera with parallel world axes projecting at +26.565 and -26.565 degrees from horizontal, matched geometry and absolutely no convergence. True transparent background, no floor, drop shadow, ground-plane, water, glowing accents, sky, any text, border, labels or watermarks. Full object centered, fill frame with generous clear padding.
Subject: 2×2 square-footprint floating town blue-grey high-rise apartment block, modular steel and pale teal glazing, tall and slim with stacked balconies, ivory laundry and plants, rooftop fenced little garden and a slim antenna. Well-defined unobscured individual muted dark window panels in a consistent grid. Thin unlit cyan signage traces with no lettering. Building sits straight on environment deck, no extra platform. No glow. Aim for welcoming human-scale maintenance, softly painted muted steel and teal.

### hero

Use case: stylized-concept. A single isolated production game sprite for Ocean Rise, original hand-painted gouache miniature, matte hand-painted textures and visible restrained brushwork, calm warm post-flood maritime world, cream/teal/rust-muted palette, readable silhouette of a strategy game, neutral sunny midday with diffuse upper-left light, top face brightest and right front face darkest. Orthographic 2:1 dimetric isometric camera with parallel world axes projecting at +26.565 and -26.565 degrees from horizontal, matched geometry and absolutely no convergence. True transparent background, no floor, drop shadow, ground-plane, water, glowing accents, sky, any text, border, labels or watermarks. Full object centered, fill frame with generous clear padding.
Subject: One tiny full-body original human protagonist standing in a neutral idle pose, seen at the same 2:1 strategy-game isometric downward view from the front at three quarters, facing screen lower-right. Dark short hair, deep navy work coat #2f4f6f, distinctive vermilion scarf #e8433d gently trailing, warm skin, dark teal trousers and patched brown boots. Broad simple color masses, small caricatured proportions suited for a 19-pixel character. No items in hands or feet shadow.

### fish

Use case: stylized-concept. A single isolated production game sprite for Ocean Rise, original hand-painted gouache miniature, matte hand-painted textures and visible restrained brushwork, calm warm post-flood maritime world, cream/teal/rust-muted palette, readable silhouette of a strategy game, neutral sunny midday with diffuse upper-left light, top face brightest and right front face darkest. Orthographic 2:1 dimetric isometric camera with parallel world axes projecting at +26.565 and -26.565 degrees from horizontal, matched geometry and absolutely no convergence. True transparent background, no floor, drop shadow, ground-plane, water, glowing accents, sky, any text, border, labels or watermarks. Full object centered, fill frame with generous clear padding.
Subject: One compact small white fishing motorboat for the flooded world, with brick red deck, gray-blue trim and a small teal roof over a cream wheelhouse, recognizable open working rear deck and neatly rolled sea-green net. Bow points directly to the right horizontally for a d00 direction sprite, viewer looking down at the isometric angle, the starboard side visible. Small crisp dark rectangular cabin window. Show the full hull including keel. No ocean, waterline, spray, wake, scene, or pedestal.

### island

Use case: stylized-concept. A single isolated production game sprite for Ocean Rise, original hand-painted gouache miniature, matte hand-painted textures and visible restrained brushwork, calm warm post-flood maritime world, cream/teal/rust-muted palette, readable silhouette of a strategy game, neutral sunny midday with diffuse upper-left light, top face brightest and right front face darkest. Orthographic 2:1 dimetric isometric camera with parallel world axes projecting at +26.565 and -26.565 degrees from horizontal, matched geometry and absolutely no convergence. True transparent background, no floor, drop shadow, ground-plane, water, glowing accents, sky, any text, border, labels or watermarks. Full object centered, fill frame with generous clear padding.
Subject: One isolated raised forest island for a maritime strategy game, approximately 6×6 world cells diameter, with irregular cream sand beach surrounding three low green grass terraces and a cluster of round-canopy trees and firs only on upper ground. Irregular coastal silhouette, shallow cuts in slate-gray earth, small sandy path, sunlit subtle grass flecks. Only the island above water, no sea/lake, painted ocean, off-island foam, ground plane, white space decoration, or building. Centered full object is wider than it is tall.

