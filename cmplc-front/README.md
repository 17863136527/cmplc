# AgriCompliance

农机认证与法规管理系统。该应用基于 Tauri 2、React、TypeScript 和 SQLite，用于管理拖拉机、收获机等农机产品的法规条目、认证证书、附件原文、有效期提醒以及本地备份恢复。

当前便携版：`0.3.0`。项目只交付根目录下的 `AgriCompliance-portable.exe`，不提供 MSI、NSIS 或 ZIP 安装包。

## 最近更新

- `0.3.0`：法规地区／体系增加 ISO；证书与法规附件支持另存为；关联选择支持名称／编号搜索及多平台筛选，已选项始终保留；整机详情提供折叠汇总及 ZIP 整套导出。

- `0.2.1`：重做证书录入中的年审要求栏目，使用整行等宽分段控件展示继承、自定义和关闭策略；自定义字段支持桌面紧凑三列与窄屏单列布局。
- `0.2.1`：统一证书类型维护弹窗的年审配置，使用启用开关管理默认规则，关闭时仍保留并允许编辑周期和提醒预设。
- `0.2.0`：加入完整证书年审闭环，包括类型预设、单证书策略、固定周年计算、年审历史、首页预警、列表筛选及分享包兼容。

## 功能概览

- 法规收录：按地区／体系（含 ISO）、分类、摘要和原文附件管理法规资料。
- 证书管理：记录证书编号、类型、分类、多平台、厂家、零部件信息、有效期和扫描件；平台录入使用折叠多选以节省表单空间。
- emark 整机信息：欧盟 emark 整机证书强制记录型式(type)和变型(variant)。
- 专项证书信息：ROPS OECD 证书可记录 ROPS 种类，欧盟 emark 轮胎证书可记录轮胎代号、层级和配对轮胎，emark ROPS/玻璃零部件证书可记录细分类型。
- 证书关联：整机/整车证书可关联多个下属证书，非整机/整车证书详情可反查归属关系。
- 关系导出：可将单个证书的从属关系导出为 CSV 表格，便于分享和核对。
- 台账导出：证书页可按当前筛选结果导出 CSV 台账明细。
- 到期提醒：根据证书类型的提醒天数计算正常、临期、过期状态。
- 证书年审：证书类型可预设年审周期与提醒天数，单张证书支持继承、自定义或关闭；根据下证日期和固定周年节奏计算下次应审日期。
- 年审闭环：首页展示待补日期、临期和逾期预警，证书详情可登记、编辑和删除年审完成记录，实际完成日期不改变后续应审节奏。
- 附件管理：将选中的文件复制到应用本地数据目录后再引用；证书、法规详情均可打开或另存为原件。
- 完整备份：导出数据库和全部附件为 `.tcfullbackup` 单文件，支持覆盖式恢复。
- 恢复出厂：设置页可清空业务数据、附件和自定义证书类型，执行前自动生成完整备份。
- 分享包：进入导出模式后勾选部分证书/法规，导出为 `.tcbackup` 单文件，支持增量导入。
- 表格操作：法规和证书列表支持长按拖拽排序、表头大范围调整列宽并在本机记忆；被压缩的文本使用省略号提示，关键状态列会保留完整内容宽度。
- 高密度列表：证书和法规每页固定显示 100 条，筛选和删除后自动校正当前页。
- 操作反馈：使用应用内消息提示和确认对话框反馈执行结果，危险操作提供明确的二次确认。
- 主题切换：支持系统、浅色、深色模式。
- 编号保护：证书编号按 Unicode NFKC、忽略大小写与空白后的结果进行全局唯一保护；仅分隔符差异会提示人工确认。
- 单实例：重复启动时会唤醒、显示并聚焦既有主窗口，不创建第二个应用界面。

## 技术栈

- 前端：React 19、TypeScript、Vite
- 桌面端：Tauri 2
- 后端：Rust
- 数据库：SQLite via `rusqlite`

## AI 维护导航：组件/文件分工

本项目是 vibecoding 项目，大部分维护工作会由 AI 接手。改动前请先按本节定位职责边界，优先在已有文件内修改，避免把同一类逻辑分散到多个位置。

### 总体边界

