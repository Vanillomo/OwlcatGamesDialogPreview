# Owlcat Games Dialog Preview

## 使用方法

打开 `WhatTheFuckOwlcat.html`即可使用，左上角下拉框可切换行商浪人或正义之怒，没有黑暗异端是因为还没上，没有拥王者是因为我打完就气得卸载了所以暂时没有本地游戏资源。

直链：https://vanillomo.github.io/OwlcatGamesDialogPreview/WhatTheFuckOwlcat.html 

整体网页已经跑通冒烟测试和主流程测试，行商浪人的文本搜索做了二轮搜索功能细节优化，正义之怒的搜索功能还比较原始，建议目录展开从路径寻找对话。

### 浏览对话

1. 在左侧展开章节、地点和对话文件夹，点对话名。右侧顶部会显示当前对话名和原始目录路径。
2. 对话图会自动展开所有可达分支。`Cue` 是台词或叙述，`Answer` 是玩家选项，`AnswersList` 是选项组。点卡片上的下划线引用可跳到相应节点。共用节点和回环引用会指回同一张卡片。
3. 打开「显示条件」，先勾选「显示全部条件」，再按需开关前置条件、选项显示条件、选项可选条件、动作与其他标记。条件里的 `CueSeen` 和 `AnswerSelected` 如有可解析的引用，也可以点击跳转。
4. 在「对照语言」勾选一种或多种原版语言。每张卡片里的译文从上到下排列，语言载入完成后会逐个显示。
5. 用右上角的「缩略导航」点击定位或拖动选中框。「放大导航」会把缩略图铺满对话区。用滑条或加减按钮缩放对话图，切换对话时恢复默认值到 100%。

### 搜索与定位

| 搜索选项 | 使用方法 |
| --- | --- |
| 角色名 | 输入中文名、英文名或已收录的 Blueprint 名称，例如 `帕斯卡`、`Pasqal` 或 `PascalCompanion`。结果按 **Dialog** 和 **Reaction** 展示。 |
| 字段名 | 输入任何游戏原台词文本，会在可载入的原版语言中查找。点击节点结果可跳到匹配的卡片。 |
| Dialog | 输入对话名的一部分，例如 `HeinrixFarewell`。点击结果打开整段对话。 |

全局搜索使用左上角游戏名旁的搜索栏。结果栏默认展开，顶部可按章节筛选。目录与结果栏可独立收起，也可并排显示，拖动各栏右边界即可调整宽度。搜索框旁的 **×** 会清空输入并移除结果栏。

打开一段对话后，可用右上角的「当前对话内搜索」查找这段对话里的台词。下拉结果每条显示一行预览，点击可定位到节点。再点下拉标题可折叠，点 **×** 可清空结果。

### 角色搜索的三种引用来源

| 原版引用 | 来源识别 | 搜索结果 |
| --- | --- | --- |
| **Dialog Owner** | 从启动对话动作、过场指令或 Etude 的对话覆盖中解析对话归属，例如 `StartDialog` 里的 `DialogueOwner`。 | **Dialog**，每段对话自成一行，点击打开整段。 |
| **Portrait** | Cue 的 `Speaker.m_SpeakerPortrait` 指向角色的画像引用。 | 当前地图无法稳定调用该角色Blueprint时，猫头猫代码会选择只调用肖像，常见于亚空间跳跃后在大地图的对话事件|
| **Blueprint** | Cue 的 `Speaker.m_Blueprint` 指向角色 Blueprint，例如 `PascalCompanion`。 | **Reaction**，仅限可入队队友，指进行对话时该队友是否在队伍里，也就是队友反应。 |

如果一段对话的 Owner 无法解析，索引还会用能确认的开场说话人补充 **Dialog**，这类结果标为「开场说话人」。另有按角色归组的同伴任务例外，例如 `PitMarazhai_dialog` 标为「同伴任务」

注：这部分的同伴任务需要我自己手动绑定并识别，所以我还没做完，哈哈！

### 同一个角色的不同名称

以帕斯卡为例，**`帕斯卡`、`Pasqal` 和 `Pascal` 都会搜到同一个角色**。`Pasqal` 是英文译名，原始资产里也有 `PascalCompanion` 这样的 Blueprint 名。索引汇集角色的 Blueprint 名、中英文显示名和已登记的别名，把确认属于同一角色的名称归到同一个搜索身份。明确登记的拼写变体集中在 `search-index.mjs` 的 `namedAliases`，帕斯卡对应 `['Pasqal', '帕斯卡', 'Pascal']`。伊芮梅莉斯的 `Yremeryss`、`Yremeriss`、`Iremeryss` 和 `Iremeriss` 也是同样的做法。

角色搜索优先匹配完整的已知名称，找不到完整匹配时再查部分名称。匹配时会统一全角和半角、忽略大小写，并略去空格、下划线、连字符、间隔号和句点。`Pascal` 与 `Pasqal` 的拼写差异由别名表处理。新增别名后，重新生成对应游戏的搜索索引即可让网页识别。

注：猫头猫这部分的命名代码写得极其混乱，比如伊芮梅莉斯在猫头猫代码中分别叫Yremeryss，Yremeriss和Iremeryss，需要我手工核验一个个绑定同义词。RT的我只绑了一部分，怒的还没开始绑。因此左侧直接路径展开的内容是全对话，但是搜索结果可能不全。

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
