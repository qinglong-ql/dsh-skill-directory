# 技能目录 · DSH 技能分类加载插件

给 DeepSeek Harness（DSH）的技能系统加一层「目录」：

- 模型先读一份**英文短目录**：9 个分类、每个技能一行「名称 — 说明」。
- 模型按任务内容**动态选择一个或多个分类**：设计任务选 Design & Visual，金融任务选 Trading & Finance，开发任务选 Engineering，设计+开发可同时加载两类。
- 选中分类后，`skill_load_category({ categories: [...] })` 一次返回这些分类下**全部技能**的完整 `SKILL.md`。
- DSH 自带的全量技能目录不会进入会话；其他分类不会被上传。
- 设置页可以开关分类、查看技能数与目录 token 估算；说明按面板语言显示中文。
- 新技能放进 `~/.dsh/skills` 或由插件注册后，约 5 秒内自动进入目录，无需手动刷新。
- 设置页左侧是黑白线条书本图标，跟随主题明暗。

## 分类不是写死的

分类定义在 `categories.json`，不在代码里。每个分类可以配置：

- `name`：目录里给模型看的英文名
- `label`：设置页显示的中文名
- `order`：排序
- `hint`：该分类的用途说明
- `special`：是否显示「特殊」标记
- `match.prefixes` / `match.names` / `match.patterns`：按技能名前缀、精确名或正则归入该类

要加第 10 个、第 20 个分类，只需新增一条配置，不用改代码。用户自己的分类写进 `~/.dsh/skill-directory-categories.json`（同结构，存在时覆盖内置配置）；插件每 5 秒刷新时会重新读取。没有匹配到任何规则的技能进入 `fallback` 分类。

## 当前规模

本机示例：**218 个技能 / 9 类**（设计 46、交易 74、游戏 11、桌面宠物 1、内容 18、记忆 4、开发 31、办公 27、其他 6）。技能数随安装变化。

## 解决什么问题

DSH 默认会在每次模型请求前注入全部技能的目录。技能装得越多，目录越大；即使这次只用设计类技能，金融、游戏、写作类也照样占上下文。

本插件把「全量目录」换成「分类短目录」，并把技能全文的加载改成「按类整包加载」：

```
用户消息
  → system prompt 里的分类目录（名称 + 一句英文说明）
  → 模型判断任务类型，选一个或多个分类
  → skill_load_category({ categories: [...] })
  → 该分类全部技能全文
  → 执行
```

## 安装

要求：DSH `0.2.2-rc.5` 或兼容版本，已安装 `@deepseek-ai/dsh-skill` 与 `@deepseek-ai/dsh-tool-skill`。

1. 克隆本仓库到本地：

   ```bash
   git clone https://github.com/qinglong-ql/dsh-skill-directory.git
   ```

2. 在 DSH 里安装这个目录（二选一）：

   - 让 Agent 调 `plugin_manager`：`action: install_bundle`，`target` 填仓库的绝对路径；
   - 或打开 DSH 设置 → 插件 → 从本地目录安装，选择仓库目录。

3. 重启 DSH（或新开一个会话）。首次加载后，系统提示里的技能目录会变成分类短目录。

## 使用

正常发消息即可。模型会自己判断分类；你不需要手动指定。

也可以在设置页 **设置 → 技能目录**：

- 查看启用分类、技能总数、目录约多少 tokens；\n- 点击分类名展开该分类下的技能清单（分类与说明用中文展示，给模型看的目录仍是英文）；
- 关闭不需要的分类（例如不用的 Trading & Finance）；
- 保存后下一次模型请求生效。

设置保存在 `~/.dsh/skill-directory.json`（Windows：`C:\Users\<你>\.dsh\skill-directory.json`）。

## 工具

| 工具 | 作用 |
|---|---|
| `skill_catalog` | 列出分类与数量，刷新目录 |
| `skill_load_category` | 加载一个或多个分类下全部技能的完整说明 |

内置的 `skill` 工具会被禁用：模型如果尝试逐个加载，会得到提示改用 `skill_load_category`。DSH 注入的 `<available_skills>` 全量目录消息会在 `agent/pre-step` 被过滤掉。

## 目录格式

```markdown
### Design & Visual (35)
- `animate` — Design and implement web animations
- `doubao-ui-design` — UI design and clickable prototypes
```

短说明来自 `short.json`（人工整理）+ 技能自身 `description` 截断兜底；新增技能会自动进入目录。

## 已知限制

- 分类按技能名前缀与内置映射规则划分；特殊技能可在 `index.js` 的 `categoryOf` 中调整。
- 目录在 agent 创建时构建；技能增删后，新会话或调用 `skill_catalog` 刷新。
- 「整类加载」意味着分类越大，加载的全文越多；这是本插件按需求做出的取舍。
- 插件依赖 DSH 的 `agent/pre-step` 消息结构；升级 DSH 后建议先用新会话验证一次。

## 开发

- `index.js`：Host 端（目录、工具、门禁、设置接口）
- `client.js`：设置页（`settings.section` 插槽）
- `short.json`：英文短说明
- `cordis.patch.yml`：bundle 安装声明

## License

MIT
