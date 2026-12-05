// 海洋崛起 —— 在线排行榜的服务地址
// 留空 = 自动：如果游戏页面是从自己的游戏服务器（python serve.py）打开的，就用这台服务器的排行榜；
//             从 GitHub Pages 或双击 index.html 打开时没有服务器可用，排行榜只统计本机的小岛。
// 也可以写成自己服务器的完整地址，让别处打开的游戏页面也连过来，例如 'https://你的域名/api/rank'。
// （https 的页面只能连 https 的地址。）
'use strict';

window.ONLINE = {
  api: '',
};
