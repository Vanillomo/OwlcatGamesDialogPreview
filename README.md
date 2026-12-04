# Owlcat Games Dialog Preview

直接打开 `WhatTheFuckOwlcat.html` 浏览。用左上角切换《战锤40K行商浪人》和《开拓者正义之怒》。左侧按原作目录列出原版对话，选择后自动展示所有可达节点、说话人、文本和条件／动作标记。共用节点与循环引用可跳到同一张卡片。顶部可勾选多个原版语言上下对照。右上角可收起的缩略图支持点击定位、拖动视口框和方向键移动。

## 更新数据

维护者运行下面的命令，从本机游戏目录生成静态网页数据。

```powershell
node build-catalog.mjs "E:/SteamLibrary/steamapps/common/Warhammer 40,000 Rogue Trader" "dialog.catalog.js"
```

《开拓者正义之怒》使用游戏安装目录中的 `blueprints.zip` 和 `Wrath_Data/StreamingAssets/Localization`。

```powershell
node --max-old-space-size=1536 build-catalog.mjs "E:/SteamLibrary/steamapps/common/Pathfinder Second Adventure" "wrath/dialog.catalog.js" wrath
```

源码和预生成的 `dialog.catalog.js`、`dialog.search.js`、`locales/` 放在同一目录。网页自动读取这份静态数据，可以直接用浏览器打开，也可以通过静态站点托管。浏览时无需选择或导入文件。
