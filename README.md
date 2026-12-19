# 阿灰de小黑屋

一个轻量、持续生长的独立小工具下载站。这里收录网络设备、系统调试和日常效率类工具，桌面与手机均可直接浏览和下载。

- 在线站点：https://thub-sajbma2ryjz.qoder.zone
- GitHub：https://cdn.gh-proxy.org/https://github.com/DavidDengHui/tools_hub
- 标语：小工具，大妙用！

## 功能

- 首页直接展示全部工具，每页最多 6 个，超出自动分页。
- **运行时直接读取 GitHub `TOOLS_LIST` Issue 评论区**，不需要本地修改或重新编译页面。
- 同时识别两种评论格式：
  1. 本站工具数组 JSON；
  2. 完整 AltStore 软件源 JSON，自动展示其中每个 App、图标、开发者、权限、版本和下载。
- 支持浅色、深色、跟随系统三种主题，并在浏览器本地保存选择。
- 响应式布局，适配电脑、平板和手机。
- 工具详情页统一展示介绍、功能、使用步骤、运行要求和下载链接。
- AltStore 详情页将正式版与测试版分开展示：各自提供最新版下载按钮、历史版本下载列表，并在更新日志中标注版本阶段。
- 提供 `/functions/v1/app/altstore.json` 与 `/functions/v1/app/altstore/<id>.json` 运行时 AltStore 软件源导出。
- 大文件由 Qoder Sites Storage 与 Function 提供下载，网站静态资源保持轻量。

## 目录结构

```text
ddhs-site/
├── dist/                      # Qoder Sites 静态发布目录
│   ├── index.html              # 首页
│   ├── software.html           # 通用工具详情页
│   ├── tools.json              # 仅作为离线回退种子，日常无需修改
│   └── assets/
│       ├── app.js              # GitHub Issue 评论读取、AltStore 识别、分页、主题
│       ├── styles.css          # 响应式与主题样式
│       └── favicon.svg
├── functions/
│   └── index.ts                # GitHub Issue API 代理、AltStore 导出、下载接口
├── scripts/
│   └── sync_tools_from_github.py # 可选：把评论同步成本地回退 JSON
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

本地静态服务器不会执行 `functions/index.ts`。如果浏览器直连 GitHub Issue API 受 CORS 或网络限制，本地预览会显示代理不可用；线上部署后自动使用同源 Function 代理。

## 评论更新规则

以后工具箱页面内容统一从本仓库名为 **TOOLS_LIST** 的 Issue 评论区获取。

- 每条评论必须是**完整 JSON**，建议放在 `json` 代码块中。
- 也可以直接粘贴一个 **HTTPS AltStore 软件源或工具 JSON 地址**，网站会自动拉取并解析其中的 `apps`、`versions` 或工具数组。
- 多条有效评论会合并；同一个 `id` 支持后续评论**增量更新**，无需重复提交完整工具资料。
- 增量评论可只写 `id` 和需要变化的字段，支持单个对象或工具数组；`changelog`、`downloadVersions` 按 `version` 合并，`downloads` 按 `label` 或 `file` 合并，其余字段由较新评论覆盖。
- AltStore 的 `news` 采用最近一条包含非空 `news` 内容的评论；后续评论未填写 news 时不会清空旧 news。
- 普通工具数组合并进入工具列表，不会删除其他评论里的工具。
- AltStore 软件源会展开成多个 App，并合并进同一工具库。
- 无效 JSON 会被忽略，不会破坏线上页面。

### 格式一：普通工具数组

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
    "iconURL": "https://example.com/icon.png",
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
    "steps": ["步骤一", "步骤二"],
    "requirements": ["运行环境或设备要求"],
    "changelog": [
      { "version": "1.0.0", "date": "2026-11-27", "text": "首次发布" }
    ]
  }
]
```

### 格式二：直接粘贴 AltStore 软件源

可以直接粘贴完整 AltStore 源，页面会自动识别 `apps` 与 `versions`：

```json
{
  "name": "我的 AltStore 源",
  "identifier": "com.example.altstore",
  "subtitle": "我的软件集合",
  "iconURL": "https://example.com/source-icon.png",
  "website": "https://example.com",
  "tintColor": "#2563eb",
  "apps": [
    {
      "name": "示例 App",
      "identifier": "com.example.app",
      "subtitle": "示例应用",
      "developerName": "DavidDengHui",
      "iconURL": "https://example.com/app-icon.png",
      "minOSVersion": "13.0",
      "permissions": [
        { "name": "camera", "usageDescription": "用于扫描设备" }
      ],
      "versions": [
        {
          "version": "1.0.0",
          "date": "2026-11-27",
          "description": "首个版本",
          "minOSVersion": "13.0",
          "downloadURL": "https://example.com/app.ipa",
          "size": 10485760,
          "sha256": "替换为真实 SHA256"
        }
      ]
    }
  ]
}
```

页面会展示：

- App 图标、名称、副标题、开发者；
- 最低系统版本与权限说明；
- 最新版本与下载按钮；
- 全部版本更新时间与更新记录；
- 软件源名称与网站链接。

### 可选：同步成本地回退文件

```bash
export GITHUB_TOKEN=你的令牌
export GITHUB_TOOLS_LIST_ISSUE=1
python3 scripts/sync_tools_from_github.py --write
```

公开仓库通常无需令牌。此步骤只用于生成本地 `dist/tools.json` 回退种子，**不是线上更新流程的必要步骤**。

## 部署

- 平台：Qoder Sites
- 静态目录：`dist`
- Function 目录：`functions`
- Storage：每个站点一个私有桶，下载接口只允许访问固定对象路径。
- 当前公开地址：https://thub-sajbma2ryjz.qoder.zone

## 使用须知

- 工具箱仅用于你拥有或明确获授权的设备。
- 不要在 Issue、README 或仓库中提交路由器密码、私钥、访问令牌等敏感信息。
- GitHub 访问令牌只应通过环境变量或本地安全配置提供。

## 作者

- GitHub：DavidDengHui
- Email：david.no.1@msn.cn
