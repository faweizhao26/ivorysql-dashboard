# IvorySQL 社区运营看板

[打开看板](https://ivorysql-dashboard.vercel.app/) · [功能导航](#功能导航) · [统计口径](#统计口径) · [数据更新](#数据更新) · [Fork 指南](#fork-指南) · [本地运行](#本地运行) · [部署到-vercel](#部署到-vercel)

IvorySQL 社区团队用这套看板安排内容发布和活动，记录布道者贡献，跟踪 GitHub、社媒和下载数据，并生成月度、季度和年度运营报告。看板需要密码登录，支持浅色和深色主题。

![浅色首页：最近 30 天的核心指标、Stars 和新增贡献者趋势](docs/screenshots/overview.png)

> 本文截图来自本地构建，均使用示例数据，不代表社区实际运营情况。

## 功能导航

| 页面 | 可以查看或维护的内容 | 导出 |
| --- | --- | --- |
| [首页](https://ivorysql-dashboard.vercel.app/) | 核心指标、趋势、社媒、各渠道文章与阅读量、最新动态；可对比上期或去年同期 | CSV |
| [GitHub](https://ivorysql-dashboard.vercel.app/github) | 仓库指标、主分支代码贡献者、Issue / PR 参与者、Top 10、年度和月度贡献明细 | Excel |
| [社媒](https://ivorysql-dashboard.vercel.app/social) | 公众号、视频号、Twitter、B 站、YouTube 的粉丝快照与区间净增 | CSV |
| [内容](https://ivorysql-dashboard.vercel.app/content) | 按渠道、发布日期、标题和分类查文章；支持查看某天、跳页。管理员还可排期和登记发布 | 阅读量、排期、实际发布分别导出 CSV |
| [下载](https://ivorysql-dashboard.vercel.app/downloads) | GitHub Release 资源下载量、Docker Hub 镜像拉取量、近 365 天累计趋势 | — |
| [布道](https://ivorysql-dashboard.vercel.app/evangelist) | 按年度查看成员、积分、贡献记录、首次达标日期及各月新增人数 | CSV |
| [活动](https://ivorysql-dashboard.vercel.app/events) | 活动列表、日历和资料；管理员可维护计划、任务、宣传与成果 | 管理员导出 Excel |
| [运营报告](https://ivorysql-dashboard.vercel.app/reports) | 管理员预览、保存、重新生成和定稿月报、季报、年报 | Word |
| [后台](https://ivorysql-dashboard.vercel.app/admin) | 管理员维护业务数据、布道者计划、活动资料、更新提醒和同步记录 | — |

## 日常工作

### 从选题到阅读量

1. **排期。** 在「内容 → 发布日历」新增选题。日期可留空，未定日期的选题会出现在「待排期选题」中。渠道可逐个勾选，也可选「仅主渠道」（公众号、官网）、「全渠道」或「PG 日报」（公众号、CSDN、墨天轮、开源中国、思否、ITPUB）。
2. **登记。** 实际发布后，按渠道填写标题、发布日期和链接。可以关联原排期，也可以独立登记。实际发布的时间和渠道不必与计划一致，取消排期不会删除已发布记录。
3. **补录。** 登记后文章就会出现在阅读量列表，阅读量可以暂时留空。后续通过后台补录或由支持该渠道的采集任务更新。发布登记表可按月份和渠道核对实发记录。

![深色内容发布日历：每个选题显示计划日期和渠道，可切换到发布登记](docs/screenshots/publication-calendar.png)

### 从活动计划到资料归档

管理员可在「活动计划」中按全年或月份安排活动。日期未定时可以先填月份，月份也未定的活动放在未排期计划池。套用任务模板后，可分配负责人、设置截止日并跟踪完成进度。

活动结束后，补录实际参与、报名、线上观看、留资以及预告和总结文章。海报、现场照片、PPT 等文件保留在网盘，在活动中登记资料类型、标题、HTTPS 链接和提取码。没有公开链接时可填领取说明。读者从活动详情 `/events/[id]` 查看资料。

活动 Excel 可选当前筛选、全年或全部记录，分为「参与和组织」与「活动计划」两张表。

### 从运营数据到报告

在「运营报告」选择月、季或年。报告汇总文章及阅读表现、活动成果、布道行为、GitHub 贡献和其他运营指标，列出与上期的差异及改进建议。已结束的周期与上一完整周期比较；未结束的周期按双方可比天数比较。

内容产出按公众号实际发布篇数加上已确认的非公众号独立稿计算。未发公众号的文章可在「发布登记」勾选「未发公众号的独立稿」，历史文章也可单独编辑补标，同一篇只标一个渠道。全渠道分发按实际发布记录逐条计算，篇均阅读量为全渠道已知累计阅读量除以内容产出篇数。

| 报告状态 | 补录数据后如何更新 |
| --- | --- |
| 预览 | 未保存时，重新打开该周期会根据当前数据生成预览 |
| 草稿 | 已保存的版本不会随每次数据变动刷新。点击「重新生成草稿」纳入补录数据 |
| 已定稿 | 仅周期结束后可定稿。定稿保留当时的报告和数据，不再被重新生成或定时任务覆盖 |

## 统计口径

### 文章与社媒

- **阅读量按发布日期筛选。** 例如，公众号最近 7 天发了 5 篇文章，选择「最近 7 天」看到的是这 5 篇文章截至最近更新时的累计阅读量，不是所有文章在这 7 天内新增的阅读量。
- **不同渠道分别记录。** 同一篇文章在两个渠道发布，产生两条渠道记录。没有读数的文章仍计入发布数，不把未知阅读量当作实测的 0。
- **社媒粉丝数与净增分开看。** 粉丝数是快照值，净增按所选时段计算。公众号发文和阅读来自文章明细，不从粉丝快照推算。
- **统计日期与更新时间不同。** `data_date` 表示数据所属日期，`updated_at` 表示最近写入时间。看到「最新可用数据」时，以标注的实际日期为准。

### GitHub 贡献者

默认统计 [IvorySQL/IvorySQL](https://github.com/IvorySQL/IvorySQL) 主仓库。同步从仓库创建日期起读取 Issue 和 PR 历史，用于判断是否首次贡献；看板的月度贡献快照从 2026 年开始。

| 指标 | 计入规则 |
| --- | --- |
| 主分支代码贡献者 | 取自 GitHub 主仓库 Contributors 列表，与 Issue / PR 参与人数分开 |
| 社区 Issue / PR 参与者 | 创建 Issue 或提交 PR 即计入，按账号去重，PR 不要求合并 |
| 本月贡献者 | 当月创建 Issue 或当月有 PR 被合并的人，按账号去重。未合并 PR 保留在明细中，但单凭它不计入有效贡献 |
| 年内首次贡献者 | 往年已有有效贡献，本月是所选年份第一次有效贡献 |
| 历史首次贡献者 | 本月首次在仓库产生有效贡献，不再计入同月的「年内首次」 |

例如，某月 A、C 是历史新人，B 在往年贡献过、今年首次参与，D 今年早些时候已贡献过。四人本月均有有效贡献，则本月贡献者为 **4 人**，历史首次为 **2 人**，年内首次为 **1 人**。年度贡献人数按账号去重，不能把各月人数直接相加。

**导出与页面一致。** 顶部日期范围控制仓库趋势与 Issue / PR 动态，贡献明细使用独立的年份选择器。Excel 保留该年的月度汇总，只为已展开月份导出贡献者名单和具体贡献。动态与页面同样最多展示最近 50 条，点击标题可打开原始 Issue 或 PR。

### 布道者积分

按年度管理成员。从往年导入名单时，新年度积分从 0 开始。累计 **100 分**成为社区布道者，**300 分**成为高级布道者。按贡献发生日期计算首次达到 100 分的月份，每人每年度只计一次；无法确定日期的成员单列为「日期待确认」。

同一篇 IvorySQL 技术文章在官方与个人渠道发布，合计最高 45 分。宣传类年度总上限 60 分，单项另有限额。原创技术答疑属于内容创作，不占宣传额度。完整分值、认定条件和上限见[积分规则](src/lib/evangelist-rules.ts)。

## 数据更新

### 自动任务

下表按[部署配置](vercel.json)换算为北京时间（UTC+8），列出计划时间。实际执行结果以后台同步记录或 Vercel 日志为准。

| 北京时间 | 任务 | 更新范围 |
| --- | --- | --- |
| 每天 08:00 | GitHub | 仓库指标、贡献者和 Issue / PR 活动；同时尝试记录 GitHub 与 Docker Hub 下载快照 |
| 每周一 10:00 | ITPUB | 作者主页近期文章 |
| 每天 11:00 | CSDN | 作者主页近期文章 |
| 每天 11:00 | 运营报告 | 检查上月、上季度和上年度，补齐已结束周期的草稿；跳过已有的完整周期草稿和定稿 |
| 每天 12:00 | 博客园 | 作者主页近期文章 |
| 每天 14:00 | 墨天轮 | 用户页中的文章指标 |
| 每天 15:00 | 思否 | 刷新已有文章链接的指标，不负责发现新文章 |
| 每天 16:00 | 官网活动 | 同步[官网活动](https://ivorysql.org/zh/community/events)与公开资料，保留人工录入的参与数据和资料 |

### 手动维护与历史数据

- 公众号、官网文章、开源中国、51CTO、头条号和知乎由人工维护。原 ego-lite 定时采集已取消，仓库中保留的浏览器脚本不属于 Vercel 定时任务。
- 五个社媒渠道的粉丝快照由人工录入。掘金只保留历史文章，不再参与发布排期或定时更新。
- **「数据更新」与「自动采集」是两件事。** 手动补录能更新文章数据，但不会把一次失败的采集改成成功。排查时先看内容页的数据更新时间，再到「后台 → 同步状态」查看最近运行、读写数量和失败原因。
- 下载页独立展示 GitHub 和 Docker Hub 的来源状态。某一来源请求失败时，页面会标明是否使用了历史统计。

## Fork 指南

欢迎 [Fork 本仓库](https://github.com/faweizhao26/ivorysql-dashboard/fork)，改成自己社区的运营看板。下面是从 IvorySQL 切换到其他社区时需要调整的地方。

1. **独立部署。** 克隆自己的 Fork，按[本地运行](#本地运行)配置独立数据库、密码和令牌。Fork 不会复制线上数据库或 Vercel 环境变量。
2. **更换品牌。** 从[站点标题](src/app/layout.tsx)、[导航与标识](src/components/AppShell.tsx)和[首页](src/app/page.tsx)开始。搜索 `IvorySQL`，检查报告、导出文件名、积分规则和 README 中的站点链接。
3. **切换数据源。** `GITHUB_REPO` 只切换 GitHub 主仓库。部署前按下表检查其他来源，并从 [vercel.json](vercel.json) 移除不需要的定时任务。作者 ID 留空会使用原账号，不会关闭采集。
4. **核对统计规则。** 根据社区的运营起始年份和制度，调整[贡献者快照起始年份](src/lib/contributor-activity.ts)、[年度统计](src/lib/github-sync.ts)、[积分规则](src/lib/evangelist-rules.ts)和[排期渠道预设](src/components/PublicationCalendar.tsx)。

| 数据源 | 修改位置 |
| --- | --- |
| GitHub 仓库与 Release | 设置 `GITHUB_REPO=组织名/仓库名` 和自己的 `GITHUB_TOKEN` |
| Docker Hub | 修改[下载统计](src/lib/download-stats.ts)中的镜像命名空间 |
| ITPUB、墨天轮 | 设置 `ITPUB_USER_ID`、`MODB_USER_ID` |
| CSDN、博客园 | 修改 [CSDN](src/app/api/csdn/sync/route.ts) 和 [博客园](src/app/api/cnblogs/sync/route.ts) 的默认用户名 |
| 官网活动 | 在[活动同步模块](src/lib/ivorysql-events-sync.ts)中适配官网地址、域名校验、页面解析和历史链接匹配 |

如需手动使用[浏览器采集脚本](scripts/sync-ego-content.mjs)，先修改本机项目路径，并配置自己的 `EGO_DASHBOARD_BASE`、`EGO_TASK_SPACE_ID` 和 `EGO_TASK_SPACE_NAME`。脚本默认目标是 IvorySQL 正式站。

## 本地运行

推荐使用 Node.js 22、npm 和独立的 PostgreSQL 开发数据库。首次数据库查询会[初始化表和索引](src/lib/db/client.ts)，连接用户需要相应的建表、修改表及读写权限。

以下命令以原仓库为例。使用 Fork 时，将克隆地址替换为自己的仓库地址。

```bash
git clone https://github.com/faweizhao26/ivorysql-dashboard.git
cd ivorysql-dashboard
npm ci
cp -n .env.example .env.local
```

在项目根目录的 `.env.local` 中填写 `DATABASE_URL`、`ACCESS_PASSWORD` 和 `ADMIN_PASSWORD`。完整配置见 [.env.example](.env.example)。仅当本地 PostgreSQL 不支持 TLS 时，在本地连接串末尾加 `?sslmode=disable`。

```bash
npm run dev
```

打开 [localhost:3000](http://localhost:3000)，输入管理员密码。首次使用空库时可从后台录入数据；同步 GitHub 前需配置 `GITHUB_TOKEN`。

### 权限与环境变量

使用不同的密码区分访问范围。修改登录密码后需重新登录。凭据只放在本地环境文件或部署平台的环境变量中，不提交到仓库。

| 变量 | 何时配置 | 用途 |
| --- | --- | --- |
| `DATABASE_URL` | 必需 | PostgreSQL 连接串 |
| `ACCESS_PASSWORD` | 必需 | 仅可查看布道者页面和相应只读数据 |
| `ADMIN_PASSWORD` | 必需 | 管理所有页面、排期、报告、数据录入和同步 |
| `VIEWER_PASSWORD` | 可选 | 查看常规看板，不开放后台、运营报告、内容排期或编辑操作。未设置时关闭该档访问 |
| `GITHUB_TOKEN` | GitHub 同步必需 | 用于读取主仓库公开数据 |
| `CRON_SECRET` | 定时任务必需 | 验证 Vercel Cron 请求，包括报告调度 |
| `GITHUB_REPO` | 可选 | 主仓库，默认 `IvorySQL/IvorySQL` |
| `ITPUB_USER_ID`、`MODB_USER_ID` | 可选 | 覆盖默认作者账号 |
| `DB_POOL_MAX` | 可选 | 单个数据库连接池上限，默认 1，支持 1 至 20 |

## 部署到 Vercel

1. 在 Vercel 导入 GitHub 仓库，选择 Next.js，生产分支设为 `main`。
2. 为 Production 配置持久化 PostgreSQL 连接、登录密码、`GITHUB_TOKEN` 和 `CRON_SECRET`。预览环境使用独立数据库。环境变量变更后重新部署。
3. 部署完成后以管理员身份登录，访问该实例的 `/api/health`。返回 `ok: true` 表示数据库查询成功，不代表所有采集任务均已运行。
4. 在 GitHub 页面手动同步一次，核对仓库指标及「后台 → 同步状态」。在 Vercel 中核对定时任务，报告调度结果查看 `/api/reports/schedule` 的运行日志。

## 开发与维护

项目使用 Next.js 16 App Router、React 19、TypeScript、Tailwind CSS 4 和 Recharts。服务端通过 `pg` 访问 PostgreSQL；Excel 和 Word 导出分别使用 ExcelJS 与 docx。

| 代码入口 | 职责 |
| --- | --- |
| [src/app](src/app) · [src/components](src/components) | 页面、导航、筛选器、图表和业务表单 |
| [src/proxy.ts](src/proxy.ts) · [src/lib/auth.ts](src/lib/auth.ts) | 登录会话和访问范围 |
| [src/app/api](src/app/api) · [src/lib/db](src/lib/db) | API、表结构、数据读写与事务 |
| [github-sync.ts](src/lib/github-sync.ts) · [contributor-activity.ts](src/lib/contributor-activity.ts) | 仓库同步、贡献时间和首次贡献分组 |
| [publication.ts](src/lib/publication.ts) · [event-workspace.ts](src/lib/event-workspace.ts) | 内容发布和活动计划 |
| [operations-report.ts](src/lib/operations-report.ts) · [operations-report-store.ts](src/lib/operations-report-store.ts) | 报告分析、版本保存和定稿 |
| [tests](tests) | 统计口径、权限、数据同步与导出等回归测试 |

```bash
npm test
npm run build
```

需要验证官网活动同步时，在配置好开发库的环境中运行 `node --import tsx scripts/verify-event-sync.ts`。该脚本用临时表检查活动去重、人工资料保留和关联删除。

`npm run seed` 会写入演示数据，仅用于隔离的开发库。生产环境不要启用 `ALLOW_SAMPLE_DATA=1`。如需检查旧演示记录，先使用[只读审计脚本](scripts/audit-sample-data.mjs)核对候选记录，再决定是否使用[隔离脚本](scripts/quarantine-sample-data.mjs)。不要按日期批量删除业务数据。

## License

Copyright (c) 2026 faweizhao26

本项目采用 [MIT License](LICENSE)。欢迎复制、修改、分发和商用。分发软件副本或其实质性部分时，请保留原版权声明和许可声明。代码许可不授予 IvorySQL 商标使用权或线上运营数据的访问权限。
