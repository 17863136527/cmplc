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
