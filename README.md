# 校招通

秋招官网信息汇总 + 邀请制大厂信息互通社区（评论 / 点赞 / 收藏 / 图片）。前端纯静态，托管 GitHub Pages；后端 Supabase 免费版。

## 部署步骤
1. 在 https://supabase.com 新建项目。
2. SQL Editor 运行 [supabase/schema.sql](supabase/schema.sql)（会创建表、权限、图片桶，并插入初始邀请码 `FIRST-ADMIN`）。
3. Authentication → Providers → Email：**关闭 "Confirm email"**（否则注册需邮箱验证）。
4. Project Settings → API，把 Project URL 和 anon key 填入 `js/config.js`。
5. 打开网站，用邀请码 `FIRST-ADMIN` 注册自己，然后在 SQL Editor 运行：
   `update public.profiles set is_admin = true where nickname = '你的昵称';`
   之后登录会出现"管理"页，可批量生成一次性邀请码发给同学。
6. 推到 GitHub，仓库 Settings → Pages → Source 选 `main` 分支根目录。
7. Authentication → URL Configuration 的 Site URL 填你的 Pages 地址。

## 维护秋招信息
直接编辑 `data/jobs.json`，提交即更新。