| 文件/目录 | 职责 | 常见修改场景 |
| --- | --- | --- |
| `src/App.tsx` | 前端壳层：组合数据、hooks、四个主视图和弹窗，不再承载具体业务实现。 | 调整页面级组合、tab 切换或跨模块依赖时查看。 |
| `src/hooks/` | 前端工作流层：数据派生、表格交互、附件输入、记录 CRUD、导入导出和操作反馈。 | 修改业务流程时先定位到对应 hook，避免把逻辑重新堆回 `App.tsx`。 |
| `src/api.ts` | Tauri `invoke` 的统一前端封装。 | 后端 command 名称、参数或返回值变化时，先同步这里，再检查调用方。 |
| `src/types.ts` | 前端数据类型，基本对应 Rust/SQLite 侧传输结构。 | 新增字段、修改字段可空性、调整导入导出 report 结构时，同时检查 `src-tauri/src/db/` 和 `src-tauri/src/app/`。 |
| `src/constants.ts` | 固定选项和 UI 常量：tab 类型、表格列宽默认值、证书/法规分类、平台列表、ROPS 类型、拖拽阈值。 | 增减分类、平台、默认列宽或拖拽体验参数。 |
| `src/appMetadata.ts` | 从 `package.json` 提供应用版本。 | 版本展示统一读取这里，不在组件内硬编码。 |
| `src/icons.tsx` | 基于 Lucide 的统一图标语义层。 | 调整图标映射或新增可复用图标。 |
| `src/styles/global.css` | 全局样式入口。 | 调整全局 reset、主题变量或跨页面通用样式。 |
| `src/App.css` | 应用样式 import 入口，保持各样式片段的固定级联顺序。 | 不直接添加规则，新样式放入 `src/styles/app/` 的对应职责文件。 |
| `src/styles/app/` | 壳层、仪表盘、列表、表单、弹窗、设置和响应式样式分片。 | 修改样式时保持入口定义的加载顺序，避免覆盖层失效。 |

### 前端组件

| 文件 | 职责 | 不负责 |
| --- | --- | --- |
| `src/components/DashboardView.tsx` | 首页仪表盘、统计卡片、证书到期与年审预警、跳转入口展示。 | 不直接拉取数据，不修改证书/法规。 |
| `src/components/RegulationsView.tsx` | 法规列表页：搜索/地区/分类筛选、导出选择模式、表格列宽、长按拖拽排序入口、行操作按钮。 | 不保存法规表单，不直接调用 Tauri command。 |
| `src/components/RegulationFormModal.tsx` | 法规新增/编辑弹窗的受控表单 UI。 | 不决定新增还是更新，不负责持久化。 |
| `src/components/RegulationDetailModal.tsx` | 法规详情弹窗、附件打开入口。 | 不负责编辑状态和列表刷新。 |
| `src/components/CertificatesView.tsx` | 证书列表页：搜索/分类/状态/类型/平台筛选、分享包选择、台账导出入口、表格列宽、长按拖拽排序入口、行操作按钮。 | 不保存证书表单，不直接调用 Tauri command。 |
| `src/components/CertificateDetailModal.tsx` | 证书详情弹窗：状态、年审规则与历史、附件、上下级关系、轮胎配对、关系 CSV 导出入口。 | 不负责证书编辑表单和关系写入。 |
| `src/components/AnnualReviewModal.tsx` | 年审完成记录的新增和编辑受控表单。 | 不直接调用 Tauri API，不负责删除确认。 |
| `src/components/CertificateFormModal.tsx` | 证书新增/编辑表单 UI、字段联动、年审策略分段控件、平台选择、附件和关联选择。 | 不直接调用 Tauri API，不负责持久化和列表刷新。 |
| `src/components/CertificateTypeModal.tsx` | 证书类型新增/编辑弹窗及默认年审开关、周期和提醒预设。 | 不负责证书类型列表刷新和删除确认。 |
| `src/components/SettingsView.tsx` | 设置页：证书类型、历史编号冲突、主题切换、完整备份导出/恢复、恢复出厂。 | 不直接实现备份文件打包和数据库覆盖。 |
| `src/components/Pagination.tsx` | 证书和法规列表的通用分页控件。 | 不负责筛选、排序或保存当前页状态。 |
| `src/components/ToastViewport.tsx` | 非阻塞的应用内操作反馈消息。 | 不负责决定业务操作是否成功。 |
| `src/components/ConfirmDialog.tsx` | 操作确认、相似编号候选、文字验证和焦点管理。 | 不直接执行保存、删除、恢复或重置业务。 |
| `src/components/AppHeader.tsx` | 页面标题、当前 tab 的新增/导出命令和加载错误重试。 | 不维护筛选、数据或弹窗状态。 |
| `src/components/AppSidebar.tsx` | 品牌信息、主导航和来自 `package.json` 的版本展示。 | 不维护当前页业务状态。 |

