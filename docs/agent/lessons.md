# cmplc 项目教训

## 2026-12-04 反馈表第 3/5 条整改（特助会话验证）

- 新增列表视图必须复用既有列表模式：App.tsx content-body 条件为该 tab 加 `content-body--list`；根节点 `glass-panel tab-panel list-panel`；筛选区 filter-bar（search-input-wrapper 模糊搜索 + select，不加其它列表没有的按钮）；分页用共享 Pagination 组件 + utils/pagination（DEFAULT_PAGE_SIZE=100，客户端过滤分页）；空态 empty-state。操作日志页曾整页滚动、缺分页搜索，被用户两次指出。
- 新增 alembic 迁移后必须同步改 tests/test_migrations_import.py 的 head 断言与 test_legacy_compatibility.py 的 docstring（写死旧 head 会挂 pytest）。
- vite.config.js 是编译产物且优先于 vite.config.ts 被加载：实际 dev 端口 5177（.ts 写 5178，与公司分配不一致，待统一）。改 vite 配置要两份同步或删 .js。
- 预览端点 /attachments/preview 仅允许 application/pdf 与 image/*，其余 415；inline + filename* UTF-8。安全边界：不得放开任意 MIME（防 blob HTML XSS）。
- 操作日志 action=upload/delete/download/preview；created_by_name/username 仅新建时记录，历史数据为 null（前端显示 -）。
- 生产 MySQL、本地 sqlite；迁移随 api 启动自动执行（core/migrations.run_migrations），升级前必须 mysqldump 备份（0006~0010 含不可逆数据改写）。
