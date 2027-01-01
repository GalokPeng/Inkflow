<h1 align="center">
  <a href="docs/inkflow.png"><img src="app/icon.svg" width="96" height="96" alt="Inkflow 标志"></a><br>
  Inkflow
</h1>

<p align="center"><strong>微信公众号 Markdown 编辑器</strong></p>
<p align="center">
  <strong>简体中文</strong> · <a href="README.en.md">English</a>
  &nbsp; | &nbsp; 2.0 开发预览 · <a href="LICENSE">MIT 许可证</a>
</p>
<p align="center">
  写作时实时预览公众号排版，一键复制到微信。<br>
  接入自己的写作模型、腾讯朱雀和公众号，即可在同一页面起草、润色、检测和发布。
</p>

![Inkflow 中文界面，左侧为本地草稿，中间为 Markdown 编辑区，右侧为公众号预览](docs/editor-zh-CN.png)

**无需注册，也无需配置 `.env`。** 草稿和设置保存在当前浏览器。默认逐步确认，公开发布和全自动模式均默认关闭。

[快速开始](#快速开始) · [编辑与排版](#编辑与排版) · [AI 助手](#ai-助手) · [检测与发布](#检测与发布) · [备份与隐私](#备份与隐私) · [部署与开发](#部署与开发) · [鸣谢](#鸣谢)

## 快速开始

推荐使用 Node.js 24 和 npm。项目要求 Node.js 22.14.0 或更高版本。

~~~sh
git clone https://github.com/GalokPeng/Inkflow.git
cd Inkflow
npm ci
npm run dev
~~~

打开 [本地编辑器](http://localhost:3000)。首次使用时，跟随高亮提示，在练习稿中试写标题、润色并还原文字、切换主题和添加图注。练习使用本地示例，不调用外部服务。随时可从底部的「新手指南」重新开始。

界面默认跟随浏览器语言。中文环境使用简体中文，其他环境使用英文。右上角可手动切换语言，正文保持原样。

| 想做什么 | 从哪里开始 | 需要准备什么 |
| --- | --- | --- |
| 手写文章或导入 Markdown | 我的草稿 → 新建草稿 / 导入 | 无 |
| 把排版好的文章粘贴到公众号 | 公众号预览 → 复制 | 在 HTTPS 或本机页面允许剪贴板访问 |
| 生成文章、起标题或润色选区 | 设置 → 文生文 API | 写作服务密钥或兼容的私有接口 |
| 为选区、段落或新文章首段配图 | 设置 → 文生图 API | 图片服务密钥或兼容的私有接口 |
| 标记疑似 AI 段落 | 设置 → 朱雀 | 朱雀检测密钥 |
| 推送草稿或提交发布 | 设置 → 微信公众号 API | 对应公众号的 AppID、AppSecret 和接口权限 |

## 编辑与排版

1. **组织草稿。** 左侧可按标题、作者、正文、文件夹和标签搜索。在「草稿库」中整理文件夹、查看文章大纲或复用图片。导入 UTF-8 Markdown 时，开头的一级标题会成为文章标题。
2. **选择样式。** 点击预览上方的主题名，在 12 款内置主题之间切换。用「排版 → 文字」调整主题色、字体、行距、字间距和缩进，再到「主题 → 自定义主题」保存。切换内置主题会重置主题色，保留其他手动排版设置。「设为默认」会影响新建和导入的 Markdown 草稿。底部的深色模式保留白底文章预览。
3. **添加图片。** 粘贴或插入 JPEG、PNG，第一张图片默认作为封面。点击预览中独占一段的单行图片可修改这一次出现的图注。「排版 → 图片」支持居中图注、自动编号、侧边标注、右侧署名或隐藏图注。
4. **检查阅读效果。** 切换到手机宽度预览。「外链转文末注释」可将外部网址按序汇总到文末，保留公众号文章链接。点击「复制」后将正文粘贴到[公众号后台](https://mp.weixin.qq.com/)，单独填写标题、作者和封面。微信可能过滤部分样式，请再预览一次。

~~~md
![清晨湖上的小船](lake.jpg "摄影 陈米娅")
~~~

上例中，图片描述是「清晨湖上的小船」，图片下方显示「摄影 陈米娅」。删除引号及其内容后，默认显示图片描述。可在「排版 → 图片」关闭「无图注时使用替代文本」。

## AI 助手

点击「AI 助手」展开右侧栏。可以一边编辑正文，一边对话、生成标题或配图。桌面端插入回复或图片后，侧栏会保持打开。再次点击「AI 助手」或按 `Esc` 收起。较窄的桌面可切换 Markdown 和预览，手机上助手从右侧滑入。

在「设置 → 文生文 API」选择服务商，填写相应信息，等待模型列表加载后保存。每个服务商分别记住密钥和模型，修改接口地址会清空对应的密钥和模型。

| 服务商 | 接口与配置 |
| --- | --- |
| 字节跳动 · 豆包 | 使用[火山方舟](https://docs.volcengine.com/docs/ark/models-api?lang=zh)北京地域的密钥。写作列表会过滤图片、视频和向量模型。 |
| 智谱 · GLM | 按密钥所属平台选择[智谱中国大陆站](https://docs.bigmodel.cn/cn/guide/start/introduction)或 [Z.AI 国际站](https://docs.z.ai/guides/overview/quick-start)。 |
| OpenAI | [模型列表](https://developers.openai.com/api/reference/resources/models/methods/list)与 [Responses](https://developers.openai.com/api/docs/quickstart)。生成请求设置 `store: false`。 |
| Claude | Anthropic [模型列表](https://platform.claude.com/docs/en/api/models/list)与 [Messages](https://platform.claude.com/docs/en/api/messages/create)。 |
| 阿里云 · 通义千问 | 按密钥所属地域填写[百炼业务空间地址](https://help.aliyun.com/zh/model-studio/compatibility-of-openai-with-dashscope)，如 `https://YOUR-WORKSPACE.cn-beijing.maas.aliyuncs.com/compatible-mode/v1`。使用 [DashScope 模型列表](https://help.aliyun.com/zh/model-studio/list-models)和 Chat Completions。 |
| 腾讯 | 支持 [TokenHub](https://cloud.tencent.com/document/product/1823/130078) 广州和新加坡节点。请使用支持获取模型列表的节点。写作密钥与朱雀检测密钥分开配置。 |
| 自定义 / 私有接口 | 填写兼容 OpenAI 的基础地址，例如 `https://ai.example.org/v1` 或 `http://localhost:11434/v1`。密钥可选。浏览器直连 `GET /models` 和非流式 `POST /chat/completions`。需在 CORS 配置中允许当前网站来源、请求方法和 Authorization、Content-Type 请求头。本地网络可能还需要浏览器授权。 |

**模型列表自动刷新。** 切换服务商或密钥、返回标签页、网络恢复时会重新加载。选择器可见且空闲时每分钟刷新一次，也可点击「刷新模型」。「自动选择」使用列表中的第一个兼容模型。若固定的模型已下架，需要重新选择。列表为空时，请检查接口地址、密钥、地域和授权，确认接口支持列出模型。

智谱的文生文、文生图和腾讯的文生图接口如果不提供模型列表，或筛选后没有兼容模型，页面会标明当前显示的是预设模型。实际可用性取决于账号权限。应用会继续自动刷新。如遇鉴权失败或限流，页面将显示相应错误。

- **整篇起草。** 打开「AI 助手 → 写文章」。若编辑器中已有标题，可直接点击「生成文章」，以当前标题为主题一键起草。也可以输入写作要求，指定读者、语气、篇幅、参考资料和文章语言。全自动模式需要明确填写写作要求。生成后会沿用当前排版，新建本地草稿，并在文末附上可编辑的 AI 辅助生成说明。
- **选区润色。** 选中文字后，点击「AI 润色」或按 `Ctrl/⌘ + Alt + P`。只向模型发送选区（最多 12,000 个字符）和改写要求。选中文字本身不会发起请求。结果直接替换原文，可点击「还原」或按 `Ctrl/⌘ + Z` 撤销。未配置服务时只显示短暂提示。
- **对话与标题。** 打开「AI 助手 → 对话」就当前文章提问，或在「标题」中生成五个候选标题。点击标题或「插入光标处」才会修改文章。请求包含标题和最多 16,000 个正文字符，对话还会发送问题和最近三轮对话的节选。关闭面板即清空对话。

### 智能配图

在「设置 → 文生图 API」选择服务商，输入密钥并选择模型。文生文和文生图独立配置。需要复用同一个密钥时，请分别填写。

| 服务商 | 配图方式 |
| --- | --- |
| 字节跳动 · 豆包 | 火山方舟 [Seedream](https://docs.volcengine.com/docs/ark/image-generation-tutorial?lang=zh) |
| 腾讯 | TokenHub [混元生图 3.5](https://cloud.tencent.com/document/product/1823/135745) 正式版或预览版 |
| OpenAI | [GPT Image](https://developers.openai.com/api/reference/resources/images/methods/generate) |
| Anthropic · Claude | [矢量插画](https://support.claude.com/en/articles/9002504-can-claude-produce-images)。通过 Messages 接口生成绘图指令，校验路径和颜色后由浏览器在本地绘制，按文本用量计费。 |
| 阿里云 · 通义千问 | 百炼 [Qwen Image](https://help.aliyun.com/zh/model-studio/qwen-image-generation-and-editing-api-reference) |
| 智谱 · GLM | [GLM-Image](https://docs.bigmodel.cn/cn/guide/models/image-generation/glm-image) |
| 自定义 / 私有接口 | 兼容 OpenAI Images 的接口 |

内置服务只列出符合已接入协议的模型，实际权限取决于地域和账号。若服务返回临时图片链接，浏览器需要通过 HTTPS 跨域读取图片。腾讯混元广州存储桶和已接入的阿里云百炼存储桶中的图片由应用服务器通过 HTTPS 转发，下载时不携带 API 密钥。

使用私有服务时填写基础地址，例如 `https://ai.example.org/v1`。浏览器直接请求 `GET /models` 和 `POST /images/generations`。请允许跨域访问并使用 HTTPS，本机 localhost 也支持 HTTP。若服务同时列出文本模型，请选用图片模型。免密本地服务可留空密钥。接口应在 `data[0].b64_json` 返回图片数据，或在 `data[0].url` 返回允许跨域读取的 HTTPS 图片地址。

- **写作时自动配图**。勾选「自动为首段配图」。先保存正文草稿，再生成一张配图。若生成图片失败，流程会在检测和发布前暂停。
- **选文配图**。选中文字，点击「选文配图」，调整描述后点击「生成并插入」。图片插入选区所在内容块下方，原文保持不变。
- **段落配图**。打开「AI 助手 → 图片」，勾选一个或多个段落，可补充画面风格。每段依次生成一张配图，也可以改选「自定义描述」。

配图默认关闭，使用时可能产生费用。每次向图片服务商发送所选文字（最多 4,000 个字符）和风格要求。图片在本地转为 1 MB 以内的 JPEG。「撤销」可一次移除手动插入的一批配图。图片仍可从图片库复用。文章备份包含正文中引用的本地图片。

## 检测与发布

### 朱雀 AI 检测

在「设置 → 朱雀」填写 [腾讯 EdgeOne Makers 密钥](https://edgeone.ai/zh/document/220768452149075968)，默认网关为 `ai-gateway.edgeone.link`。点击「朱雀 AI 检测 → 开始检测」，应用服务器会从 Markdown 中提取纯文本，去除图片和排版标记后发送给朱雀。检测密钥与腾讯写作密钥分别配置。

报告显示人工、AI 和疑似 AI 的占比。编辑器用红色标记 AI 段落，用橙色标记疑似 AI 段落。无法按顺序匹配的片段仍可在报告中查看。可在底部关闭高亮。修改正文会清除旧报告。没有密钥时，可复制纯文本到[朱雀官网](https://matrix.tencent.com/ai-detect/ai_gen_txt)手动检测。

### 微信公众号

1. 在「设置 → 微信公众号 API」添加公众号，选择「当前公众号」并保存。每个账号独立保存 AppID、AppSecret、默认封面素材 ID 和发布开关。请确认账号拥有[草稿接口](https://developers.weixin.qq.com/doc/service/api/draftbox/draftmanage/api_draft_add)与所需的[发布接口](https://developers.weixin.qq.com/doc/subscription/guide/product/publish.html)权限。
2. 核对目标 AppID 和封面，点击「推送到公众号 → 发送到公众号草稿箱」。每次发送都会创建新草稿。手动推送可跳过 AI 检测。应用会在上传前检查图片并估算 HTML 长度，再按实际图片地址复核。正文图片最大 1 MB，独立封面最大 2 MB。远程图片需要允许跨域读取。上传的封面会加入公众号永久素材库。
3. 在公众号后台校对。若已开启「允许二次确认后公开发布」，点击「发布文章 → 确认公开发布」，再「刷新发布状态」。提交后可能仍在处理。超时时请先核对后台，避免重复发送。编辑已推送的文章后，可在「历史版本 → 公众号推送记录」查看原记录。

### 全自动模式

默认关闭。先设置朱雀、公众号及发布权限，并选择封面或填写永久素材 ID。开启本次「全自动模式」，核对目标 AppID 后点击「开始并自动发布」。此操作授权本次任务自动写作、检测、发送草稿并提交公开发布，中途不再确认。写作和检测可能产生费用，请保持标签页打开。

- 只有取得有效检测结果才会继续。可设置朱雀 AI 占比上限，不计入「疑似 AI」。默认 100%，允许任何有效结果。超过上限会在上传前暂停，等待人工审核。检测结果无法验证内容真实性或作者身份。
- 每一步完成后都会保存到本地。服务或存储异常时停止。点击「停止」可以阻止后续步骤，已经发出的请求仍可能完成。写入请求不会自动重试。超时后请先在公众号后台核实结果。
- 提交成功后自动查询发布状态，最多查询 8 次。仍在处理时，可在当前窗口或「推送到公众号」中刷新发布状态。刷新页面或重新打开写作窗口不会启动或恢复全自动任务。

## 备份与隐私

草稿自动保存在当前浏览器的 IndexedDB 中。按 `Ctrl/⌘ + S` 立即保存。「历史版本」最多保留 30 份本地快照，连续编辑时约每 30 秒记录一次，也可手动保存版本。还原前会保留当前修改。多个标签页的修改发生冲突时，应用会另存恢复副本。误删的文章可从回收站恢复。

| 操作 | 保存的内容 |
| --- | --- |
| 导出 .md | 标题和 Markdown 源文，图片文件需另行保存 |
| 下载文章文件 | 单篇 `.inkflow.json`，含正文、作者、摘要、排版、文件夹、标签、封面和引用的本地图片 |
| 草稿库 → 备份 → 备份全部草稿 | 全部未删除文章，导入时创建新副本 |

备份不含密钥、检测报告、历史版本、推送记录或已删除文章。网络图片保留原链接。**更换浏览器、域名或端口，以及清除网站数据前，请先下载备份。** 当前版本不提供云同步或定时发布。

「保存设置」使用 Web Crypto 加密密钥，解密所需的密钥也由同一浏览器保管。同一浏览器配置的使用者和同源脚本仍能使用这些凭据。仅在可信站点填写密钥。「清除设置」会保留文章。

内置写作和图片服务、朱雀和微信请求经过应用服务器，每次携带对应服务的凭据。自定义写作和图片接口由浏览器直连。预览远程图片时，浏览器会访问图片所在网站。模型刷新也会使用相应凭据，写作和检测可能产生费用。

## 部署与开发

在 [Vercel](https://vercel.com/new) 导入仓库，选择含 `package.json` 的根目录、Next.js 预设和 Node.js 24，保留默认构建设置。需要运行 Next.js 路由处理程序。每位访客在网页中配置自己的服务，无需在 Vercel 填写共享密钥。

如果微信要求 IP 白名单，请加入服务器的出口 IP。部署前确认托管环境是否提供[固定出口 IP](https://vercel.com/docs/networking/static-ips)。无法配置时可使用复制排版流程。公开部署时请限制请求频率，并避免记录授权头、密钥和请求正文。

| 命令 | 用途 |
| --- | --- |
| `npm run typecheck` | 检查 TypeScript 类型 |
| `npm test` | 运行单元和接口测试 |
| `npm run test:browser` | 启动开发服务器后，在另一个终端运行 Chrome 浏览器测试 |
| `npm run build`、`npm start` | 构建并运行生产版本 |

浏览器测试模拟外部服务，默认连接 `http://127.0.0.1:3000`，可通过 `STUDIO_URL` 和 `CHROME_PATH` 指定测试地址与浏览器路径。测试不会发布真实文章。

界面和 API 路由位于 [app](app)，排版、存储和服务调用位于 [lib](lib)，回归测试位于 [tests](tests)。示例插画的生成说明见[湖上的清晨](docs/sample-art.md)。

## 许可证

Inkflow 采用 [MIT 许可证](LICENSE)。Copyright © 2027 GalokPeng.

## 鸣谢

感谢以下项目的作者和贡献者。Inkflow 在设计公众号编辑体验时参考了这些项目。

| 项目 | 参考内容 |
| --- | --- |
| [WeMD](https://github.com/tenngoxars/WeMD) | 可视化主题设计和排版参数调整 |
| [Doocs 微信 Markdown 编辑器](https://github.com/doocs/md) | Markdown 编辑、实时预览和公众号复制流程 |
| [Markdown Nice](https://github.com/mdnice/markdown-nice) | 主题展示、图片描述与图注排版 |
| [Tinywan 公众号排版编辑器](https://github.com/Tinywan/tinywan-wechat-format) | 图片自动编号和图注布局 |

同时感谢 [Next.js](https://nextjs.org/)、[CodeMirror](https://codemirror.net/) 和 [markdown-it](https://github.com/markdown-it/markdown-it) 为应用框架、文本编辑和 Markdown 渲染提供支持。