### Hooks、领域逻辑与工具函数

| 文件 | 职责 | 常见修改场景 |
| --- | --- | --- |
| `src/hooks/useAppData.ts` | 启动和刷新核心数据：证书、法规、证书类型、证书关联、轮胎配对和年审历史；集中维护加载态和错误态。 | 新增需要全局缓存的数据、调整刷新策略、清理关系缓存。 |
| `src/hooks/useColumnWidths.ts` | 表格列宽本地存储读写。 | 调整列宽记忆机制或 storage key 行为。 |
| `src/hooks/useTheme.ts` | 主题模式保存和应用：system/light/dark。 | 调整主题策略或本地存储 key。 |
| `src/hooks/useWorkspaceViewModel.ts` | 搜索、筛选、分页、统计、状态计算和关系查询等派生数据。 | 调整列表结果、仪表盘统计或证书关系读取。 |
| `src/hooks/useTableInteractions.tsx` | 证书/法规长按排序、行点击抑制和列宽调整。 | 调整表格指针交互或排序保存。 |
| `src/hooks/useAttachmentInput.ts` | 文件选择、Tauri 拖放和附件打开。 | 调整附件输入和打开失败提示。 |
| `src/hooks/useRecordWorkflows.ts` | 证书、法规、证书类型的表单状态、校验、CRUD 和删除确认。 | 调整记录保存、编号冲突确认或关系写入。 |
| `src/hooks/useAnnualReviewWorkflows.ts` | 年审记录新增、编辑、删除确认、反馈和刷新流程。 | 调整年审完成记录工作流。 |
| `src/hooks/useDataTransfers.ts` | 分享包、台账、完整备份、恢复和恢复出厂流程。 | 调整导入导出入口及操作反馈。 |
| `src/hooks/useActionFeedback.ts` | toast 和确认弹窗的共享状态。 | 调整页面级反馈队列。 |
| `src/domain/certificates.ts` | 证书领域判断：整机/整车类别、emark 轮胎证书判断等。 | 多处会复用的证书业务判断应放这里，不要散落在组件里。 |
| `src/domain/certificateForm.ts` | 证书表单默认值、类型切换和提交数据转换等纯逻辑。 | 调整默认有效期、类型联动或表单数据 shape 时先在这里补测试。 |
| `src/domain/annualReview.ts` | 解析继承/自定义/关闭规则，计算固定周年节奏、下次应审日期和提醒状态。 | 调整年审日期或状态算法时先补纯逻辑测试。 |
| `src/utils/date.ts` | 日期输入规范化，尤其是年份和粘贴日期处理。 | 日期输入体验、兼容格式调整。 |
| `src/utils/platforms.ts` | 平台多选字段的解析、序列化、匹配。 | 平台存储格式或筛选匹配规则变化。 |
| `src/utils/search.ts` | 搜索文本归一化、数字搜索和模糊匹配辅助。 | 搜索行为变化或中文/编号匹配优化。 |

### Tauri/Rust 后端

