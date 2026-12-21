import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const configured = !SUPABASE_URL.includes("YOUR-PROJECT");
const sb = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
const $app = document.getElementById("app");
let me = null; // {id, nickname, is_admin, nickname_changed_at}

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const toast = m => { const t = document.getElementById("toast"); t.textContent = m; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 6000); };
const fmt = d => new Date(d).toLocaleString("zh-CN", { hour12: false });
const SOURCES = ["个人", "互联网", "好友"];

let jobsCache;
const getJobs = async () => (jobsCache ??= await (await fetch("data/jobs.json?t=" + Date.now())).json());

async function loadMe() {
  if (!sb) return;
  const { data: { session } } = await sb.auth.getSession();
  me = null;
  if (session) {
    const { data, error } = await sb.from("profiles").select("*").eq("id", session.user.id).single();
    if (error) { console.error(error); toast("读取资料失败：" + error.message); }
    me = data;
  }
  document.getElementById("nav-me").hidden = !me;
  document.getElementById("nav-admin").hidden = !me?.is_admin;
  document.getElementById("nav-user").innerHTML = me
    ? `<span class="muted">${esc(me.nickname)}</span> <button class="btn ghost sm" id="logout">退出</button>`
    : `<a class="btn sm" href="#/login">登录 / 注册</a>`;
  document.getElementById("logout")?.addEventListener("click", async () => { await sb.auth.signOut(); await loadMe(); location.hash = "#/jobs"; });
}

// ---------- 秋招信息 ----------
async function viewJobs() {
  const d = await getJobs();
  const cats = ["全部", ...new Set(d.companies.map(c => c.category))];
  $app.innerHTML = `<h2>秋招信息</h2><p class="muted">${esc(d.note)}（更新于 ${esc(d.updated)}）</p>
    <div class="row card"><input id="q" placeholder="搜索公司（支持别名，如 字节 / tencent）"><select id="cat">${cats.map(c => `<option>${c}</option>`).join("")}</select></div>
    <div class="grid" id="list"></div>`;
  const render = () => {
    const q = $app.querySelector("#q").value.trim().toLowerCase(), cat = $app.querySelector("#cat").value;
    $app.querySelector("#list").innerHTML = d.companies
      .filter(c => (cat === "全部" || c.category === cat) && matchCompany(c, q))
      .map(c => `<div class="card"><b>${esc(c.name)}</b><span><span class="tag">${esc(c.category)}</span></span>
        <span class="muted">📅 开始：${esc(c.start || "待补充")}</span>
        <span class="muted">⏰ 截止：${esc(c.deadline || "待补充")}</span>
        <span class="muted">${esc(c.tip || "")}</span><a href="${esc(c.url)}" target="_blank" rel="noopener">前往官网 →</a></div>`).join("") || "<p class='muted'>无结果</p>";
  };
  $app.querySelector("#q").oninput = render; $app.querySelector("#cat").onchange = render; render();
}
const matchCompany = (c, q) => !q || c.name.toLowerCase().includes(q) || (c.alias || []).some(a => a.toLowerCase().includes(q));

