# Praxis 更新日志

[返回使用手册](README.md) · [在线使用](https://telos-null.github.io/Praxis/)

按版本从新到旧排列，日期取自对应的 Git 提交。点击版本号可查看代码变更。

## 2026-12-31

### 4.3.0 · 复习中心与判断题模糊标记

- 桌面顶栏和手机底栏新增「复习」，用两张卡片切换错题集和模糊题集，各自保留筛选条件。
- 两个题集可分别导出 Excel 或 Praxis 文件，导出前显示来源题库、题集和数量。
- 判断题支持选择前标记模糊，答题后也可补标或取消，正误按实际答案统计。

### 4.2.0 · 选择题模糊标记与模糊题集

- 单选和多选支持提交前标记、答题后补标或取消模糊，正确率按实际答案计算。
- 首页「模糊」可直接打开题集，与错题集共用展开、筛选、备注、训练和导出功能。
- 公共题库新增 EDA 期末复习纯英文版和中英双语版，各 67 题。

## 2026-12-27

### 4.1.0 · 错题集与个人备注

- 首页点击错题数量即可浏览、筛选、移出错题，并按筛选结果开始训练。
- 每道题可记录多行备注，支持自动保存、同步和完整备份。考试中隐藏备注。
- 错题可导出 Excel 或独立的 Praxis 题库，支持选择是否附带个人备注。

## 2026-12-26

### [4.0.5](https://github.com/Telos-NULL/Praxis/commit/8470152) · 多端同步

- 下载任务完成后立即补位。网络变慢或遇到限流时降低并发，稳定后逐步恢复。
- GitHub 可分批提交图片和题库分片，分支冲突时回退到逐文件写入。Gitee 保留逐文件写入。两端都沿用原有索引和数据格式。
- 并行准备下一批分片，减少本地重复查询。优先加载正在查看的图片。
- 同步详情增加分阶段耗时、资源复用数和批量提交文件数。自动同步的触发条件和等待时间保持不变。

### [4.0.4](https://github.com/Telos-NULL/Praxis/commit/78a17cb) · 编辑与预览

- 导入草稿改按文件内容匹配，避免同名、同题数文件互相覆盖。旧版仅按名称和题数保存的导入草稿不会自动恢复。
- 修复翻页后缩略图错位和重复图片移动错误。支持搜索目标题目，并将图片移到指定字段。
- 图片处理及保存期间锁定编辑操作。清理缓存时检查现有草稿引用，应用导入前修改后重新校验题目并保留文件提醒。
- 统一编辑与导入预览，改善页面切换，修复非整数缩放下的主题动画接缝。

## 2026-12-25

### [4.0.3](https://github.com/Telos-NULL/Praxis/commit/167467a) · 仓库绑定

- 简化私有仓库绑定，保留公共仓库风险确认。授权异常时先复核，写入重试前检查远端状态。
- 私有仓库默认勾选「在仓库首页展示学习进度」，可关闭。仓库首页的更新时间和考试时间统一按北京时间显示。

## 2026-12-24

### [4.0.2](https://github.com/Telos-NULL/Praxis/commit/41207db) · 题型标签

统一五种题型在日间、夜间主题下的配色，以及编辑器和筛选菜单中的标签。

### [4.0.1](https://github.com/Telos-NULL/Praxis/commit/31e376a) · 移动端判题

修复判题颜色延迟和切题后上一题样式残留，增加逐帧检查。

### [4.0.0](https://github.com/Telos-NULL/Praxis/commit/3a51de7) · 图文题库

- 支持网页编辑题目、分组管理、图片同步和 Excel 模板 v3。
- 沿用 Praxis 3.x 的本地数据库和云端目录。使用图文题库前，请将所有设备更新到支持图文题库的版本。

### 3.x · 练习、同步与个人中心

| 版本 | 主要变化 |
| --- | --- |
| [3.9.0](https://github.com/Telos-NULL/Praxis/commit/23a144a) | 新增答题卡、考试改答和 GitHub 反馈入口。 |
| [3.8.0](https://github.com/Telos-NULL/Praxis/commit/7bf728f) | 优化增量同步，支持停止和继续同步。 |
| [3.7.0](https://github.com/Telos-NULL/Praxis/commit/b228be1) | 首页默认顺序练习，之后优先继续最近任务，修复返回按钮高亮。 |
| [3.6.0](https://github.com/Telos-NULL/Praxis/commit/6273e30) | 重组个人中心，简化仓库绑定与分支初始化。 |
| [3.5.4](https://github.com/Telos-NULL/Praxis/commit/6dff07f) | 以连续圆角遮罩修复主题切换细线，增加像素检测。 |
| [3.5.3](https://github.com/Telos-NULL/Praxis/commit/ece8ecd) | 统一主题动画，延后显示状态提示。 |
| [3.5.2](https://github.com/Telos-NULL/Praxis/commit/685a373) | 恢复主题切换边缘羽化，移除整层淡化。 |
| [3.5.1](https://github.com/Telos-NULL/Praxis/commit/fcd33ce) | 主题切换从按钮轮廓展开，调整外观设置。 |
| [3.5.0](https://github.com/Telos-NULL/Praxis/commit/e1c5c96) | 改善移动端刷题、漏选提示、重复题管理与进度恢复。 |
| [3.3.0](https://github.com/Telos-NULL/Praxis/commit/9f25acd) | 新增公共题库、毛概 960 题和加密仓库转移。 |
| [3.2.1](https://github.com/Telos-NULL/Praxis/commit/5c39b93) | 统一选择菜单，支持题库简称、筛选计数及手机底部面板。 |
| [3.2.0](https://github.com/Telos-NULL/Praxis/commit/298b698) | 精简同步卡片，增加云朵快捷同步和刷题返回导航。[后续修正对勾动画](https://github.com/Telos-NULL/Praxis/commit/dba824d)。 |
| [3.1.0](https://github.com/Telos-NULL/Praxis/commit/96458c0) | 完善仓库绑定、自动同步、加密记住令牌和学习看板更新。 |
| [3.0.0](https://github.com/Telos-NULL/Praxis/commit/a549a78) | 增加可折叠的同步教程和个人仓库首页学习看板。 |

### [2.0.0](https://github.com/Telos-NULL/Praxis/commit/fe5441c) · 智能记忆

新增三态主题、网页更新提示、简答题自评和智能记忆，精简题库模板。

### [1.0.0](https://github.com/Telos-NULL/Praxis/commit/a1c8d0d) · 首个版本

[初始实现](https://github.com/Telos-NULL/Praxis/commit/b370807)支持 Excel 模板、离线练习及 GitHub、Gitee 增量同步。随后统一使用 Praxis 名称，更新模板、数据标识和使用文档。