| 文件 | 职责 | 常见修改场景 |
| --- | --- | --- |
| `src-tauri/src/main.rs` | Tauri 程序入口，只调用库层 `run()`。 | 通常不用改。 |
| `src-tauri/src/lib.rs` | Rust 库入口，只声明模块并导出 `run()`。 | 通常不用改。 |
| `src-tauri/src/app/mod.rs` | Tauri 应用模块的共享 import、state、manifest 和 report 类型。 | command 共享状态或传输类型变化。 |
| `src-tauri/src/app/files.rs`、`records.rs` | 文件选择/附件打开，以及证书、法规、类型、关系、排序 command。 | 前端 `api.ts` CRUD 调用失败或 command 参数变化。 |
| `src-tauri/src/app/exports.rs`、`packages.rs` | 分享包、关系表、台账导出和增量导入。 | 调整分享包流程或 CSV 导出。 |
| `src-tauri/src/app/backups.rs`、`factory_reset.rs` | 完整备份验证/恢复、预备份和恢复出厂。 | 调整数据切换、回滚或备份保留策略。 |
| `src-tauri/src/app/core.rs`、`runtime.rs` | 共用校验/CSV 辅助，以及 Tauri setup 和 command 注册。 | 调整证书必填校验、启动迁移或 command 注册。 |
| `src-tauri/src/db.rs` | SQLite 模块薄入口，通过 `include!` 保持既有 `db::*` 调用路径。 | 通常只在新增数据库职责分片时改。 |
| `src-tauri/src/db/models.rs`、`schema.rs` | 数据结构、编号标准化、schema 校验和迁移。 | 字段、判重规则或 schema version 迁移。 |
| `src-tauri/src/db/certificates.rs` | 证书类型与证书 CRUD、编号检查。 | 调整证书查询和写入。 |
| `src-tauri/src/db/relationships.rs` | 上下级关系和轮胎配对。 | 调整关系约束、清理和事务。 |
| `src-tauri/src/db/regulations.rs` | 法规 CRUD、附件引用查询和排序。 | 调整法规持久化。 |
| `src-tauri/src/csv_utils.rs` | CSV 导出通用工具：文件名清理、单元格转义、行拼接。 | CSV 中文/Excel 兼容、转义规则、导出文件名规则。 |
| `src-tauri/src/attachment_paths.rs` | 附件打包/恢复时的安全路径、归档路径、唯一文件名。 | 分享包或完整备份中的附件路径、安全校验、重名处理。 |

### 常见任务定位

| 想改什么 | 优先查看 |
| --- | --- |
| 调整证书新增/编辑表单字段或校验 | `src/components/CertificateFormModal.tsx`、`src/domain/certificateForm.ts`、`src/hooks/useRecordWorkflows.ts`、`src-tauri/src/app/core.rs` |
| 调整证书列表展示、筛选、列宽或拖拽交互 | `src/components/CertificatesView.tsx`、`src/hooks/useWorkspaceViewModel.ts`、`src/hooks/useTableInteractions.tsx` |
| 调整证书详情里的上下级关系、轮胎配对、关系 CSV | `src/components/CertificateDetailModal.tsx`、`src/hooks/useRecordWorkflows.ts`、`src-tauri/src/app/exports.rs`、`src-tauri/src/db/relationships.rs` |
| 调整法规列表、表单或详情 | 对应 `Regulation*` 组件、`src/hooks/useRecordWorkflows.ts`、`src-tauri/src/db/regulations.rs` |
| 调整仪表盘统计或临期提醒展示 | `src/components/DashboardView.tsx`、`src/hooks/useWorkspaceViewModel.ts` |
| 调整证书类型管理 | `src/components/CertificateTypeModal.tsx`、`src/hooks/useRecordWorkflows.ts`、`src-tauri/src/db/certificates.rs` |
| 调整主题、完整备份、恢复出厂入口 | `src/components/SettingsView.tsx`、`src/hooks/useDataTransfers.ts`、`src-tauri/src/app/backups.rs`、`factory_reset.rs` |
| 调整分享包或完整备份文件格式 | `src-tauri/src/app/packages.rs`、`backups.rs`、`src-tauri/src/attachment_paths.rs`、`src/types.ts` |
| 调整数据库字段或迁移 | `src-tauri/src/db/schema.rs`，再同步 models、前端类型和相关组件 |
| 调整编号查重或历史冲突清理 | `src-tauri/src/db/models.rs`、`certificates.rs`、`src-tauri/src/app/records.rs`、`src/api.ts` |
| 调整 Tauri command 名称、参数、返回值 | `src-tauri/src/app/runtime.rs`、对应 app 分片和 `src/api.ts` 必须同步 |

### 维护约定