// ---------- 登录注册 ----------
function viewLogin() {
  $app.innerHTML = `<div class="card form"><h2 id="ttl">登录</h2>
    <div class="warn" id="warn" hidden>⚠️ 请使用<b>学校邮箱</b>注册，使用非学校邮箱的账号将被封禁。</div>
    <input id="email" type="email" placeholder="邮箱"><input id="pw" type="password" placeholder="密码（至少6位）">
    <input id="nick" placeholder="昵称（每月只能修改一次）" hidden><input id="code" placeholder="一次性邀请码" hidden>
    <label class="lb reg" hidden>本科毕业时间（必填）</label><input id="bg" class="reg" type="month" placeholder="如 2027-06" hidden>
    <label class="lb reg" hidden>硕士毕业时间（如有，选填）</label><input id="mg" class="reg" type="month" placeholder="如 2029-06" hidden>
    <button class="btn" id="go">登录</button><a href="#" id="sw">没有账号？用邀请码注册</a></div>`;
  let reg = false; const q = s => $app.querySelector(s);
  q("#sw").onclick = e => { e.preventDefault(); reg = !reg; q("#ttl").textContent = q("#go").textContent = reg ? "注册" : "登录";
    q("#nick").hidden = q("#code").hidden = q("#warn").hidden = !reg; $app.querySelectorAll(".reg").forEach(x => x.hidden = !reg); q("#sw").textContent = reg ? "已有账号？去登录" : "没有账号？用邀请码注册"; };
  q("#go").onclick = async () => {
    const email = q("#email").value.trim(), password = q("#pw").value;
    let r;
    if (reg) {
      const bachelor_grad = q("#bg").value.trim(), master_grad = q("#mg").value.trim(), ok = /^\d{4}-(0[1-9]|1[0-2])$/;
      if (!ok.test(bachelor_grad)) return toast("请填写本科毕业时间，格式如 2027-06");
      if (master_grad && !ok.test(master_grad)) return toast("硕士毕业时间格式如 2029-06");
      r = await sb.auth.signUp({ email, password, options: { data: { nickname: q("#nick").value.trim(), invite_code: q("#code").value.trim(), bachelor_grad, master_grad } } });
    }
    else r = await sb.auth.signInWithPassword({ email, password });
    if (r.error) return toast(/Database error/i.test(r.error.message) ? "邀请码无效或已被使用" : r.error.message);
    if (reg && !r.data.session) {
      r = await sb.auth.signInWithPassword({ email, password }); // 数据库已自动确认邮箱，直接登录
      if (r.error) return toast("注册成功，但登录失败：" + r.error.message);
    }
    await loadMe(); location.hash = "#/community";
  };
}

// ---------- 大厂互通 ----------
const needLogin = () => { $app.innerHTML = `<div class="card"><p>该板块仅限受邀同学查看，请先 <a href="#/login">登录</a>。</p></div>`; };
const SEL = "*, profiles!posts_user_id_fkey(nickname), comments(count), likes(count)";

async function userSets() {
  const [l, f] = await Promise.all([sb.from("likes").select("post_id").eq("user_id", me.id), sb.from("favorites").select("post_id").eq("user_id", me.id)]);
  return { likes: new Set((l.data || []).map(x => x.post_id)), favs: new Set((f.data || []).map(x => x.post_id)) };
}

const tagLink = t => `<a class="tag" href="#/community?tag=${encodeURIComponent(t)}">${esc(t)}</a>`;

function postCard(p, s, detail = false) {
  const lk = s.likes.has(p.id), fv = s.favs.has(p.id);
  const tags = (p.tags?.length ? p.tags : [p.company]).filter(t => t !== p.company);
  const name = p.profiles?.nickname || "匿名";
  const long = p.content.length > 200;
  const body = detail || !long ? p.content : p.content.slice(0, 200) + "…";
  return `<article class="card post" data-id="${p.id}">
    <header class="ph">
      <div class="avatar">${esc(name.slice(0, 1))}</div>
      <div class="who"><b>${esc(name)}</b><span class="muted">${fmt(p.created_at)}</span></div>
      <div class="badges">${p.visibility === "private" ? `<span class="tag lock">🔒 仅自己可见</span>` : ""}<span class="tag src">来源 · ${esc(p.source)}</span></div>
    </header>
    <div class="pco">🏢 <a href="#/community?tag=${encodeURIComponent(p.company)}">${esc(p.company)}</a></div>
    <h3 class="pt"><a href="#/post/${p.id}">${esc(p.title)}</a></h3>
    <div class="pbody">${esc(body)}${!detail && long ? ` <a href="#/post/${p.id}" class="more">展开全文</a>` : ""}</div>
    ${(p.images || []).length ? `<div class="pimgs">${p.images.map(u => `<img src="${esc(u)}" loading="lazy" onclick="window.open(this.src)">`).join("")}</div>` : ""}
    <div class="ptags">${tags.map(tagLink).join("")}</div>
    <footer class="act">
      <button class="like ${lk ? "on" : ""}">${lk ? "♥" : "♡"} ${p.likes[0].count}</button>
      <button class="fav ${fv ? "on" : ""}">${fv ? "★" : "☆"} ${fv ? "已收藏" : "收藏"}</button>
      <a class="cm" href="#/post/${p.id}">💬 ${p.comments[0].count}</a>
      ${me && (me.id === p.user_id || me.is_admin) ? `<button class="del">删除</button>` : ""}
    </footer></article>`;
}

const hue = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };

// 瀑布流小卡片（小红书风格）
function feedCard(p, s, manage = false) {
  const lk = s.likes.has(p.id);
  const name = p.profiles?.nickname || "匿名";
  const tags = (p.tags?.length ? p.tags : [p.company]).filter(t => t !== p.company);
  const snippet = p.content.length > 140 ? p.content.slice(0, 140) + "…" : p.content;
  return `<article class="card fc" data-id="${p.id}" data-vis="${p.visibility}">
    <div class="f1"><span class="mini">${esc(name.slice(0, 1))}</span><span class="nm">${esc(name)}</span>
      ${p.visibility === "private" ? `<span class="tag lock">🔒 仅自己可见</span>` : ""}</div>
    <div class="f2">🏢 ${esc(p.company)}</div>
    <div class="f3"><h3>${esc(p.title)}</h3><p>${esc(snippet)}</p>
      ${p.images?.[0] ? `<div class="thumb"><img src="${esc(p.images[0])}" loading="lazy" alt="">${p.images.length > 1 ? `<span class="cnt">${p.images.length} 图</span>` : ""}</div>` : ""}</div>
    <div class="f4"><div class="ft">${tags.slice(0, 4).map(t => `<span>#${esc(t)}</span>`).join("")}</div>
      <button class="like ${lk ? "on" : ""}">${lk ? "♥" : "♡"} ${p.likes[0].count}</button></div>
    ${manage ? `<div class="mg"><button class="ed">编辑</button><button class="tv">${p.visibility === "private" ? "设为公开" : "仅自己可见"}</button><button class="del">删除</button></div>` : ""}
  </article>`;
}

function bindActions(root, s, refresh) {
  root.querySelectorAll(".card[data-id]").forEach(card => {
    const id = +card.dataset.id;
    const on = (sel, fn) => { const el = card.querySelector(sel); if (el) el.onclick = e => { e.stopPropagation(); fn(e); }; };
    const tog = async (table, set) => {
      const has = set.has(id);
      const q = has ? sb.from(table).delete().eq("post_id", id).eq("user_id", me.id) : sb.from(table).insert({ post_id: id, user_id: me.id });
      const { error } = await q; if (error) return toast(error.message); refresh();
    };
    on(".like", () => tog("likes", s.likes));
    on(".fav", () => tog("favorites", s.favs));
    on(".del", async () => {
      if (!confirm("确定删除这条帖子？删除后无法恢复。")) return;
      const { error } = await sb.from("posts").delete().eq("id", id);
      if (error) return toast(error.message);
      toast("已删除"); if (location.hash.startsWith("#/post")) location.hash = "#/community"; else refresh();
    });
    on(".ed", () => { location.hash = "#/edit/" + id; });
    on(".tv", async () => {
      const next = card.dataset.vis === "private" ? "public" : "private";
      const { error } = await sb.from("posts").update({ visibility: next }).eq("id", id);
      if (error) return toast(error.message);
      toast(next === "private" ? "已设为仅自己可见" : "已设为公开"); refresh();
    });
    if (card.classList.contains("fc")) card.onclick = () => { location.hash = "#/post/" + id; };
  });
}

async function viewCommunity() {
  if (!me) return needLogin();
  const tag = new URLSearchParams(location.hash.split("?")[1] || "").get("tag");
  $app.innerHTML = `<div class="card sbar"><div class="row"><input id="q" placeholder="🔍 搜索标题 / 内容 / 公司"><button class="btn" id="s">搜索</button></div>
    ${tag ? `<div class="row" style="margin-top:10px"><span class="muted">当前标签：</span><span class="tag">#${esc(tag)}</span><a href="#/community">清除</a></div>` : `<div class="row" id="hot" style="margin-top:10px;gap:6px"></div>`}</div>
    <div id="list" class="masonry"></div><a class="fab" href="#/new" title="发布">＋</a>`;
  if (!tag) sb.from("tags").select("name").order("use_count", { ascending: false }).limit(15).then(({ data }) => {
    const el = $app.querySelector("#hot"); if (el && data?.length) el.innerHTML = `<span class="muted">热门：</span>` + data.map(t => tagLink(t.name)).join("");
  });
  const load = async () => {
    let q = sb.from("posts").select(SEL).order("created_at", { ascending: false }).limit(60);
    if (tag) q = q.contains("tags", [tag]);
    const kw = $app.querySelector("#q").value.trim().replace(/[,()%]/g, " ");
    if (kw) q = q.or(`title.ilike.%${kw}%,content.ilike.%${kw}%,company.ilike.%${kw}%`);
    const [{ data, error }, s] = await Promise.all([q, userSets()]);
    if (error) return toast(error.message);
    const el = $app.querySelector("#list");
    el.innerHTML = data.map(p => feedCard(p, s)).join("") || "<p class='muted'>还没有内容，来发第一条吧</p>";
    el.classList.toggle("masonry", data.length > 0);
    bindActions(el, s, load);
  };
  $app.querySelector("#s").onclick = load;
  $app.querySelector("#q").onkeydown = e => { if (e.key === "Enter") load(); };
  load();
}

async function viewNew() {
  if (!me) return needLogin();
  const jobs = await getJobs();
  const cats = [...new Set(jobs.companies.map(c => c.category)), "其他"];
  const opts = a => a.map(x => `<option>${esc(x)}</option>`).join("");
  $app.innerHTML = `<div class="card"><h2>发布信息</h2><div class="form" style="margin:0;max-width:none">
    <label class="lb">公司 <span class="muted">（输入关键字自动提示，也可自己填）</span></label>
    <div class="suggest-wrap"><input id="co" autocomplete="off" placeholder="如：字节"><div id="sg" class="suggest" hidden></div></div>
    <div class="row"><select id="cat">${opts(cats)}</select><select id="jt"></select><input id="tm" placeholder="组/部门（选填，如 推荐算法组）"></div>
    <div class="row"><label class="lb">信息来源</label><select id="src">${opts(SOURCES)}</select><label class="lb">可见范围</label><select id="vis"><option value="public">公开（所有受邀同学可见）</option><option value="private">仅自己可见</option></select></div>
    <input id="ti" placeholder="标题（如 后端一面面经 / 薪资 / 部门情况）">
    <textarea id="ct" placeholder="内容"></textarea>
    <label class="lb">自定义标签 <span class="muted">（回车添加，最多 5 个）</span></label>
    <div class="row" id="chips" style="gap:6px"></div>
    <input id="tg" placeholder="如：base杭州、八股、HR面">
    <div class="row" id="hot" style="gap:6px"></div>
    <input id="im" type="file" accept="image/*" multiple>
    <span class="muted">最多 6 张，每张不超过 5MB</span><button class="btn" id="go">发布</button></div></div>`;
  const q = s => $app.querySelector(s);
  const fillJt = () => { const l = jobs.jobTypes[q("#cat").value] || jobs.jobTypes["其他"]; q("#jt").innerHTML = opts(l); };
  q("#cat").onchange = fillJt; fillJt();

  // 公司联想
  const sg = q("#sg");
  q("#co").oninput = () => {
    const v = q("#co").value.trim().toLowerCase();
    const m = v ? jobs.companies.filter(c => matchCompany(c, v)).slice(0, 8) : [];
    sg.hidden = !m.length;
    sg.innerHTML = m.map(c => `<button type="button" data-n="${esc(c.name)}" data-c="${esc(c.category)}">${esc(c.name)} <span class="muted">· ${esc(c.category)}</span></button>`).join("");
  };
  sg.addEventListener("mousedown", e => {
    const b = e.target.closest("button"); if (!b) return; e.preventDefault();
    q("#co").value = b.dataset.n; q("#cat").value = b.dataset.c; fillJt(); sg.hidden = true;
  });
  q("#co").onblur = () => setTimeout(() => (sg.hidden = true), 100);

  // 自定义标签
  const tags = [];
  const drawChips = () => {
    q("#chips").innerHTML = tags.map((t, i) => `<span class="tag">${esc(t)} <a href="#" data-i="${i}">×</a></span>`).join("");
    q("#chips").querySelectorAll("a").forEach(a => a.onclick = e => { e.preventDefault(); tags.splice(+a.dataset.i, 1); drawChips(); });
  };
  const addTag = t => {
    t = t.trim().replace(/^#/, "").slice(0, 20);
    if (!t || tags.includes(t)) return;
    if (tags.length >= 5) return toast("最多 5 个标签");
    tags.push(t); drawChips();
  };
  q("#tg").onkeydown = e => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); addTag(q("#tg").value); q("#tg").value = ""; } };
  sb.from("tags").select("name").order("use_count", { ascending: false }).limit(20).then(({ data }) => {
    const reserved = new Set([...jobs.companies.map(c => c.name), ...cats, ...Object.values(jobs.jobTypes).flat()]);
    const hot = (data || []).map(t => t.name).filter(n => !reserved.has(n)).slice(0, 12);
    if (!hot.length) return;
    q("#hot").innerHTML = `<span class="muted">大家常用：</span>` + hot.map(n => `<a href="#" class="tag" data-t="${esc(n)}">${esc(n)}</a>`).join("");
    q("#hot").querySelectorAll("a").forEach(a => a.onclick = e => { e.preventDefault(); addTag(a.dataset.t); });
  });

  q("#go").onclick = async e => {
    const company = q("#co").value.trim(), title = q("#ti").value.trim(), content = q("#ct").value.trim();
    const category = q("#cat").value, job_type = q("#jt").value, team = q("#tm").value.trim(), source = q("#src").value;
    const files = [...q("#im").files];
    if (!company || !title || !content) return toast("公司、标题、内容必填");
    if (files.length > 6 || files.some(f => f.size > 5 * 1024 * 1024)) return toast("图片超出限制");
    e.target.disabled = true;
    const images = [];
    for (const f of files) {
      const path = `${me.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.${f.name.split(".").pop()}`;
      const { error } = await sb.storage.from("post-images").upload(path, f);
      if (error) { e.target.disabled = false; return toast("上传失败：" + error.message); }
      images.push(sb.storage.from("post-images").getPublicUrl(path).data.publicUrl);
    }
    const allTags = [...new Set([company, category, job_type, team, ...tags].filter(Boolean))];
    const { error } = await sb.from("posts").insert({ user_id: me.id, company, title, content, images, category, job_type, team: team || null, source, tags: allTags, visibility: q("#vis").value });
    if (error) { e.target.disabled = false; return toast(error.message); }
    toast("发布成功"); location.hash = "#/community";
  };
}

async function viewPost(id) {
  if (!me) return needLogin();
  const load = async () => {
    const [{ data: p }, { data: cs }, s] = await Promise.all([
      sb.from("posts").select(SEL).eq("id", id).single(),
      sb.from("comments").select("*, profiles!comments_user_id_fkey(nickname)").eq("post_id", id).order("created_at"), userSets()]);
    if (!p) { $app.innerHTML = "<p>帖子不存在</p>"; return; }
    $app.innerHTML = `<a href="#/community">← 返回</a><div style="height:10px"></div>${postCard(p, s, true)}
      <div class="card"><h3>评论 (${cs.length})</h3>
      ${cs.map(c => `<div class="comment" data-c="${c.id}"><b>${esc(c.profiles?.nickname)}</b> <span class="muted">${fmt(c.created_at)}</span>
        ${me.id === c.user_id || me.is_admin ? `<a href="#" class="dc">删除</a>` : ""}<div class="content">${esc(c.content)}</div></div>`).join("")}
      <div class="row" style="margin-top:10px"><input id="cm" placeholder="写评论…"><button class="btn" id="sd">发送</button></div></div>`;
    bindActions($app, s, load);
    $app.querySelector("#sd").onclick = async () => {
      const content = $app.querySelector("#cm").value.trim(); if (!content) return;
      const { error } = await sb.from("comments").insert({ post_id: id, user_id: me.id, content });
      error ? toast(error.message) : load();
    };
    $app.querySelectorAll(".dc").forEach(a => a.onclick = async e => { e.preventDefault(); await sb.from("comments").delete().eq("id", a.closest(".comment").dataset.c); load(); });
  };
  load();
}

async function viewMe() {
  if (!me) return needLogin();
  const tab = new URLSearchParams(location.hash.split("?")[1] || "").get("tab") || "posts";
  const s = await userSets();
  const next = me.nickname_changed_at ? new Date(+new Date(me.nickname_changed_at) + 30 * 864e5) : null;
  const can = !next || next < new Date();
  let list;
  if (tab === "fav") {
    const { data } = await sb.from("favorites").select(`posts(${SEL})`).eq("user_id", me.id);
    list = (data || []).map(x => x.posts).filter(Boolean);
  } else {
    const { data } = await sb.from("posts").select(SEL).eq("user_id", me.id).order("created_at", { ascending: false });
    list = data || [];
  }
  $app.innerHTML = `<div class="card prof"><div class="avatar big">${esc(me.nickname.slice(0, 1))}</div>
    <div style="flex:1;min-width:200px"><div class="row"><input id="nn" value="${esc(me.nickname)}" maxlength="20" ${can ? "" : "disabled"}><button class="btn sm" id="sn" ${can ? "" : "disabled"}>改昵称</button></div>
    <p class="muted" style="margin:6px 0 0">${can ? "昵称每月只能修改一次。" : "本月已修改过，下次可修改：" + next.toLocaleDateString("zh-CN")}</p></div></div>
    <div class="tabs"><a href="#/me?tab=posts" class="${tab === "posts" ? "on" : ""}">我的帖子</a><a href="#/me?tab=fav" class="${tab === "fav" ? "on" : ""}">我的</a></div>
    <div id="list" class="${list.length ? "masonry" : ""}">${list.map(p => feedCard(p, s, tab === "posts")).join("") || `<p class="muted">${tab === "posts" ? "你还没有发布过帖子" : "暂无收藏"}</p>`}</div>`;
  bindActions($app, s, viewMe);
  $app.querySelector("#sn").onclick = async () => {
    const nickname = $app.querySelector("#nn").value.trim();
    if (!nickname || nickname === me.nickname) return toast("请输入新的昵称");
    if (!confirm("昵称每月只能修改一次，确定修改吗？")) return;
    const { error } = await sb.from("profiles").update({ nickname }).eq("id", me.id);
    if (error) return toast(error.message);
    toast("修改成功"); await loadMe(); viewMe();
  };
}

async function viewEdit(id) {
  if (!me) return needLogin();
  const { data: p } = await sb.from("posts").select("*").eq("id", id).single();
  if (!p || p.user_id !== me.id) { $app.innerHTML = `<div class="card">无权编辑这条帖子</div>`; return; }
  $app.innerHTML = `<div class="card"><h2>编辑帖子</h2><div class="form" style="margin:0;max-width:none">
    <input id="ti" value="${esc(p.title)}"><textarea id="ct" style="min-height:220px">${esc(p.content)}</textarea>
    <div class="row"><label class="lb">信息来源</label><select id="src">${SOURCES.map(x => `<option ${x === p.source ? "selected" : ""}>${x}</option>`).join("")}</select>
    <label class="lb">可见范围</label><select id="vis"><option value="public" ${p.visibility === "public" ? "selected" : ""}>公开</option><option value="private" ${p.visibility === "private" ? "selected" : ""}>仅自己可见</option></select></div>
    <p class="muted">公司、标签和图片暂不支持修改，如需调整请删除后重发。</p>
    <div class="row"><button class="btn" id="sv">保存</button><a class="btn ghost" href="#/me?tab=posts">取消</a></div></div></div>`;
  $app.querySelector("#sv").onclick = async () => {
    const title = $app.querySelector("#ti").value.trim(), content = $app.querySelector("#ct").value.trim();
    if (!title || !content) return toast("标题和内容不能为空");
    const { error } = await sb.from("posts").update({ title, content, source: $app.querySelector("#src").value, visibility: $app.querySelector("#vis").value }).eq("id", id);
    if (error) return toast(error.message);
    toast("已保存"); location.hash = "#/me?tab=posts";
  };
}

async function viewInvites(box) {
  const { data } = await sb.from("invite_codes").select("*").order("created_at", { ascending: false }).limit(100);
  box.innerHTML = `<div class="card"><h3 style="margin-top:0">生成邀请码</h3><div class="row"><input id="n" type="number" value="5" min="1" max="50"><button class="btn" id="g">生成邀请码</button></div>
    <div class="codes" id="new" style="margin-top:10px" hidden></div></div>
    <div class="card"><h3>全部邀请码</h3>${(data || []).map(c => `<div class="comment"><code>${esc(c.code)}</code> ${c.used_by ? `<span class="muted">已使用 ${fmt(c.used_at)}</span>` : `<span class="tag">未使用</span>`}</div>`).join("")}</div>`;
  box.querySelector("#g").onclick = async () => {
    const { data: codes, error } = await sb.rpc("create_invite_codes", { n: +box.querySelector("#n").value });
    if (error) return toast(error.message);
    const el = box.querySelector("#new"); el.hidden = false; el.textContent = codes.join("\n");
  };
}

async function viewUsers(box) {
  const { data, error } = await sb.rpc("admin_list_users");
  if (error) return (box.innerHTML = `<div class="card">加载失败：${esc(error.message)}（是否已运行 migration_v3.sql？）</div>`);
  box.innerHTML = `<p class="muted">共 ${data.length} 位用户。点击“查看帖子”可查看并删除该用户的所有帖子（含仅自己可见的）。</p>` +
    data.map(u => `<div class="card" data-u="${u.id}">
      <div class="row"><b>${esc(u.nickname)}</b>${u.is_admin ? `<span class="tag">管理员</span>` : ""}<span class="muted">${esc(u.email)}</span></div>
      <div class="muted">本科毕业：${esc(u.bachelor_grad || "未填")} · 硕士毕业：${esc(u.master_grad || "无")} · 注册：${new Date(u.created_at).toLocaleDateString("zh-CN")} · 帖子 ${u.post_count} 篇</div>
      <div style="margin-top:8px"><button class="btn ghost sm vp">查看帖子</button></div><div class="ups"></div></div>`).join("");
  box.querySelectorAll(".card[data-u]").forEach(card => {
    card.querySelector(".vp").onclick = async () => {
      const el = card.querySelector(".ups");
      const { data: ps, error: e2 } = await sb.from("posts").select("id,title,company,visibility,created_at").eq("user_id", card.dataset.u).order("created_at", { ascending: false });
      if (e2) return toast(e2.message);
      el.innerHTML = ps.map(p => `<div class="comment" data-p="${p.id}"><a href="#/post/${p.id}">${esc(p.title)}</a> <span class="tag">${esc(p.company)}</span>${p.visibility === "private" ? ` <span class="tag lock">🔒仅自己可见</span>` : ""} <span class="muted">${fmt(p.created_at)}</span> <a href="#" class="dp">删除</a></div>`).join("") || `<p class="muted">没有发过帖子</p>`;
      el.querySelectorAll(".dp").forEach(a => a.onclick = async ev => {
        ev.preventDefault(); if (!confirm("确定删除这条帖子？")) return;
        const { error: e3 } = await sb.from("posts").delete().eq("id", a.closest("[data-p]").dataset.p);
        if (e3) return toast(e3.message); toast("已删除"); a.closest("[data-p]").remove();
      });
    };
  });
}

async function viewAdmin() {
  if (!me?.is_admin) return needLogin();
  $app.innerHTML = `<h2>管理</h2><div class="row" style="margin-bottom:12px"><button class="btn sm" id="t1">用户与帖子</button><button class="btn ghost sm" id="t2">邀请码</button></div><div id="box"></div>`;
  const box = $app.querySelector("#box"), t1 = $app.querySelector("#t1"), t2 = $app.querySelector("#t2");
  const sw = (a) => { t1.className = "btn sm" + (a ? "" : " ghost"); t2.className = "btn sm" + (a ? " ghost" : ""); a ? viewUsers(box) : viewInvites(box); };
  t1.onclick = () => sw(true); t2.onclick = () => sw(false); sw(true);
}

// ---------- 路由 ----------
async function route() {
  const h = location.hash || "#/jobs";
  document.querySelectorAll(".nav nav a").forEach(a => a.classList.toggle("on", h.startsWith("#/" + a.dataset.r)));
  if (h.startsWith("#/jobs")) return viewJobs();
  if (!sb) { $app.innerHTML = `<div class="card"><h3>尚未配置后端</h3><p>请按 README 创建 Supabase 项目，并把 URL 和 anon key 填入 <code>js/config.js</code>。</p></div>`; return; }
  if (h.startsWith("#/login")) return viewLogin();
  if (h.startsWith("#/community")) return viewCommunity();
  if (h.startsWith("#/new")) return viewNew();
  if (h.startsWith("#/post/")) return viewPost(+h.split("/")[2]);
  if (h.startsWith("#/edit/")) return viewEdit(+h.split("/")[2]);
  if (h.startsWith("#/me")) return viewMe();
  if (h.startsWith("#/admin")) return viewAdmin();
  viewJobs();
}
window.addEventListener("hashchange", route);
await loadMe(); route();
