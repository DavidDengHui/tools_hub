# 阿灰de小黑屋

一个轻量、持续生长的独立小工具下载站。这里收录网络设备、系统调试和日常效率类工具，桌面与手机均可直接浏览和下载。

- 在线站点：https://thub-sajbma2ryjz.qoder.zone
- Gitee：https://gitee.com/DavidDengHui/tools_hub
- GitHub：https://github.com/DavidDengHui

## 功能

- 首页直接展示全部工具，每页最多 6 个，超出自动分页。
- 工具列表由网站根目录的 `dist/tools.json` 控制。
- 支持浅色、深色、跟随系统三种主题，并在浏览器本地保存选择。
- 响应式布局，适配电脑、平板和手机。
- 工具详情页统一展示介绍、功能、使用步骤、运行要求和下载链接。
- 大文件由 Qoder Sites Storage 与 Function 提供下载，网站静态资源保持轻量。

## 目录结构

```text
ddhs-site/
├── dist/                      # Qoder Sites 静态发布目录
│   ├── index.html              # 首页
│   ├── software.html           # 通用工具详情页
│   ├── tools.json              # 工具列表数据源
│   └── assets/
│       ├── app.js              # 列表、分页、详情、主题切换
│       ├── styles.css          # 响应式与主题样式
│       └── favicon.svg
├── functions/
│   └── index.ts                # 下载接口，读取平台 Storage
├── scripts/
│   └── sync_tools_from_gitee.py # 从 TOOLS_LIST Issue 评论同步 JSON
├── README.md
└── .gitignore
```

## 本地预览

需要 Python 3：

```bash
cd ddhs-site
python3 -m http.server 4173 --directory dist
```

打开 `http://127.0.0.1:4173/`。

本地静态服务器不会执行 `functions/index.ts`，所以下载按钮在本地可能返回 404；线上部署后下载功能正常。

## 新增或更新工具

### 1. 通过 Gitee Issue 评论提交

以后工具箱页面内容统一从本仓库名为 **TOOLS_LIST** 的 Issue 评论区获取。

每条评论需要提供一个**完整的工具数组**，建议放在 `json` 代码块中。最新一条通过校验的评论会作为正式 `tools.json`。

单条工具 JSON 格式：

```json
[
  {
    "id": "tool-id",
    "name": "工具名称",
    "shortName": "Tool Name",
    "category": "工具分类",
    "tagline": "一句话介绍",
    "description": "完整介绍",
    "version": "1.0.0",
    "updated": "2026-11-27",
    "platforms": ["Windows", "macOS", "Linux"],
    "accent": "#2563eb",
    "featured": true,
    "page": "software.html?id=tool-id",
    "downloads": [
      {
        "label": "Windows 版",
        "detail": "双击运行",
        "file": "/functions/v1/app/download?file=tool-id",
        "size": "10 MB"
      }
    ],
    "features": [
      { "title": "功能名称", "text": "功能说明" }
    ],
    "steps": [
      "使用步骤一",
      "使用步骤二"
    ],
    "requirements": [
      "运行环境或设备要求"
    ],
    "changelog": [
      { "version": "1.0.0", "date": "2026-11-27", "text": "首次发布" }
    ]
  }
]
```

说明：

- `id` 必须唯一。
- `name`、`tagline`、`description`、`downloads` 为必填内容。
- `page` 可省略，默认使用 `software.html?id=<id>`。
- 如果工具有独立介绍页，可在 `page` 中填写相对路径，例如 `tools/my-tool.html`。
- 下载地址可使用站内 Function，也可使用合法的 HTTPS 地址。
- 评论必须包含完整数组，不要只提交新增的一项；同步脚本会用最新完整数组覆盖旧列表。

### 2. 同步到本地

创建 Gitee 个人访问令牌后，设置环境变量：

```bash
export GITEE_ACCESS_TOKEN=你的令牌
export GITEE_TOOLS_LIST_ISSUE=Issue编号
python3 scripts/sync_tools_from_gitee.py
```

也可以显式指定：

```bash
python3 scripts/sync_tools_from_gitee.py --issue-number 1 --write
```

仅检查、不写入：

```bash
python3 scripts/sync_tools_from_gitee.py --issue-number 1 --check
```

公开仓库的公开 Issue 通常无需令牌；私有仓库或遇到 API 限流时使用 `GITEE_ACCESS_TOKEN`。

### 3. 发布

同步生成新的 `dist/tools.json` 后，提交并推送仓库，再通过 Qoder Sites 重新发布静态目录。

## 部署

- 平台：Qoder Sites
- 静态目录：`dist`
- Function 目录：`functions`
- Storage：每个站点一个私有桶，下载接口只允许访问固定对象路径。
- 当前公开地址：https://thub-sajbma2ryjz.qoder.zone

## 使用须知

- 工具箱仅用于你拥有或明确获授权的设备。
- 不要在 Issue、README 或仓库中提交路由器密码、私钥、访问令牌等敏感信息。
- Gitee 访问令牌只应通过环境变量或本地安全配置提供。

## 作者

- Gitee：DavidDengHui
- GitHub：DavidDengHui
- Email：david.no.1@msn.cn