- 不新增功能时，优先做结构整理、命名澄清和重复逻辑收敛，不改变数据库 schema、Tauri command 名称和前后端数据 shape。
- 展示组件保持受控：组件从 props 接收数据和回调，不在组件内直接调用 `api`。
- 跨视图副作用放入职责对应的 hook；`src/App.tsx` 只做组合。纯判断优先放入 `src/domain`，纯格式化/解析优先放入 `src/utils`。
- Rust app/db 分片通过 `include!` 保持原模块边界和私有函数互访；新增逻辑应放入职责对应分片，不再扩张薄入口。
- `.ts`、`.tsx`、`.css`、`.rs` 文件不得超过 600 行；每轮结构调整先运行 `npm run check:size`。
- 涉及字段新增或语义变化时，同时检查 `src/types.ts`、`src-tauri/src/db/models.rs`、对应数据库/command 分片和相关组件。
- 每轮结构调整后至少运行前后端质量检查；便携交付统一执行 `npm run portable:build`。

## 开发环境

建议安装：

- Node.js 20+
- npm
- Rust stable
- Tauri 2 所需系统依赖

安装依赖：

```bash
npm install
```

启动前端开发服务器：

```bash
npm run dev
```

启动 Tauri 开发模式：

```bash
npm run tauri dev
```

构建前端：

```bash
npm run build
```

构建并更新项目根目录下的单 EXE 便携版：

```bash
npm run portable:build
```

该命令会先运行前后端检查，再通过 `tauri build --no-bundle` 生成 release EXE；只有全部检查和哈希、版本信息校验通过后，才会替换根目录的 `AgriCompliance-portable.exe`。项目不生成 MSI、NSIS 或 ZIP 安装包。

## 数据位置

运行时数据存储在 Tauri 的应用本地数据目录：

- 数据库：`fagui.db`
- 附件目录：`attachments`
- 导入前自动预备份：`pre_import_backups`

Windows 下固定使用 `%LOCALAPPDATA%\com.tractor.compliance.manager`。便携 EXE 可以从任意目录启动，但同一 Windows 用户下始终复用这里的现有数据。

导入、完整恢复、恢复出厂和 schema 升级会在修改正式数据前生成完整预备份。自动预备份只保留最近 3 份；用户手动导出的 `.tcfullbackup` 不参与自动清理。

## 分享包导出与增量导入

证书和法规列表默认不显示复选框。点击“选择导出”进入导出模式后，可勾选条目并导出 `.tcbackup` 单文件包。分享包会包含：

- `manifest.json`：被选记录、证书类型和附件索引
- `attachments/`：被选记录引用到的附件文件

导入分享包时采用增量合并策略：

- 证书按证书编号判重，已存在则跳过
- 法规按标题、地区、分类判重，已存在则跳过
- 缺失附件不会阻断记录导入，会在导入报告中提示
- 所选证书的年审历史随包导出；旧格式版本 1 分享包没有年审字段时仍可导入，新记录按证书映射并按应审日期去重
- 导入前会自动创建完整预备份，便于回滚

## 完整备份与覆盖恢复

设置页支持导出 `.tcfullbackup` 完整备份单文件。完整备份会包含：

- `manifest.json`：完整备份元信息和附件索引
- `fagui.db`：完整 SQLite 数据库
- `attachments/`：当前全部本地附件

恢复 `.tcfullbackup` 时会覆盖当前数据库和附件目录。系统会在覆盖前自动创建一份 `.tcfullbackup` 预备份，便于回滚。

## 证书关联与表格偏好

- 整机/整车证书编辑时可以选择关联已有零部件证书。
- 欧盟 emark 整机证书录入时，型式(type)和变型(variant)为必填项。
- 新建 ROPS OECD 证书时需选择 ROPS 种类；新建欧盟 emark 轮胎证书时需填写轮胎代号和层级；新建欧盟 emark ROPS或玻璃零部件证书时需选择细分类型。
- 非整机/整车证书可以在编辑时选择归属的整机/整车证书，底层仍使用同一套证书关联关系。
- 证书详情会显示关联下属证书或归属整机/整车关系。
- 证书详情可导出当前证书的关系表。
- 关系表为 UTF-8 BOM CSV，Excel 打开中文字段更稳定。
- 证书页“导出台账”会按当前筛选结果生成 UTF-8 BOM CSV，包含证书基础信息、型式/变型、附件和上下级关系摘要。
- 列表排序需要长按约 300ms 后才进入拖拽状态，普通点击会打开详情。
- 证书和法规表头列宽会保存到浏览器本地存储，仅作为本机界面偏好。

