# cmplc 项目教训

## 2026-12-04 反馈表第 3/5 条整改（特助会话验证）

- 新增列表视图必须复用既有列表模式：App.tsx content-body 条件为该 tab 加 `content-body--list`；根节点 `glass-panel tab-panel list-panel`；筛选区 filter-bar（search-input-wrapper 模糊搜索 + select，不加其它列表没有的按钮）；分页用共享 Pagination 组件 + utils/pagination（DEFAULT_PAGE_SIZE=100，客户端过滤分页）；空态 empty-state。操作日志页曾整页滚动、缺分页搜索，被用户两次指出。
- 新增 alembic 迁移后必须同步改 tests/test_migrations_import.py 的 head 断言与 test_legacy_compatibility.py 的 docstring（写死旧 head 会挂 pytest）。
- vite.config.js 是编译产物且优先于 vite.config.ts 被加载：曾致实际 dev 端口 5177 与 .ts/公司分配 5178 不一致。**2026-12-07 已根治**：删除仓库内 vite.config.js/.d.ts（过期 tsc 产物，现行 tsconfig noEmit 不会再生成），.gitignore 排除，.ts 为唯一源（port 5178 + strictPort），实测 dev 起 5178。排查前端端口/代理与源码不符时先确认有无同名 .js 覆盖。
- 预览端点 /attachments/preview 仅允许 application/pdf 与 image/*，其余 415；inline + filename* UTF-8。安全边界：不得放开任意 MIME（防 blob HTML XSS）。
- 操作日志 action=upload/delete/download/preview；created_by_name/username 仅新建时记录，历史数据为 null（前端显示 -）。
- 生产 MySQL、本地 sqlite；迁移随 api 启动自动执行（core/migrations.run_migrations），升级前必须 mysqldump 备份（0006~0010 含不可逆数据改写）。

## 平台类型设计决策（2026-12-07，0f08b90）

- platform_type 固定三值「拖拉机/收获机/零部件」**中文直存**（与前端 BusinessType 中文值惯例一致，不引入 code 字典）。
- 名称唯一性维持**全局唯一**（曾评估跨类型重名，用户确认无此场景，未做）。
- 证书使用计数/删除保护仍按 name 统计，与类型无关。
- POST /platforms 不传 platform_type 时默认「拖拉机」——兼容旧备份包恢复链路（ensure_platforms_exist/seed/旧 .tcbackup 均无类型列）。
- 迁移 c1mplc0011：加列 server_default='拖拉机' + 显式 UPDATE 历史行；生产随 api 启动自动执行。

## 证书平台关联三需求设计决策（2026-12-08，用户确认）

- 证书录入/编辑弹窗平台分类下拉：按平台类型分组展示（拖拉机/收获机/零部件/未分类），顶部类型 pill 可只看某一类；切换类型不清空已勾选平台；类型信息来自 platformItems（PlatformItem.platform_type），历史不在目录内的平台归「未分类」仅在全部下显示。
- 整机证书「关联零部件证书」识别并加入旁的平台选择：选项仅 platform_type=零部件 的平台；语义为**限定识别匹配范围**（实时候选与批量识别只匹配该平台下证书，用户 2026-12-08 裁决），不给占位证书赋平台；不选=全库匹配（现状）。已关联列表展示不受筛选影响。
- 证书列表筛选新增业务类型（BUSINESS_TYPES 固定值）、整理分类（证书数据动态去重）、录入人（created_by_name 动态去重）；与既有 emark 证书分类筛选并存互不影响。
- 二轮调整（同日）：平台分类、录入人筛选由下拉改文本框模糊查询（searchTextMatches）；录入人同时匹配 created_by_name 与 created_by_username。用户中心虽有 integration_search（keyword 模糊 username/name），但证书行自带两字段，前端模糊即可，不引入额外请求与用户服务依赖。
- 二轮布局：关联零部件证书输入框独占整行；「限定识别平台」下拉 + 「识别并加入」按钮移至下一行，下拉在前按钮在后、整行右对齐（快捷键提示留左）。CertificatesView.test 的 combobox 计数与末位断言已同步（平台改 textbox 后末位 combobox 为整理分类筛选）。
- 2026-12-11 批量删除收尾：破坏性操作的**常驻入口**按钮用 plain 浅红（.btn-danger-plain，--color-danger-bg/-border token），实心红 .btn-danger-solid 只留给进入删除模式后的上下文确认动作与确认弹窗；用户嫌常驻实心红突兀（12-11 裁决）。

## 2026-12-28 PR #2（多附件）审核裁决

- 系统实际使用人数 <10，不为"旧页面/旧客户端按单附件写回导致其余附件被删"这类极端并发场景加防御（用户 2026-12-28 裁决）；该语义由 tests/test_multi_attachments.py::test_legacy_write_replaces_all_and_clears 固化，将来接外部系统或人数变多再回头看。
- 多附件的遗留问题（台账/关系导出只出主附件名、操作日志 annual_review 缺中文标签、附件顺序无 UI、上传无大小上限、孤儿附件、COC/EAC 占位与轮胎层级可选待拍板等）统一记在 docs/遗留问题清单_2026-12-28.md，下次改相关模块一并处理，不单独开 PR。
