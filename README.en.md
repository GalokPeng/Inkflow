<h1 align="center">
  <a href="docs/inkflow.png"><img src="app/icon.svg" width="96" height="96" alt="Inkflow logo"></a><br>
  Inkflow
</h1>

<p align="center"><strong>Markdown editor for WeChat Official Accounts</strong></p>
<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong>
  &nbsp; | &nbsp; 2.0&nbsp;dev&nbsp;preview · <a href="LICENSE">MIT</a>
</p>
<p align="center">
  Preview your article as you write and copy the formatted text into WeChat.<br>
  Connect your writing model, Tencent Zhuque and your Official Account to draft, revise, check and publish in one place.
</p>

![Inkflow with local drafts on the left, Markdown in the center and a live WeChat preview on the right](docs/editor-en-US.png)

**No signup or `.env` file required.** Drafts and settings live in your browser. You review each step by default. Public publishing and full automation both start disabled.

[Quick start](#quick-start) · [Editing and formatting](#editing-and-formatting) · [AI Assistant](#ai-assistant) · [Detection and publishing](#detection-and-publishing) · [Backups and privacy](#backups-and-privacy) · [Deployment and development](#deployment-and-development) · [Acknowledgements](#acknowledgements)

## Quick start

Use Node.js 24 and npm. The minimum supported Node.js version is 22.14.0.

~~~sh
git clone https://github.com/GalokPeng/Inkflow.git
cd Inkflow
npm ci
npm run dev
~~~

Open the [local editor](http://localhost:3000). On first launch, follow the highlighted controls in a practice draft. Try a title, polish and revert a sentence, switch themes and add a caption. The guide uses a local example and makes no service requests. Replay it from **Getting started** in the footer.

The interface follows the browser language by default, with Simplified Chinese for Chinese locales and English otherwise. Use the language menu at the top right to switch languages. Your article stays in its original language.

| Goal | Where to start | What you need |
| --- | --- | --- |
| Write or import Markdown | My drafts → New draft / Import | No credentials |
| Paste a formatted article into WeChat | WeChat Preview → Copy | Clipboard access on HTTPS or localhost |
| Generate an article, suggest titles or polish a selection | Settings → Text to Text API | A writing API key or a compatible private endpoint |
| Illustrate a selection, paragraphs or an article opening | Settings → Text to Image API | An image provider key or a compatible private endpoint |
| Highlight passages flagged by Zhuque | Settings → Zhuque | A Zhuque detection key |
| Send drafts or publish | Settings → WeChat Official API | The account’s AppID, AppSecret and API permissions |

## Editing and formatting

1. **Organize drafts.** Search the sidebar by title, author, Markdown text, folder or tag. Open **Library** to organize folders, navigate an outline or reuse images. When importing UTF-8 Markdown, a leading H1 becomes the article title.
2. **Choose a style.** Click the theme name above the preview to browse 12 themes. Under **Format → Typography**, adjust the accent color, fonts, spacing and indentation. Save the design under **Themes → Custom themes**. Switching built-in themes resets the accent color and retains other manual settings. **Set as default** applies the design to new drafts and Markdown imports. Dark mode in the footer keeps the article preview white.
3. **Add images.** Paste or insert a JPEG or PNG. The first image becomes the default cover. Click a standalone, single-line image in the preview to edit that occurrence’s caption. **Format → Images** offers centered captions, automatic numbering, side notes, right-aligned credits and hidden captions.
4. **Review the result.** Try the phone preview. **External links as references** turns external URLs into numbered endnotes and keeps WeChat article links clickable. Choose **Copy**, paste into the [WeChat dashboard](https://mp.weixin.qq.com/) and fill in the title, author and cover separately. Preview again in WeChat, which may filter some styles.

~~~md
![Boats at dawn](lake.jpg "Photo by Chen")
~~~

This example uses “Boats at dawn” as the image description and displays “Photo by Chen” underneath. Remove the quoted title to display the description instead. **Use alt text when caption is empty** is on by default under **Format → Images**.

## AI Assistant

Click **AI Assistant** to open the right sidebar. Keep editing while you chat, choose a headline or plan illustrations. On desktop the sidebar stays open after you insert a reply or an image. Click **AI Assistant** again or press `Esc` to close it. Narrow desktops let you switch between Markdown and Preview. On phones the assistant slides in from the right.

In **Settings → Text to Text API**, choose a provider, enter its connection details and wait for the model list to load. Save your settings. Each provider remembers its key and model. Changing an endpoint clears its key and model selection.

| Provider | Model discovery and writing |
| --- | --- |
| ByteDance · Doubao | Use a Beijing [Volcengine Ark](https://docs.volcengine.com/docs/ark/models-api?lang=zh) key. The studio filters out image, video and embedding models for writing. |
| Z.AI · GLM | Choose [Zhipu in mainland China](https://docs.bigmodel.cn/cn/guide/start/introduction) or [Z.AI International](https://docs.z.ai/guides/overview/quick-start) to match your key. |
| OpenAI | [Models](https://developers.openai.com/api/reference/resources/models/methods/list) and [Responses](https://developers.openai.com/api/docs/quickstart) with storage disabled for generation. |
| Claude | Anthropic [Models](https://platform.claude.com/docs/en/api/models/list) and [Messages](https://platform.claude.com/docs/en/api/messages/create). |
| Alibaba · Qwen | Use your regional [Model Studio workspace URL](https://help.aliyun.com/zh/model-studio/compatibility-of-openai-with-dashscope), such as `https://YOUR-WORKSPACE.cn-beijing.maas.aliyuncs.com/compatible-mode/v1`. The app queries the [DashScope catalog](https://help.aliyun.com/zh/model-studio/list-models) and uses Chat Completions. |
| Tencent | [TokenHub](https://cloud.tencent.com/document/product/1823/130078) in Guangzhou or Singapore. Use an endpoint that returns a model list. The writing key is separate from your Zhuque key. |
| Custom / private | Enter an OpenAI-compatible base such as `https://ai.example.org/v1` or `http://localhost:11434/v1`. The browser calls `GET /models` and non-streaming `POST /chat/completions` directly. A key is optional. Allow the exact studio origin, methods and Authorization and Content-Type headers in CORS. Local network permissions may also apply. |

**Models refresh automatically** when you switch providers, edit credentials, return to the tab or reconnect. The visible, idle picker refreshes every minute. Use **Refresh models** to retry immediately. **Automatic** follows the first compatible model in the list. If a pinned model disappears, select a replacement. For an empty list, check the endpoint, credentials, region, permissions and model discovery support.

For Z.AI text and images and for Tencent images, an unavailable catalog or an empty filtered list can trigger **Suggested models**. These presets are labeled and may require additional account permissions. Automatic refresh keeps checking the provider. Authentication and rate-limit errors are shown directly.

- **Draft an article.** Open **AI Assistant → Article**. With a title already in the editor, click **Generate article** to use it as the topic. Otherwise, enter a brief with the audience, tone, length and source material. Fully automated runs always require a brief. You can choose an article language independently of the interface. Generation creates a new local draft in the current style with an editable AI disclosure.
- **Polish a passage.** Select text, then click **AI polish** or press `Ctrl/⌘ + Alt + P`. The model receives the selection (up to 12,000 characters) and your editing instructions. Selection alone sends nothing. The result replaces the passage directly. Use **Revert** or `Ctrl/⌘ + Z` to undo. Without a configured API, a brief hint fades away and leaves the text intact.
- **Ask questions or suggest titles.** Use **AI Assistant → Chat** or **Titles** to discuss the draft or request five headlines. Click a title to apply it, or choose **Insert at cursor** for a chat reply. Requests include the title and up to 16,000 characters of article text. Chat also sends the question and excerpts from the last three exchanges. Closing the panel clears the conversation.

### Illustrate your article

In **Settings → Text to Image API**, choose a provider, enter the key and select a model. Text and image settings are independent. To reuse a key, enter it in each tab.

| Provider | Illustration method |
| --- | --- |
| ByteDance · Doubao | [Seedream](https://docs.volcengine.com/docs/ark/image-generation-tutorial?lang=zh) via Volcengine Ark |
| Tencent | [Hunyuan Image 3.5](https://cloud.tencent.com/document/product/1823/135745) or 3.5 Preview via TokenHub |
| OpenAI | [GPT Image](https://developers.openai.com/api/reference/resources/images/methods/generate) |
| Anthropic · Claude | [Vector illustrations](https://support.claude.com/en/articles/9002504-can-claude-produce-images). Claude produces drawing instructions through Messages. The browser paints the validated paths and colors locally. Text token charges apply. |
| Alibaba · Qwen | [Qwen Image](https://help.aliyun.com/zh/model-studio/qwen-image-generation-and-editing-api-reference) via Model Studio |
| Z.AI · GLM | [GLM-Image](https://docs.z.ai/api-reference/image/generate-image) |
| Custom / private | OpenAI-compatible Images API |

Only models compatible with the supported protocols appear for built-in providers. Model access depends on your region and account. If the provider returns a temporary URL, the browser needs permission to read it over HTTPS. For Tencent’s Guangzhou image bucket and known Alibaba result buckets, the server streams the file over HTTPS without forwarding your API key.

For a private endpoint, enter the base URL, such as `https://ai.example.org/v1`. The browser calls `GET /models` and `POST /images/generations` directly. Enable CORS, use HTTPS or HTTP on localhost, and select an image model if the service also lists text models. The key is optional for keyless local services. The response must include `data[0].b64_json` or a CORS-readable HTTPS image URL in `data[0].url`.

- **While writing** — Select **Illustrate the first paragraph** before generation. The text is saved first. An image error stops the workflow before detection or publishing.
- **From a selection** — Highlight a passage, click **Illustrate selection**, adjust the description and choose **Generate and insert**. The image goes below the containing block, preserving the original text.
- **By paragraph** — In **AI Assistant → Images**, choose one or more paragraphs and an optional style, or select **Custom prompt**. Each checked paragraph makes one image request, in order.

Image generation is opt-in and may incur charges. Each request sends the chosen text (up to 4,000 characters) and style instructions. Images are stored as local JPEGs up to 1 MB. **Undo** removes a manually inserted batch. The image library keeps the files for reuse. Referenced images are included in article backups.

## Detection and publishing

### Zhuque AI Check

Enter your [Tencent EdgeOne Makers key](https://edgeone.ai/document/220768452149075968) under **Settings → Zhuque**. The default gateway is `ai-gateway.edgeone.link`. Choose **Zhuque AI Check → Run Zhuque check**. The app server extracts plain text from Markdown and removes formatting and images before sending it to Zhuque. Tencent writing and Zhuque detection use separate keys.

The report shows estimated proportions for human, AI and suspected AI text. The editor highlights matched paragraphs in red for AI and amber for suspected AI. Unmatched segments remain in the report. Toggle highlighting in the footer. Editing the body clears the previous report. Without an API key, copy plain text to [Zhuque’s web checker](https://matrix.tencent.com/ai-detect/ai_gen_txt).

### WeChat Official Accounts

1. Add accounts under **Settings → WeChat Official API**, choose **Active account** and save. Each account has its own AppID, AppSecret, default cover media ID and publishing permission. Check the account’s [draft](https://developers.weixin.qq.com/doc/service/api/draftbox/draftmanage/api_draft_add) and [publishing](https://developers.weixin.qq.com/doc/subscription/guide/product/publish.html) API permissions.
2. Confirm the AppID and cover, then choose **Push to WeChat → Send to WeChat drafts**. Each send creates a new draft. Manual delivery can skip detection. The editor checks images and estimates HTML size before upload, then checks again with hosted image URLs. Inline images can be up to 1 MB and a separate cover up to 2 MB. Remote images must allow cross-origin reads. Cover uploads become permanent WeChat materials.
3. Review the article in the WeChat dashboard. If **Allow publishing after confirmation** is enabled, choose **Publish article → Confirm public release**, then **Refresh publish status**. Submission can precede approval. Check WeChat before retrying a timed-out request. After editing a sent article, find its earlier submission under **Versions → WeChat history**.

### Fully automated mode

Configure Zhuque, a WeChat account with publishing enabled and a cover image or permanent cover ID. Enable **Fully automated** for this article, check the displayed AppID and click **Run & publish**. This authorizes public submission without another confirmation. Generation and detection may cost money. Keep the tab open. Each new run defaults to manual review.

- A valid report is required. You can set a maximum percentage for Zhuque's AI category. Suspected AI is separate. At the default 100%, any valid report passes. A higher score than your chosen limit pauses the run before uploading to WeChat. The score cannot establish authorship or verify facts.
- The browser saves each completed step. A service or storage error stops the run. **Stop** prevents subsequent steps. Requests already sent can still complete. Check WeChat before retrying an uncertain upload or submission. There are no automatic retries of writes.
- After submission the app checks publication status up to eight times. If still pending, select **Refresh publish status** here or in **Push to WeChat**. Closing or reloading never launches or resumes automation.

## Backups and privacy

Drafts autosave in IndexedDB. Press `Ctrl/⌘ + S` to save immediately. **Versions** holds up to 30 local snapshots, taken roughly every 30 seconds during continuous editing or on demand. Restoring a version preserves your current work. Conflicting edits in another tab become a separate recovered copy. Recover deleted drafts from the recycle bin.

| Action | Contents |
| --- | --- |
| Export .md | Title and Markdown source. Keep the image files separately. |
| Save article file | One `.inkflow.json` with the article, author, summary, formatting, folder, tags, cover and referenced local images |
| Library → Backups → Back up all drafts | All active articles. Importing creates new copies. |

Backups exclude credentials, reports, version history, delivery records and deleted drafts. Remote images remain links. **Download a backup before switching browser profiles, domains or ports, or clearing site data.** This version has no cloud sync or scheduled publishing.

**Save settings** encrypts credentials locally with Web Crypto. The browser also holds the decryption key. Anyone using that browser profile and scripts on the same origin can still use these credentials. Enter keys only on a site you trust. **Clear settings** retains your articles.

Requests to built-in writing and image providers, Zhuque and WeChat pass through the app server with the credential for that service. The browser connects to custom endpoints directly. Previewing remote images can contact the image host. Model refreshes also use credentials. Writing and detection may incur charges.

## Deployment and development

Import the repository into [Vercel](https://vercel.com/new). Select the root containing `package.json`, the Next.js preset and Node.js 24. Keep the default build settings. The app needs Next.js route handlers. Each visitor configures integrations in the browser, so no shared provider keys are required on Vercel.

If WeChat requires an IP allowlist, add the server’s outbound IP. Check whether your host supports [static outbound IPs](https://vercel.com/docs/networking/static-ips). Use the manual copy workflow if you cannot configure the allowlist. For public deployments, limit request rates and keep authorization headers, credentials and request bodies out of logs.

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Check TypeScript types |
| `npm test` | Run unit and integration tests |
| `npm run test:browser` | With the dev server running, run the Chrome suites in another terminal |
| `npm run build`, then `npm start` | Build and run a production server |

Browser tests simulate the external services and default to `http://127.0.0.1:3000`. Override the test URL and browser path with `STUDIO_URL` and `CHROME_PATH`. The tests never publish a real article.

Explore [app](app) for the interface and API routes, [lib](lib) for formatting, storage and service integrations, and [tests](tests) for regression coverage. See [Morning on the lake](docs/sample-art.md) for the sample illustration and prompt.

## License

Inkflow is licensed under the [MIT License](LICENSE). Copyright © 2027 GalokPeng.

## Acknowledgements

Thanks to the authors and contributors of the projects that informed Inkflow’s WeChat editing experience.

| Project | Design reference |
| --- | --- |
| [WeMD](https://github.com/tenngoxars/WeMD) | Visual theme design and typography controls |
| [Doocs WeChat Markdown Editor](https://github.com/doocs/md) | Markdown editing, live preview and copying formatted articles to WeChat |
| [Markdown Nice](https://github.com/mdnice/markdown-nice) | Theme presentation, image descriptions and captions |
| [Tinywan WeChat Format](https://github.com/Tinywan/tinywan-wechat-format) | Automatic figure numbering and caption layouts |

Thanks also to [Next.js](https://nextjs.org/), [CodeMirror](https://codemirror.net/) and [markdown-it](https://github.com/markdown-it/markdown-it) for the application framework, text editor and Markdown renderer.
