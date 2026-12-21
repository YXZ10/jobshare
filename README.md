<div align="center">

# 🎯 校招通

**秋招官网信息汇总 · 邀请制大厂信息互通社区**

互联网 / 金融 / 咨询 / 快消 等行业的校招入口与时间线，以及同学之间的面经、薪资、部门信息分享。

[在线访问](https://yxz10.github.io/jobshare/) · [部署指南](#-部署指南) · [维护手册](#-日常维护)

</div>

---

## ✨ 功能

### 📋 秋招信息（无需登录）
- 收录互联网、游戏、硬件通信、制造汽车、**金融、咨询、快消**等行业公司的校招官网入口
- 每家公司标注**开始时间 / 截止时间**，支持按行业筛选、按名称或别名搜索（如搜“字节”“tencent”）
- 数据来自 [`data/jobs.json`](data/jobs.json)，改文件、提交即更新

### 💬 大厂互通（邀请制，登录可见）
- **发帖**：文字 + 最多 6 张图片；公司输入自动联想，选中后自动带出行业
- **分类标签**：公司 / 行业 / 工种（随行业变化，例如金融有投行、PE/VC、买方投研、卖方研究、销售交易等）/ 组别（选填）
- **自定义标签**：类似小红书，用户可自己创建，系统记住并推荐热门标签；点击任意标签即可筛选
- **信息来源**：个人 / 互联网 / 好友
- **可见范围**：公开，或仅自己可见
- **互动**：评论、点赞、收藏；“我的”页管理收藏，昵称每月可改一次

### 🔐 账号与管理
- **邀请码注册**：管理员批量生成一次性邀请码，用后即失效
- 注册需填写本科毕业时间（硕士选填）；提醒使用学校邮箱
- **管理后台**：查看所有用户（邮箱、昵称、毕业时间、帖子数）、查看并删除其任意帖子、生成邀请码

## 🧱 技术栈

| 部分 | 方案 |
| --- | --- |
| 前端 | 纯 HTML / CSS / JavaScript（ES Module，无需构建） |
| 托管 | GitHub Pages |
| 后端 | [Supabase](https://supabase.com)（Auth、Postgres、Storage、RLS） |

权限完全由数据库的 **行级安全（RLS）** 保证：前端使用的 publishable key 本就可公开，没有登录态或没有权限的请求会被数据库直接拒绝。

## 📁 项目结构

```
├── index.html              # 入口页
├── css/style.css           # 样式
├── js/
│   ├── app.js              # 页面与路由逻辑
│   └── config.js           # Supabase 地址与公开密钥
├── data/jobs.json          # 公司、校招入口、时间、工种配置
└── supabase/
    ├── schema.sql          # 初始建表、权限、邀请码机制
    ├── migration_v2.sql    # 标签、工种、来源、昵称限制
    ├── migration_v3.sql    # 用户私密信息、帖子可见性、管理后台
    └── migration_v4.sql    # 作者可编辑自己的帖子
```

## 🚀 部署指南

1. **创建 Supabase 项目**（免费版即可）
2. 在 **SQL Editor** 中按顺序整段运行：`schema.sql` → `migration_v2.sql` → `migration_v3.sql` → `migration_v4.sql`
3. **填写配置**：在 Project Settings → API Keys 复制 Project URL 与 Publishable key，写入 `js/config.js`
   > 只使用 publishable（anon）key。**不要**把 `secret` / `service_role` key 放进仓库。
4. **推送到 GitHub**，在仓库 Settings → Pages 中选择 `main` 分支、根目录
5. 在 Supabase → Authentication → URL Configuration，把 **Site URL** 设为你的 Pages 地址
6. **创建第一个管理员**：用初始邀请码 `FIRST-ADMIN` 在网站注册，然后在 SQL Editor 运行
   ```sql
   update public.profiles set is_admin = true where nickname = '你的昵称';
   ```
   之后登录会出现“管理”入口，用它生成邀请码发给同学。

> 注册时邮箱由数据库自动视为已验证，无需配置邮件服务。

## 🛠 日常维护

| 想做的事 | 怎么做 |
| --- | --- |
| 增删公司 / 补充招聘时间 | 编辑 `data/jobs.json` 后提交 |
| 增加行业的工种选项 | 编辑 `data/jobs.json` 里的 `jobTypes` |
| 邀请新同学 | 管理页 → 邀请码 → 生成，一人一码 |
| 封禁非学校邮箱用户 | 管理页查看邮箱；在 Supabase → Authentication → Users 中封禁或删除 |
| 修改用户毕业时间 | `update public.user_private set bachelor_grad = '2027-06' where email = '...';` |

## ❓ 常见问题

- **页面还是旧的？** GitHub Pages 有约 10 分钟缓存，按 `Ctrl+Shift+R` 强制刷新，或用无痕窗口。发布前可递增 `index.html` 里的 `?v=` 版本号。
- **登录后读不到资料？** 多半是数据库未授权，确认已完整运行 SQL 脚本。
- **私密帖子的图片会泄露吗？** 文字内容受权限保护；图片存储桶为公开读取，知道完整链接的人仍可打开。

## ⚠️ 免责声明

招聘时间与链接整理自公开信息，可能有误或已过期，**一切以各公司官网公告为准**。请勿发布违反保密协议或侵犯他人隐私的内容。