## 单机成套证书管理

- 录入／编辑证书时，在关联区按名称或编号搜索、按平台筛选；平台默认全部，多平台证书按任一匹配值显示。已选证书始终可见，筛选不会取消关联。
- 零部件可归属多台整机。归属关系由人工选择，保存后整机汇总自动更新，不按相同平台自动建立关系。
- 整机详情中“关联证书（数量）”默认收起，可展开查看名称、编号、类型、平台及有效状态，并跳转单证书详情。
- 点击整机详情“导出整套证书”，保存普通 ZIP：`证书清单.csv`、`整机证书/`、`关联证书/`。只包含整机自身及直接关联证书，不受当前筛选、分页和分享包勾选影响。
- 清单采用 UTF-8 BOM，可用 Excel 打开；整机排第一，关联证书按现有顺序排列。附件以证书 ID 加原始文件名命名，保留扩展名，避免同名覆盖。
- 未上传或已丢失附件仍保留清单行，并在导出完成时提示缺件；其他读写失败会终止导出，保留原有目标 ZIP。该导出不生成正式认证原件，不判断整套认证是否完整，也不提供 ZIP 回导功能；内部增量流转继续使用分享包。

## 证书年审

- 六个内置证书类型默认关闭年审，但预填 `12 个月 / 提前 90 天`，可在设置页按类型启用或修改。
- 单张证书可以继承类型规则、自定义基准日期/周期/提醒天数，或关闭年审；历史证书升级后默认继承。
- 证书录入使用“继承类型 / 自定义 / 关闭”分段控件；选择自定义后展开基准日期、周期和提前提醒字段。
- 类型维护中的默认年审开关只决定是否自动应用规则；关闭时周期和提醒预设仍会保留并可编辑。
- 继承规则默认以发证日期为基准；没有发证日期时首页和列表显示“待补下证日期”。
- 年审完成记录同时保存本周期应审日期、实际完成日期和备注。下一周期固定按应审日期推进，迟审不会顺延后续日期。
- 首页年审预警按逾期、待补日期、临期排序；证书列表可按年审正常、需关注、临期、逾期、待补日期和未启用筛选。

## 质量检查

```bash
npm run check:size
npm exec tsc -- --noEmit
npm test
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo check --manifest-path src-tauri/Cargo.toml
cargo test --manifest-path src-tauri/Cargo.toml
cargo clippy --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings
```

`npm run check:size` 扫描 `src` 和 `src-tauri/src` 下的 TypeScript、TSX、CSS 与 Rust 文件，超过 600 行即失败；CI 和便携构建都会执行该门禁。

`npm run portable:build` 会额外执行严格 Clippy，但不会在本机自动启动应用。Windows CI 会在干净 runner 中启动 release EXE，验证 AppData 初始化和单实例交接；冒烟脚本拒绝在普通本地环境执行。

## 维护注意事项

- 不要直接覆盖生产数据库；导入备份前应保留预备份。
- 涉及附件字段的删除或替换，应同步检查是否存在孤儿附件。
- 数据库字段变更应通过明确迁移管理，不要静默忽略迁移错误。
- 完整恢复先在同盘暂存目录校验并迁移数据库，再整体切换数据库和附件；增量导入使用单个 SQLite 事务，失败时不得留下部分记录或附件。
- 当前数据库 schema 版本为 7。升级会在事务内增加年审规则和历史表；旧数据库先生成预迁移完整备份，历史证书默认继承类型规则。版本高于 7 的数据库会被拒绝启动并保持原样。
- 证书编号标准化由后端维护，前端和分享包不传递 `normalized_number`。分享包仅跳过标准化后完全相同的编号，近似项仍会导入。
- 应用使用官方 Tauri 单实例插件；重复启动仅恢复并聚焦 `main` 窗口。
- 发布前保持 CSP 收紧，避免恢复为 `csp: null`。
- 便携版只允许通过 `npm run portable:build` 交付，禁止将 `tauri build` 生成安装包作为发布产物。
