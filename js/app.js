import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const configured = !SUPABASE_URL.includes("YOUR-PROJECT");
const sb = configured ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;
const $app = document.getElementById("app");
let me = null; // {id, nickname, is_admin}

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const toast = m => { const t = document.getElementById("toast"); t.textContent = m; t.classList.add("show"); setTimeout(() => t.classList.remove("show"), 2500); };
const fmt = d => new Date(d).toLocaleString("zh-CN", { hour12: false });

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
  const res = await fetch("data/jobs.json?t=" + Date.now());
  const d = await res.json();
  const cats = ["全部", ...new Set(d.companies.map(c => c.category))];
  $app.innerHTML = `<h2>秋招信息</h2><p class="muted">${esc(d.note)}（更新于 ${esc(d.updated)}）</p>
    <div class="row card"><input id="q" placeholder="搜索公司"><select id="cat">${cats.map(c => `<option>${c}</option>`).join("")}</select></div>
    <div class="grid" id="list"></div>`;
  const render = () => {
    const q = $app.querySelector("#q").value.trim().toLowerCase(), cat = $app.querySelector("#cat").value;
    $app.querySelector("#list").innerHTML = d.companies
      .filter(c => (cat === "全部" || c.category === cat) && c.name.toLowerCase().includes(q))
      .map(c => `<div class="card"><b>${esc(c.name)}</b><span><span class="tag">${esc(c.category)}</span></span>
        <span class="muted">${esc(c.tip || "")}</span><a href="${esc(c.url)}" target="_blank" rel="noopener">前往官网 →</a></div>`).join("") || "<p class='muted'>无结果</p>";
  };
  $app.querySelector("#q").oninput = render; $app.querySelector("#cat").onchange = render; render();
}

// ---------- 登录注册 ----------
function viewLogin() {
  $app.innerHTML = `<div class="card form"><h2 id="ttl">登录</h2>
    <input id="email" type="email" placeholder="邮箱"><input id="pw" type="password" placeholder="密码（至少6位）">
    <input id="nick" placeholder="昵称" hidden><input id="code" placeholder="一次性邀请码" hidden>
    <button class="btn" id="go">登录</button><a href="#" id="sw">没有账号？用邀请码注册</a></div>`;
  let reg = false; const q = s => $app.querySelector(s);
  q("#sw").onclick = e => { e.preventDefault(); reg = !reg; q("#ttl").textContent = q("#go").textContent = reg ? "注册" : "登录";
    q("#nick").hidden = q("#code").hidden = !reg; q("#sw").textContent = reg ? "已有账号？去登录" : "没有账号？用邀请码注册"; };
  q("#go").onclick = async () => {
    const email = q("#email").value.trim(), password = q("#pw").value;
    let r;
    if (reg) r = await sb.auth.signUp({ email, password, options: { data: { nickname: q("#nick").value.trim(), invite_code: q("#code").value.trim() } } });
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

function postCard(p, s, detail = false) {
  const lk = s.likes.has(p.id), fv = s.favs.has(p.id);
  return `<div class="card" data-id="${p.id}">
    <div class="row"><span class="tag">${esc(p.company)}</span><span class="muted">${esc(p.profiles?.nickname)} · ${fmt(p.created_at)}</span></div>
    <h3 style="margin:8px 0"><a href="#/post/${p.id}">${esc(p.title)}</a></h3>
    <div class="content">${esc(detail ? p.content : p.content.slice(0, 160) + (p.content.length > 160 ? "…" : ""))}</div>
    <div class="imgs">${(p.images || []).map(u => `<img src="${esc(u)}" loading="lazy" onclick="window.open(this.src)">`).join("")}</div>
    <div class="act"><button class="like ${lk ? "on" : ""}">${lk ? "❤️" : "🤍"} ${p.likes[0].count}</button>
      <button class="fav ${fv ? "on" : ""}">${fv ? "⭐" : "☆"} 收藏</button>
      <a href="#/post/${p.id}">💬 ${p.comments[0].count}</a>
      ${me && (me.id === p.user_id || me.is_admin) ? `<button class="del">删除</button>` : ""}</div></div>`;
}

function bindActions(root, s, refresh) {
  root.querySelectorAll(".card[data-id]").forEach(card => {
    const id = +card.dataset.id;
    const tog = async (table, set) => {
      const has = set.has(id);
      const q = has ? sb.from(table).delete().eq("post_id", id).eq("user_id", me.id) : sb.from(table).insert({ post_id: id, user_id: me.id });
      const { error } = await q; if (error) return toast(error.message); refresh();
    };
    card.querySelector(".like").onclick = () => tog("likes", s.likes);
    card.querySelector(".fav").onclick = () => tog("favorites", s.favs);
    const del = card.querySelector(".del");
    if (del) del.onclick = async () => { if (!confirm("确定删除？")) return; await sb.from("posts").delete().eq("id", id); toast("已删除"); if (location.hash.startsWith("#/post")) location.hash = "#/community"; else refresh(); };
  });
}

async function viewCommunity() {
  if (!me) return needLogin();
  let company = "", kw = "";
  $app.innerHTML = `<h2>大厂信息互通</h2>
    <div class="card"><div class="row"><input id="q" placeholder="搜索标题/内容/公司"><button class="btn" id="s">搜索</button><a class="btn ghost" href="#/new">＋ 发布</a></div></div><div id="list"></div>`;
  const load = async () => {
    let q = sb.from("posts").select(SEL).order("created_at", { ascending: false }).limit(50);
    kw = $app.querySelector("#q").value.trim().replace(/[,()%]/g, " ");
    if (kw) q = q.or(`title.ilike.%${kw}%,content.ilike.%${kw}%,company.ilike.%${kw}%`);
    const [{ data, error }, s] = await Promise.all([q, userSets()]);
    if (error) return toast(error.message);
    const el = $app.querySelector("#list");
    el.innerHTML = data.map(p => postCard(p, s)).join("") || "<p class='muted'>还没有内容，来发第一条吧</p>";
    bindActions(el, s, load);
  };
  $app.querySelector("#s").onclick = load; load();
}

async function viewNew() {
  if (!me) return needLogin();
  $app.innerHTML = `<div class="card"><h2>发布信息</h2><div class="form" style="margin:0;max-width:none">
    <input id="co" placeholder="公司（如 字节跳动）"><input id="ti" placeholder="标题（如 后端一面面经 / 薪资 / 部门情况）">
    <textarea id="ct" placeholder="内容"></textarea><input id="im" type="file" accept="image/*" multiple>
    <span class="muted">最多 6 张，每张不超过 5MB</span><button class="btn" id="go">发布</button></div></div>`;
  $app.querySelector("#go").onclick = async e => {
    const company = $app.querySelector("#co").value.trim(), title = $app.querySelector("#ti").value.trim(), content = $app.querySelector("#ct").value.trim();
    const files = [...$app.querySelector("#im").files];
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
    const { error } = await sb.from("posts").insert({ user_id: me.id, company, title, content, images });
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
  const [{ data: fv }, s] = await Promise.all([sb.from("favorites").select(`posts(${SEL})`).eq("user_id", me.id), userSets()]);
  const load = () => viewMe();
  $app.innerHTML = `<h2>我的收藏</h2><div id="list">${(fv || []).map(x => x.posts).filter(Boolean).map(p => postCard(p, s)).join("") || "<p class='muted'>暂无收藏</p>"}</div>`;
  bindActions($app, s, load);
}

async function viewAdmin() {
  if (!me?.is_admin) return needLogin();
  const { data } = await sb.from("invite_codes").select("*").order("created_at", { ascending: false }).limit(100);
  $app.innerHTML = `<h2>邀请码管理</h2><div class="card"><div class="row"><input id="n" type="number" value="5" min="1" max="50"><button class="btn" id="g">生成邀请码</button></div>
    <div class="codes" id="new" style="margin-top:10px" hidden></div></div>
    <div class="card"><h3>全部邀请码</h3>${(data || []).map(c => `<div class="comment"><code>${esc(c.code)}</code> ${c.used_by ? `<span class="muted">已使用 ${fmt(c.used_at)}</span>` : `<span class="tag">未使用</span>`}</div>`).join("")}</div>`;
  $app.querySelector("#g").onclick = async () => {
    const { data: codes, error } = await sb.rpc("create_invite_codes", { n: +$app.querySelector("#n").value });
    if (error) return toast(error.message);
    const el = $app.querySelector("#new"); el.hidden = false; el.textContent = codes.join("\n");
  };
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
  if (h.startsWith("#/me")) return viewMe();
  if (h.startsWith("#/admin")) return viewAdmin();
  viewJobs();
}
window.addEventListener("hashchange", route);
await loadMe(); route();
