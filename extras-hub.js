/* ==================== LITHIUM EXTRAS HUB: PLAYLIST, TOP 20 NEWS, CRICKET & WORLD MAP ==================== */

/* -------------------- 1. PLAYLIST WITH CUSTOM SECTIONS -------------------- */
let playlistState = { sections: ["Study Lectures", "Music & Focus", "Saved Videos"], items: [] };
let activePlaylistSection = "ALL";
let activePlaylistItemId = null;
let activePlaylistBlobUrl = null;
let playlistAutoNext = true;
let playlistShuffle = false;
let playlistLoop = false;

function getPlaylistStorageKey() {
  return typeof userKey === "function" && currentUser ? userKey("playlist_v1") : "lithium_guest_playlist_v1";
}

function loadPlaylistData() {
  try {
    const raw = JSON.parse(localStorage.getItem(getPlaylistStorageKey()) || "null");
    if (raw && Array.isArray(raw.sections) && Array.isArray(raw.items)) {
      playlistState = {
        sections: raw.sections.length ? raw.sections : ["General"],
        items: raw.items
      };
    } else {
      playlistState = {
        sections: ["Study Lectures", "Music & Focus", "Saved Videos"],
        items: []
      };
    }
  } catch {
    playlistState = { sections: ["Study Lectures", "Music & Focus", "Saved Videos"], items: [] };
  }
  updatePlaylistBadges();
}

function savePlaylistData() {
  try {
    localStorage.setItem(getPlaylistStorageKey(), JSON.stringify(playlistState));
  } catch {}
  updatePlaylistBadges();
}

function updatePlaylistBadges() {
  const count = playlistState.items.length;
  ["navPlaylistCountBadge", "homeStatPlaylist"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.textContent = count;
  });
}

function extractYouTubeInfo(urlStr) {
  const s = String(urlStr || "").trim();
  if (!s) return null;
  const listMatch = s.match(/[?&]list=([a-zA-Z0-9_-]+)/);
  const vidMatch =
    s.match(/(?:youtube\.com\/watch\?(?:.*&)?v=|youtu\.be\/|youtube\.com\/embed\/|youtube\.com\/shorts\/|youtube\.com\/live\/)([a-zA-Z0-9_-]{11})/);
  if (vidMatch) return { videoId: vidMatch[1], listId: listMatch ? listMatch[1] : null };
  if (listMatch) return { videoId: null, listId: listMatch[1] };
  return null;
}

function renderPlaylistView() {
  loadPlaylistData();
  const secTabs = document.getElementById("playlistSectionTabs");
  const secSelect = document.getElementById("plItemSection");
  if (!secTabs || !secSelect) return;

  secSelect.innerHTML = playlistState.sections
    .map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`)
    .join("");

  const counts = {};
  playlistState.items.forEach((it) => {
    counts[it.section] = (counts[it.section] || 0) + 1;
  });

  secTabs.innerHTML =
    `<button class="pl-sec-pill ${activePlaylistSection === "ALL" ? "active" : ""}" onclick="selectPlaylistSection('ALL')">All (${playlistState.items.length})</button>` +
    playlistState.sections
      .map(
        (s) =>
          `<button class="pl-sec-pill ${activePlaylistSection === s ? "active" : ""}" onclick="selectPlaylistSection('${escapeHtml(s).replace(/'/g, "\\'")}')">${escapeHtml(s)} (${counts[s] || 0})</button>`
      )
      .join("");

  const autoBtn = document.getElementById("plAutoNextBtn");
  const shufBtn = document.getElementById("plShuffleBtn");
  const loopBtn = document.getElementById("plLoopBtn");
  if (autoBtn) autoBtn.className = `btn btn-sm ${playlistAutoNext ? "btn-save" : "btn-outline"}`;
  if (shufBtn) shufBtn.className = `btn btn-sm ${playlistShuffle ? "btn-amber" : "btn-outline"}`;
  if (loopBtn) loopBtn.className = `btn btn-sm ${playlistLoop ? "btn-primary" : "btn-outline"}`;

  renderPlaylistItems();
}

function selectPlaylistSection(sec) {
  activePlaylistSection = sec;
  renderPlaylistView();
}

function addPlaylistSection() {
  const name = (prompt("Enter new Playlist Section name (e.g., Maths Revision, Punjabi Songs, Podcasts):") || "").trim();
  if (!name) return;
  if (!playlistState.sections.some((s) => s.toLowerCase() === name.toLowerCase())) {
    playlistState.sections.push(name);
    savePlaylistData();
  }
  activePlaylistSection = name;
  renderPlaylistView();
}

function deleteCurrentPlaylistSection() {
  if (activePlaylistSection === "ALL") return alert("Select a specific section first to delete it.");
  if (playlistState.sections.length <= 1) return alert("At least 1 section must remain.");
  const count = playlistState.items.filter((i) => i.section === activePlaylistSection).length;
  if (!confirm(`Delete section "${activePlaylistSection}"${count ? ` and move its ${count} item(s) to "${playlistState.sections.find((s) => s !== activePlaylistSection)}"` : ""}?`)) return;
  const fallback = playlistState.sections.find((s) => s !== activePlaylistSection);
  playlistState.items.forEach((i) => {
    if (i.section === activePlaylistSection) i.section = fallback;
  });
  playlistState.sections = playlistState.sections.filter((s) => s !== activePlaylistSection);
  activePlaylistSection = "ALL";
  savePlaylistData();
  renderPlaylistView();
}

function togglePlaylistForm(force) {
  const box = document.getElementById("plAddFormCard");
  if (!box) return;
  const show = force !== undefined ? force : box.classList.contains("hidden");
  box.classList.toggle("hidden", !show);
  if (show && activePlaylistSection !== "ALL") {
    const sel = document.getElementById("plItemSection");
    if (sel) sel.value = activePlaylistSection;
  }
}

function togglePlaylistSourceFields() {
  const kind = document.getElementById("plItemSourceType")?.value || "url";
  document.getElementById("plUrlFieldWrap")?.classList.toggle("hidden", kind !== "url");
  document.getElementById("plFileFieldWrap")?.classList.toggle("hidden", kind !== "local");
}

async function savePlaylistItem() {
  const titleInput = document.getElementById("plItemTitle");
  const section = document.getElementById("plItemSection")?.value || playlistState.sections[0];
  const sourceType = document.getElementById("plItemSourceType")?.value || "url";
  const notes = (document.getElementById("plItemNotes")?.value || "").trim();
  let title = (titleInput?.value || "").trim();

  if (sourceType === "local") {
    const fileInput = document.getElementById("plLocalFileInput");
    const files = Array.from(fileInput?.files || []);
    if (!files.length) return alert("Choose at least 1 audio or video file from your device.");
    for (const file of files) {
      const mediaId = `plmedia_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const isVideo = file.type.startsWith("video/") || /\.(mp4|webm|mkv|mov)$/i.test(file.name);
      await saveMediaFile(mediaId, { blob: file, mimeType: file.type || (isVideo ? "video/mp4" : "audio/mpeg"), name: file.name });
      playlistState.items.unshift({
        id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        section,
        title: title && files.length === 1 ? title : file.name.replace(/\.[^.]+$/, ""),
        kind: isVideo ? "local-video" : "local-audio",
        mediaId,
        notes,
        addedAt: new Date().toISOString()
      });
    }
    fileInput.value = "";
  } else {
    const url = (document.getElementById("plItemUrl")?.value || "").trim();
    if (!url) return alert("Paste a YouTube link or Audio/Video URL.");
    const yt = extractYouTubeInfo(url);
    const isAudioUrl = /\.(mp3|m4a|aac|ogg|wav|flac)(\?.*)?$/i.test(url);
    const kind = yt ? "youtube" : isAudioUrl ? "audio-url" : "video-url";
    if (!title) title = yt ? "YouTube Video / Lecture" : url.split("/").pop().split("?")[0] || "Media Track";
    playlistState.items.unshift({
      id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      section,
      title,
      kind,
      url,
      yt,
      notes,
      addedAt: new Date().toISOString()
    });
    document.getElementById("plItemUrl").value = "";
  }

  if (titleInput) titleInput.value = "";
  if (document.getElementById("plItemNotes")) document.getElementById("plItemNotes").value = "";
  savePlaylistData();
  togglePlaylistForm(false);
  renderPlaylistView();
}

function getFilteredPlaylistItems() {
  const q = (document.getElementById("plSearchInput")?.value || "").trim().toLowerCase();
  return playlistState.items.filter(
    (it) =>
      (activePlaylistSection === "ALL" || it.section === activePlaylistSection) &&
      (!q || it.title.toLowerCase().includes(q) || (it.notes || "").toLowerCase().includes(q) || it.section.toLowerCase().includes(q))
  );
}

function renderPlaylistItems() {
  const listEl = document.getElementById("playlistItemsList");
  if (!listEl) return;
  const items = getFilteredPlaylistItems();
  if (!items.length) {
    listEl.innerHTML = `<div class="card empty-state">No tracks or videos in this section yet. Tap <strong>+ Add Track / Video</strong> above!</div>`;
    return;
  }

  listEl.innerHTML = items
    .map((it, idx) => {
      const isPlaying = it.id === activePlaylistItemId;
      const badge =
        it.kind === "youtube" ? "YouTube" : it.kind.includes("audio") ? "Audio" : "Video";
      return `
      <div class="pl-item-card ${isPlaying ? "playing" : ""}">
        <div class="pl-item-main" onclick="playPlaylistItem('${it.id}')">
          <div class="pl-play-badge">${isPlaying ? "&#9654; Playing" : `#${idx + 1}`}</div>
          <div style="min-width:0; flex:1;">
            <strong style="display:block; color:var(--edu-navy);">${escapeHtml(it.title)}</strong>
            <div style="font-size:0.78rem; color:var(--muted); display:flex; gap:8px; flex-wrap:wrap; margin-top:2px;">
              <span class="cat-pill" style="margin:0;">${escapeHtml(it.section)}</span>
              <span class="media-type-badge">${badge}</span>
              ${it.notes ? `<span>${escapeHtml(it.notes)}</span>` : ""}
            </div>
          </div>
        </div>
        <div style="display:flex; gap:6px; align-items:center;">
          <button class="btn btn-primary btn-sm" onclick="playPlaylistItem('${it.id}')">${isPlaying ? "Replay" : "&#9654; Play"}</button>
          <button class="btn btn-outline btn-sm" style="color:var(--red);" onclick="deletePlaylistItem('${it.id}')">Delete</button>
        </div>
      </div>`;
    })
    .join("");
}

async function playPlaylistItem(id) {
  const item = playlistState.items.find((i) => i.id === id);
  if (!item) return;
  activePlaylistItemId = id;
  if (activePlaylistBlobUrl) {
    URL.revokeObjectURL(activePlaylistBlobUrl);
    activePlaylistBlobUrl = null;
  }

  const stage = document.getElementById("plPlayerCard");
  const titleEl = document.getElementById("plNowPlayingTitle");
  const metaEl = document.getElementById("plNowPlayingMeta");
  const mount = document.getElementById("plPlayerMount");
  if (!stage || !mount) return;

  stage.classList.remove("hidden");
  titleEl.textContent = item.title;
  metaEl.textContent = `${item.section} • ${item.kind.toUpperCase()}`;
  mount.innerHTML = "";

  if (item.kind === "youtube") {
    const yt = item.yt || extractYouTubeInfo(item.url);
    const embedSrc = yt?.videoId
      ? `https://www.youtube-nocookie.com/embed/${yt.videoId}?autoplay=1&playsinline=1&rel=0${yt.listId ? `&list=${yt.listId}` : ""}`
      : yt?.listId
      ? `https://www.youtube-nocookie.com/embed/videoseries?list=${yt.listId}&autoplay=1`
      : item.url;
    mount.innerHTML = `<div class="pl-video-wrap"><iframe src="${embedSrc}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>`;
  } else if (item.kind === "local-audio" || item.kind === "local-video") {
    const rec = await getMediaFile(item.mediaId);
    if (!rec || (!rec.blob && !rec.dataUrl)) {
      mount.innerHTML = `<div class="auth-error">Media file not found in local storage.</div>`;
      return;
    }
    const src = rec.blob ? (activePlaylistBlobUrl = URL.createObjectURL(rec.blob)) : rec.dataUrl;
    const tag = item.kind === "local-video" ? "video" : "audio";
    mount.innerHTML = `<${tag} id="plNativeMedia" src="${src}" controls autoplay playsinline style="width:100%; max-height:360px; border-radius:8px; background:#000;"></${tag}>`;
    attachNativePlayerListeners();
  } else if (item.kind === "audio-url") {
    mount.innerHTML = `<audio id="plNativeMedia" src="${escapeHtml(item.url)}" controls autoplay style="width:100%;"></audio>`;
    attachNativePlayerListeners();
  } else {
    mount.innerHTML = `<video id="plNativeMedia" src="${escapeHtml(item.url)}" controls autoplay playsinline style="width:100%; max-height:360px; border-radius:8px; background:#000;"></video>`;
    attachNativePlayerListeners();
  }

  renderPlaylistItems();
  stage.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function attachNativePlayerListeners() {
  const media = document.getElementById("plNativeMedia");
  if (!media) return;
  media.loop = playlistLoop;
  media.onended = () => {
    if (!playlistLoop && playlistAutoNext) playNextPlaylistItem();
  };
}

function playNextPlaylistItem(step = 1) {
  const list = getFilteredPlaylistItems();
  if (!list.length) return;
  if (playlistShuffle && list.length > 1) {
    const others = list.filter((i) => i.id !== activePlaylistItemId);
    playPlaylistItem(others[Math.floor(Math.random() * others.length)].id);
    return;
  }
  const idx = list.findIndex((i) => i.id === activePlaylistItemId);
  const nextIdx = idx === -1 ? 0 : (idx + step + list.length) % list.length;
  playPlaylistItem(list[nextIdx].id);
}

function togglePlaylistFlag(flag) {
  if (flag === "auto") playlistAutoNext = !playlistAutoNext;
  if (flag === "shuffle") playlistShuffle = !playlistShuffle;
  if (flag === "loop") {
    playlistLoop = !playlistLoop;
    const m = document.getElementById("plNativeMedia");
    if (m) m.loop = playlistLoop;
  }
  renderPlaylistView();
}

function stopPlaylistPlayer() {
  activePlaylistItemId = null;
  if (activePlaylistBlobUrl) {
    URL.revokeObjectURL(activePlaylistBlobUrl);
    activePlaylistBlobUrl = null;
  }
  const mount = document.getElementById("plPlayerMount");
  if (mount) mount.innerHTML = "";
  document.getElementById("plPlayerCard")?.classList.add("hidden");
  renderPlaylistItems();
}

async function deletePlaylistItem(id) {
  const item = playlistState.items.find((i) => i.id === id);
  if (!item || !confirm(`Delete "${item.title}" from playlist?`)) return;
  if (item.mediaId && typeof deleteMediaFile === "function") await deleteMediaFile(item.mediaId);
  if (activePlaylistItemId === id) stopPlaylistPlayer();
  playlistState.items = playlistState.items.filter((i) => i.id !== id);
  savePlaylistData();
  renderPlaylistView();
}

/* -------------------- 2. DAILY TOP 20 TRENDING NEWS -------------------- */
const NEWS_CACHE_KEY = "lithium_top20_news_cache_v1";
let activeNewsCategory = "top";
let currentNewsArticles = [];

const NEWS_SOURCES = {
  top: {
    okSection: "Top Stories",
    rss: "https://news.google.com/rss?hl=en-IN&gl=IN&ceid=IN:en",
    saurav: "general"
  },
  india: {
    okSection: "India",
    rss: "https://news.google.com/rss/headlines/section/geo/India?hl=en-IN&gl=IN&ceid=IN:en",
    saurav: "general"
  },
  world: {
    okSection: "World",
    rss: "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRGx1YlY4U0FtVnVHZ0pKVGlnQVAB?hl=en-IN&gl=IN&ceid=IN:en",
    saurav: "general"
  },
  business: {
    okSection: "Business",
    rss: "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRGx6TVdZU0FtVnVHZ0pKVGlnQVAB?hl=en-IN&gl=IN&ceid=IN:en",
    saurav: "business"
  },
  tech: {
    okSection: "Technology",
    rss: "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRGRqTVhZU0FtVnVHZ0pKVGlnQVAB?hl=en-IN&gl=IN&ceid=IN:en",
    saurav: "technology"
  },
  science: {
    okSection: "Science",
    rss: "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRFp0Y1RjU0FtVnVHZ0pKVGlnQVAB?hl=en-IN&gl=IN&ceid=IN:en",
    saurav: "science"
  },
  sports: {
    okSection: "Sports",
    rss: "https://news.google.com/rss/topics/CAAqJggKIiBDQkFTRWdvSUwyMHZNRFp1ZEdvU0FtVnVHZ0pKVGlnQVAB?hl=en-IN&gl=IN&ceid=IN:en",
    saurav: "sports"
  }
};

function initNewsView() {
  const cached = getCachedNews(activeNewsCategory);
  if (cached && cached.articles?.length && Date.now() - cached.fetchedAt < 15 * 60 * 1000) {
    currentNewsArticles = cached.articles;
    renderNewsList(cached.sourceLabel, cached.fetchedAt);
    return;
  }
  loadTop20News(activeNewsCategory);
}

function getCachedNews(cat) {
  try {
    const map = JSON.parse(localStorage.getItem(NEWS_CACHE_KEY) || "{}");
    return map[cat] || null;
  } catch {
    return null;
  }
}

function setCachedNews(cat, articles, sourceLabel) {
  try {
    const map = JSON.parse(localStorage.getItem(NEWS_CACHE_KEY) || "{}");
    map[cat] = { articles, sourceLabel, fetchedAt: Date.now() };
    localStorage.setItem(NEWS_CACHE_KEY, JSON.stringify(map));
  } catch {}
}

function selectNewsCategory(cat, btn) {
  activeNewsCategory = cat;
  document.querySelectorAll("#newsCategoryBar .btn").forEach((b) => (b.className = "btn btn-outline btn-sm"));
  if (btn) btn.className = "btn btn-primary btn-sm";
  loadTop20News(cat, true);
}

function cleanNewsText(str) {
  return String(str || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

async function fetchRssViaBridge(rssUrl) {
  // 1. Try rss2json
  try {
    const r = await fetch(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(rssUrl)}`);
    if (r.ok) {
      const d = await r.json();
      if (d.status === "ok" && Array.isArray(d.items) && d.items.length) {
        return d.items.map((it) => ({
          title: cleanNewsText(it.title),
          summary: cleanNewsText(it.description || it.content),
          link: it.link,
          source: it.author || (it.title.includes(" - ") ? it.title.split(" - ").pop() : "News"),
          pubDate: it.pubDate || "",
          image: it.thumbnail || ""
        }));
      }
    }
  } catch {}

  // 2. Fallback: raw RSS XML via allorigins
  const r2 = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(rssUrl)}`);
  if (!r2.ok) throw new Error("RSS fetch failed");
  const xmlText = await r2.text();
  const doc = new DOMParser().parseFromString(xmlText, "text/xml");
  const nodes = Array.from(doc.querySelectorAll("item"));
  return nodes.map((n) => {
    const rawTitle = n.querySelector("title")?.textContent || "";
    const srcEl = n.querySelector("source")?.textContent || (rawTitle.includes(" - ") ? rawTitle.split(" - ").pop() : "Google News");
    return {
      title: cleanNewsText(rawTitle),
      summary: cleanNewsText(n.querySelector("description")?.textContent || ""),
      link: n.querySelector("link")?.textContent || "",
      source: cleanNewsText(srcEl),
      pubDate: n.querySelector("pubDate")?.textContent || "",
      image: ""
    };
  });
}

async function loadTop20News(cat = activeNewsCategory, force = false) {
  const st = document.getElementById("newsStatusLine");
  const listEl = document.getElementById("newsListContainer");
  if (!listEl) return;

  if (!force) {
    const cached = getCachedNews(cat);
    if (cached && cached.articles?.length && Date.now() - cached.fetchedAt < 15 * 60 * 1000) {
      currentNewsArticles = cached.articles;
      renderNewsList(cached.sourceLabel, cached.fetchedAt);
      return;
    }
  }

  if (st) st.textContent = "Fetching today's Top 20 trending headlines...";
  listEl.innerHTML = `<div class="card empty-state">Loading daily Top 20 trending news...</div>`;

  const cfg = NEWS_SOURCES[cat] || NEWS_SOURCES.top;
  let articles = [];
  let sourceLabel = "Live Feed";

  // Source A: Google News RSS (AllOrigins XML gives up to 100 items, rss2json gives 10)
  try {
    const rssItems = await fetchRssViaBridge(cfg.rss);
    if (rssItems.length) {
      articles = rssItems;
      sourceLabel = "Google News India";
    }
  } catch {}

  // Source B: ok.surf CORS Google News API
  if (articles.length < 15) {
    try {
      const res = await fetch("https://ok.surf/api/v1/cors/news-feed");
      if (res.ok) {
        const data = await res.json();
        const sectionItems = data?.[cfg.okSection] || data?.World || Object.values(data || {}).flat();
        if (Array.isArray(sectionItems) && sectionItems.length) {
          const mapped = sectionItems.map((it) => ({
            title: cleanNewsText(it.title),
            summary: "",
            link: it.link,
            source: it.source || "Google News",
            pubDate: "Today",
            image: it.og || ""
          }));
          articles = articles.length ? [...articles, ...mapped] : mapped;
          sourceLabel = articles.length ? "Google News + OkSurf" : "OkSurf Live News";
        }
      }
    } catch {}
  }

  // Source C: saurav.tech NewsAPI
  if (articles.length < 10) {
    try {
      const res = await fetch(`https://saurav.tech/NewsAPI/top-headlines/category/${cfg.saurav}/in.json`);
      if (res.ok) {
        const d = await res.json();
        if (Array.isArray(d.articles) && d.articles.length) {
          const mapped = d.articles.map((a) => ({
            title: cleanNewsText(a.title),
            summary: cleanNewsText(a.description || a.content),
            link: a.url,
            source: a.source?.name || "NewsAPI",
            pubDate: a.publishedAt || "",
            image: a.urlToImage || ""
          }));
          articles = [...articles, ...mapped];
          sourceLabel = "Headlines Feed";
        }
      }
    } catch {}
  }

  // Deduplicate & take Top 20
  const seen = new Set();
  const top20 = [];
  for (const a of articles) {
    const norm = a.title.toLowerCase().slice(0, 65);
    if (!a.title || seen.has(norm)) continue;
    seen.add(norm);
    top20.push(a);
    if (top20.length >= 20) break;
  }

  if (top20.length) {
    currentNewsArticles = top20;
    setCachedNews(cat, top20, sourceLabel);
    renderNewsList(sourceLabel, Date.now());
  } else {
    const cached = getCachedNews(cat);
    if (cached && cached.articles?.length) {
      currentNewsArticles = cached.articles;
      renderNewsList(`${cached.sourceLabel} (Offline Cache)`, cached.fetchedAt);
    } else {
      if (st) st.textContent = "Could not load live news right now.";
      listEl.innerHTML = `<div class="card empty-state">Unable to fetch news. Check internet connection and tap <strong>Refresh</strong>.</div>`;
    }
  }
}

function renderNewsList(sourceLabel = "Live", fetchedAt = Date.now()) {
  const st = document.getElementById("newsStatusLine");
  const listEl = document.getElementById("newsListContainer");
  const q = (document.getElementById("newsSearchInput")?.value || "").trim().toLowerCase();
  const filtered = currentNewsArticles.filter(
    (a) => !q || a.title.toLowerCase().includes(q) || (a.source || "").toLowerCase().includes(q) || (a.summary || "").toLowerCase().includes(q)
  );
  if (st) {
    st.textContent = `Showing Top ${filtered.length} Trending Stories • ${sourceLabel} • Updated ${new Date(fetchedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
  }
  if (!filtered.length) {
    listEl.innerHTML = `<div class="card empty-state">No matching headlines found.</div>`;
    return;
  }

  listEl.innerHTML = filtered
    .map((a, idx) => {
      const rank = currentNewsArticles.indexOf(a) + 1;
      const dateStr = a.pubDate && a.pubDate !== "Today" ? formatDateSafe(a.pubDate) : "Trending Today";
      return `
      <div class="news-card">
        <div class="news-rank">#${rank}</div>
        <div style="flex:1; min-width:0;">
          <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin-bottom:5px;">
            <span class="cat-pill" style="margin:0;">${escapeHtml(a.source || "Trending")}</span>
            <span style="font-size:0.76rem; color:var(--muted);">${escapeHtml(dateStr)}</span>
          </div>
          <h3 style="font-size:1rem; color:var(--edu-navy); margin-bottom:6px; line-height:1.4;">${escapeHtml(a.title)}</h3>
          ${a.summary && a.summary !== a.title ? `<p style="font-size:0.86rem; color:#334155; margin-bottom:10px;">${escapeHtml(a.summary.slice(0, 220))}${a.summary.length > 220 ? "..." : ""}</p>` : ""}
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            ${a.link ? `<a href="${escapeHtml(a.link)}" target="_blank" rel="noopener" class="btn btn-primary btn-sm" style="text-decoration:none;">Read Full Story &#8599;</a>` : ""}
            <button class="btn btn-amber btn-sm" onclick="saveNewsToImportantGk(${idx})">&#11088; Save to GK</button>
          </div>
        </div>
        ${a.image ? `<img src="${escapeHtml(a.image)}" alt="" class="news-thumb" onerror="this.style.display='none'" />` : ""}
      </div>`;
    })
    .join("");
}

function formatDateSafe(d) {
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? String(d) : dt.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

function saveNewsToImportantGk(filteredIdx) {
  const q = (document.getElementById("newsSearchInput")?.value || "").trim().toLowerCase();
  const filtered = currentNewsArticles.filter(
    (a) => !q || a.title.toLowerCase().includes(q) || (a.source || "").toLowerCase().includes(q) || (a.summary || "").toLowerCase().includes(q)
  );
  const item = filtered[filteredIdx];
  if (!item || typeof importantQs === "undefined") return;
  if (importantQs.some((iq) => iq.text.trim() === item.title.trim())) return alert("Already saved in Important Questions (GS / GK)!");
  importantQs.unshift({
    id: `imp_${Date.now()}`,
    subject: "GS / GK",
    type: "note",
    tag: `Current Affairs • ${item.source || "News"}`,
    text: item.title,
    directAnswer: item.source || "Current Affairs",
    explanation: item.summary || item.link || "",
    savedAt: new Date().toISOString()
  });
  if (typeof saveImportantStorage === "function") saveImportantStorage();
  alert("Saved to Important Questions (GS / GK)!");
}

/* -------------------- 3. LIVE CRICKET SCORES (CRICBUZZ STYLE) -------------------- */
const CRICAPI_KEY_STORAGE = "lithium_cricapi_key_v1";
let cricketTimer = null;
let cricketAutoRefresh = true;
let cricketModeTab = "live";
let currentCricketMatches = [];
let currentCricketNews = [];

function getCricApiKey() {
  try { return (localStorage.getItem(CRICAPI_KEY_STORAGE) || "").trim(); } catch { return ""; }
}

function initCricketView() {
  const inp = document.getElementById("cricApiKeyInput");
  if (inp) inp.value = getCricApiKey();
  refreshCricketData();
  startCricketAutoTimer();
}

function pauseCricketAutoRefresh() {
  clearInterval(cricketTimer);
  cricketTimer = null;
}

function startCricketAutoTimer() {
  clearInterval(cricketTimer);
  if (cricketAutoRefresh) {
    cricketTimer = setInterval(() => {
      if (!document.getElementById("view-cricket")?.classList.contains("hidden")) {
        refreshCricketData(true);
      }
    }, 30000);
  }
}

function toggleCricketAutoRefresh() {
  cricketAutoRefresh = !cricketAutoRefresh;
  const btn = document.getElementById("cricketAutoBtn");
  if (btn) {
    btn.className = `btn btn-sm ${cricketAutoRefresh ? "btn-save" : "btn-outline"}`;
    btn.textContent = cricketAutoRefresh ? "Auto-Refresh: ON (30s)" : "Auto-Refresh: OFF";
  }
  startCricketAutoTimer();
}

function toggleCricApiSettings() {
  document.getElementById("cricApiSettingsBox")?.classList.toggle("hidden");
}

function saveCricApiKey() {
  const key = (document.getElementById("cricApiKeyInput")?.value || "").trim();
  if (key) localStorage.setItem(CRICAPI_KEY_STORAGE, key);
  else localStorage.removeItem(CRICAPI_KEY_STORAGE);
  toggleCricApiSettings();
  refreshCricketData();
}

function switchCricketTab(tab, btn) {
  cricketModeTab = tab;
  document.querySelectorAll("#cricketSubTabs .btn").forEach((b) => (b.className = "btn btn-outline btn-sm"));
  if (btn) btn.className = "btn btn-primary btn-sm";
  if (tab === "news" && !currentCricketNews.length) refreshCricketData();
  else renderCricketContent();
}

function parseRssScoreLine(rawText) {
  // ESPNCricinfo live RSS format typically: "IND 245/3 * v AUS 210" or "Team A 180/4 (18.2 ov) vs Team B"
  const clean = cleanNewsText(rawText);
  const vsParts = clean.split(/\s+v(?:s)?\.?\s+/i);
  if (vsParts.length >= 2) {
    return { team1: vsParts[0].trim(), team2: vsParts.slice(1).join(" vs ").trim(), isLive: /\*/.test(clean) || /ov|trail|lead|need/i.test(clean) };
  }
  return { team1: clean, team2: "", isLive: /\*/.test(clean) };
}

async function refreshCricketData(silent = false) {
  const st = document.getElementById("cricketStatusLine");
  const container = document.getElementById("cricketContentContainer");
  if (!silent && st) st.textContent = "Updating live cricket scores...";

  if (cricketModeTab === "news") {
    try {
      const newsItems = await fetchRssViaBridge("https://www.espncricinfo.com/rss/content/story/feeds/0.xml");
      currentCricketNews = newsItems.slice(0, 15);
      renderCricketContent();
      if (st) st.textContent = `Cricket News updated at ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
      return;
    } catch (err) {
      if (st) st.textContent = "Could not load cricket news: " + err.message;
      return;
    }
  }

  const cricKey = getCricApiKey();
  let matches = [];
  let sourceUsed = "";

  // 1. Rich CricAPI (CricketData.org) if user added free key
  if (cricKey) {
    try {
      const res = await fetch(`https://api.cricapi.com/v1/currentMatches?apikey=${encodeURIComponent(cricKey)}&offset=0`);
      const d = await res.json();
      if (d.status === "success" && Array.isArray(d.data)) {
        matches = d.data.map((m) => {
          const teams = m.teams || ["Team 1", "Team 2"];
          const scores = Array.isArray(m.score) ? m.score : [];
          const t1Score = scores.filter((s) => (s.inning || "").toLowerCase().includes(teams[0].toLowerCase())).map((s) => `${s.r}/${s.w} (${s.o} ov)`).join(" & ") || (scores[0] ? `${scores[0].r}/${scores[0].w} (${scores[0].o} ov)` : "");
          const t2Score = scores.filter((s) => (s.inning || "").toLowerCase().includes(teams[1].toLowerCase())).map((s) => `${s.r}/${s.w} (${s.o} ov)`).join(" & ") || (scores[1] ? `${scores[1].r}/${scores[1].w} (${scores[1].o} ov)` : "");
          return {
            title: m.name || `${teams[0]} vs ${teams[1]}`,
            team1: teams[0],
            score1: t1Score,
            team2: teams[1],
            score2: t2Score,
            status: m.status || "Live",
            venue: m.venue || "",
            format: (m.matchType || "").toUpperCase(),
            isLive: !m.matchEnded && m.matchStarted,
            link: ""
          };
        });
        sourceUsed = "CricAPI Live Scorecard";
      }
    } catch {}
  }

  // 2. Zero-Key Live Feed: ESPNCricinfo Live Scores RSS (allorigins raw XML first for true real-time, then rss2json)
  if (!matches.length) {
    const rssUrl = `https://static.cricinfo.com/rss/livescores.xml?_=${Date.now()}`;
    try {
      const r = await fetch(`https://api.allorigins.win/raw?url=${encodeURIComponent(rssUrl)}`);
      if (r.ok) {
        const xml = await r.text();
        const doc = new DOMParser().parseFromString(xml, "text/xml");
        const items = Array.from(doc.querySelectorAll("item"));
        if (items.length) {
          matches = items.map((it) => {
            const title = cleanNewsText(it.querySelector("title")?.textContent || "");
            const desc = cleanNewsText(it.querySelector("description")?.textContent || "");
            const link = it.querySelector("link")?.textContent || "";
            const parsed = parseRssScoreLine(desc || title);
            return {
              title,
              team1: parsed.team1,
              score1: "",
              team2: parsed.team2,
              score2: "",
              status: desc && desc !== title ? desc : "Live Score Update",
              venue: "ESPNCricinfo Live Feed",
              format: /T20|IPL|BBL|PSL/i.test(title) ? "T20" : /ODI/i.test(title) ? "ODI" : "CRICKET",
              isLive: parsed.isLive,
              link
            };
          });
          sourceUsed = "Live RSS Scoreboard";
        }
      }
    } catch {}
  }

  if (!matches.length) {
    try {
      const r2 = await fetch(`https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent("https://static.cricinfo.com/rss/livescores.xml")}`);
      if (r2.ok) {
        const d2 = await r2.json();
        if (d2.status === "ok" && Array.isArray(d2.items)) {
          matches = d2.items.map((it) => {
            const parsed = parseRssScoreLine(it.description || it.title);
            return {
              title: cleanNewsText(it.title),
              team1: parsed.team1,
              score1: "",
              team2: parsed.team2,
              score2: "",
              status: cleanNewsText(it.description || it.title),
              venue: "ESPNCricinfo Live Feed",
              format: "CRICKET",
              isLive: parsed.isLive,
              link: it.link || ""
            };
          });
          sourceUsed = "Live RSS Scoreboard";
        }
      }
    } catch {}
  }

  currentCricketMatches = matches;
  renderCricketContent();
  if (st) {
    st.textContent = matches.length
      ? `${sourceUsed} • ${matches.length} Matches • Updated ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`
      : "No live matches returned right now. Tap Refresh or add a free CricketData.org key for full schedule.";
  }
  if (!matches.length && container) {
    container.innerHTML = `<div class="card empty-state">No active match feed loaded right now. Tap <strong>Refresh Scores</strong> or check your connection.</div>`;
  }
}

function renderCricketContent() {
  const container = document.getElementById("cricketContentContainer");
  if (!container) return;
  const q = (document.getElementById("cricketSearchInput")?.value || "").trim().toLowerCase();

  if (cricketModeTab === "news") {
    const items = currentCricketNews.filter((n) => !q || n.title.toLowerCase().includes(q));
    container.innerHTML = !items.length
      ? `<div class="card empty-state">No cricket news found.</div>`
      : items
          .map(
            (n) => `
          <div class="card" style="margin-bottom:12px; padding:14px;">
            <strong style="display:block; color:var(--edu-navy); margin-bottom:4px;">${escapeHtml(n.title)}</strong>
            ${n.summary ? `<p style="font-size:0.86rem; color:var(--muted); margin-bottom:8px;">${escapeHtml(n.summary.slice(0, 180))}...</p>` : ""}
            ${n.link ? `<a href="${escapeHtml(n.link)}" target="_blank" rel="noopener" class="btn btn-teal btn-sm" style="text-decoration:none;">Read Match Report &#8599;</a>` : ""}
          </div>`
          )
          .join("");
    return;
  }

  let list = currentCricketMatches.filter(
    (m) => !q || m.title.toLowerCase().includes(q) || m.team1.toLowerCase().includes(q) || m.team2.toLowerCase().includes(q) || m.status.toLowerCase().includes(q)
  );
  if (cricketModeTab === "live") {
    const liveOnly = list.filter((m) => m.isLive);
    if (liveOnly.length) list = liveOnly;
  }

  if (!list.length) {
    container.innerHTML = `<div class="card empty-state">No matching cricket matches right now.</div>`;
    return;
  }

  container.innerHTML = `<div class="cric-grid">${list
    .map(
      (m) => `
    <div class="cric-card">
      <div class="cric-card-top">
        <span class="cric-format-tag">${escapeHtml(m.format || "MATCH")}</span>
        ${m.isLive ? `<span class="cric-live-pill"><span class="live-dot"></span> LIVE</span>` : `<span class="cat-pill" style="margin:0;">RECENT / INFO</span>`}
      </div>
      <div class="cric-title">${escapeHtml(m.title)}</div>
      <div class="cric-teams">
        <div class="cric-team-row">
          <span>${escapeHtml(m.team1)}</span>
          ${m.score1 ? `<strong>${escapeHtml(m.score1)}</strong>` : ""}
        </div>
        ${
          m.team2
            ? `<div class="cric-team-row">
                <span>${escapeHtml(m.team2)}</span>
                ${m.score2 ? `<strong>${escapeHtml(m.score2)}</strong>` : ""}
              </div>`
            : ""
        }
      </div>
      <div class="cric-status">${escapeHtml(m.status)}</div>
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:10px; font-size:0.78rem; color:var(--muted);">
        <span>${escapeHtml(m.venue)}</span>
        ${m.link ? `<a href="${escapeHtml(m.link)}" target="_blank" rel="noopener" class="btn btn-teal btn-sm" style="text-decoration:none;">Full Scorecard &#8599;</a>` : ""}
      </div>
    </div>`
    )
    .join("")}</div>`;
}

/* -------------------- 4. LIVE LOCATION TRACKING + FULL WORLD MAP -------------------- */
let worldMap = null;
let mapTileLayers = {};
let activeTileLayerKey = "street";
let gpsWatchId = null;
let userMarker = null;
let userAccuracyCircle = null;
let trailPolyline = null;
let searchPinMarker = null;
let trailCoords = [];
let totalDistanceMeters = 0;
let followUserGps = true;
let lastKnownCoords = null;
let savedMapPins = [];

function getMapPinsKey() {
  return typeof userKey === "function" && currentUser ? userKey("map_pins_v1") : "lithium_guest_map_pins_v1";
}

function loadMapPins() {
  try { savedMapPins = JSON.parse(localStorage.getItem(getMapPinsKey()) || "[]"); } catch { savedMapPins = []; }
  renderSavedMapPins();
}

function saveMapPins() {
  try { localStorage.setItem(getMapPinsKey(), JSON.stringify(savedMapPins)); } catch {}
  renderSavedMapPins();
}

function initMapView() {
  loadMapPins();
  if (typeof L === "undefined") {
    const st = document.getElementById("mapStatusBadge");
    if (st) st.textContent = "Map library loading... ensure you have internet access.";
    return;
  }

  if (!worldMap) {
    worldMap = L.map("lithiumWorldMap", { zoomControl: true, worldCopyJump: true }).setView([22.5937, 78.9629], 5);

    mapTileLayers = {
      street: L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "&copy; OpenStreetMap"
      }),
      satellite: L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
        maxZoom: 19,
        attribution: "&copy; Esri World Imagery"
      }),
      dark: L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
        maxZoom: 19,
        attribution: "&copy; CartoDB"
      })
    };

    mapTileLayers.street.addTo(worldMap);

    worldMap.on("dragstart", () => {
      if (gpsWatchId !== null) followUserGps = false;
    });
  }

  setTimeout(() => {
    if (worldMap) worldMap.invalidateSize();
  }, 180);
}

function switchMapLayer(layerKey, btn) {
  if (!worldMap || !mapTileLayers[layerKey]) return;
  Object.values(mapTileLayers).forEach((lyr) => {
    if (worldMap.hasLayer(lyr)) worldMap.removeLayer(lyr);
  });
  mapTileLayers[layerKey].addTo(worldMap);
  activeTileLayerKey = layerKey;
  document.querySelectorAll("#mapLayerBtns .btn").forEach((b) => (b.className = "btn btn-outline btn-sm"));
  if (btn) btn.className = "btn btn-primary btn-sm";
}

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1), dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function startLiveGpsTracking() {
  if (!navigator.geolocation) return alert("GPS / Geolocation is not supported by this browser.");
  initMapView();
  if (gpsWatchId !== null) {
    followUserGps = true;
    if (lastKnownCoords && worldMap) worldMap.setView([lastKnownCoords.lat, lastKnownCoords.lng], Math.max(16, worldMap.getZoom()));
    return;
  }

  const st = document.getElementById("mapStatusBadge");
  if (st) st.textContent = "Requesting GPS signal...";
  followUserGps = true;

  gpsWatchId = navigator.geolocation.watchPosition(
    (pos) => {
      const { latitude: lat, longitude: lng, accuracy, speed, altitude } = pos.coords;
      const nowPt = [lat, lng];

      if (lastKnownCoords) {
        const dist = haversineMeters(lastKnownCoords.lat, lastKnownCoords.lng, lat, lng);
        if (dist >= 2 && dist < 5000) totalDistanceMeters += dist;
      }
      lastKnownCoords = { lat, lng, accuracy, speed, altitude };
      trailCoords.push(nowPt);

      if (!userMarker) {
        const blueIcon = L.divIcon({ className: "gps-pulse-marker", iconSize: [18, 18], iconAnchor: [9, 9] });
        userMarker = L.marker(nowPt, { icon: blueIcon }).addTo(worldMap).bindPopup("<strong>You are here</strong>");
        userAccuracyCircle = L.circle(nowPt, { radius: accuracy || 20, color: "#2563eb", fillColor: "#38bdf8", fillOpacity: 0.18, weight: 1.5 }).addTo(worldMap);
        trailPolyline = L.polyline(trailCoords, { color: "#2563eb", weight: 4, opacity: 0.85 }).addTo(worldMap);
        worldMap.setView(nowPt, 16);
      } else {
        userMarker.setLatLng(nowPt);
        userAccuracyCircle.setLatLng(nowPt).setRadius(accuracy || 20);
        trailPolyline.setLatLngs(trailCoords);
        if (followUserGps) worldMap.panTo(nowPt, { animate: true });
      }

      if (st) st.textContent = `GPS Live • ±${Math.round(accuracy || 0)}m accuracy`;
      document.getElementById("mapTrackStartBtn")?.classList.add("hidden");
      document.getElementById("mapTrackStopBtn")?.classList.remove("hidden");
      updateTelemetryReadout();
    },
    (err) => {
      if (st) st.textContent = `GPS Error: ${err.message}. Turn on Location/GPS and allow permission.`;
      stopLiveGpsTracking();
    },
    { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 }
  );
}

function stopLiveGpsTracking() {
  if (gpsWatchId !== null) {
    navigator.geolocation.clearWatch(gpsWatchId);
    gpsWatchId = null;
  }
  document.getElementById("mapTrackStartBtn")?.classList.remove("hidden");
  document.getElementById("mapTrackStopBtn")?.classList.add("hidden");
  const st = document.getElementById("mapStatusBadge");
  if (st && !st.textContent.startsWith("GPS Error")) st.textContent = "GPS Tracking Paused";
}

function recenterOnMyLocation() {
  if (!lastKnownCoords) { startLiveGpsTracking(); return; }
  followUserGps = true;
  if (worldMap) worldMap.setView([lastKnownCoords.lat, lastKnownCoords.lng], 16);
}

function clearMapTrail() {
  trailCoords = lastKnownCoords ? [[lastKnownCoords.lat, lastKnownCoords.lng]] : [];
  totalDistanceMeters = 0;
  if (trailPolyline) trailPolyline.setLatLngs(trailCoords);
  updateTelemetryReadout();
}

function updateTelemetryReadout() {
  const cEl = document.getElementById("mapTelemetryCoords");
  const dEl = document.getElementById("mapTelemetryDist");
  const sEl = document.getElementById("mapTelemetrySpeed");
  if (cEl && lastKnownCoords) cEl.textContent = `${lastKnownCoords.lat.toFixed(5)}, ${lastKnownCoords.lng.toFixed(5)}`;
  if (dEl) dEl.textContent = totalDistanceMeters >= 1000 ? `${(totalDistanceMeters / 1000).toFixed(2)} km` : `${Math.round(totalDistanceMeters)} m`;
  if (sEl) sEl.textContent = lastKnownCoords?.speed != null ? `${(lastKnownCoords.speed * 3.6).toFixed(1)} km/h` : "0.0 km/h";
}

async function searchWorldPlace() {
  const q = (document.getElementById("mapSearchInput")?.value || "").trim();
  const resBox = document.getElementById("mapSearchResults");
  if (!q || !resBox) return;
  resBox.classList.remove("hidden");
  resBox.innerHTML = `<div style="padding:8px; font-size:0.84rem; color:var(--muted);">Searching worldwide...</div>`;
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(q)}`);
    const places = await r.json();
    if (!places.length) {
      resBox.innerHTML = `<div style="padding:8px; font-size:0.84rem; color:var(--muted);">No places found for "${escapeHtml(q)}".</div>`;
      return;
    }
    resBox.innerHTML = places
      .map(
        (p) => `
      <button class="map-search-item" onclick="focusMapPlace(${p.lat}, ${p.lon}, '${escapeHtml(p.display_name).replace(/'/g, "\\'")}')">
        &#128205; ${escapeHtml(p.display_name)}
      </button>`
      )
      .join("");
  } catch (err) {
    resBox.innerHTML = `<div style="padding:8px; font-size:0.84rem; color:var(--red);">Search error: ${escapeHtml(err.message)}</div>`;
  }
}

function focusMapPlace(lat, lon, label) {
  initMapView();
  followUserGps = false;
  document.getElementById("mapSearchResults")?.classList.add("hidden");
  if (searchPinMarker) worldMap.removeLayer(searchPinMarker);
  searchPinMarker = L.marker([lat, lon]).addTo(worldMap).bindPopup(`<strong>${escapeHtml(label)}</strong><br><small>${Number(lat).toFixed(5)}, ${Number(lon).toFixed(5)}</small>`).openPopup();
  worldMap.setView([lat, lon], 14);
}

function saveCurrentMapPin() {
  const target = lastKnownCoords || (worldMap ? { lat: worldMap.getCenter().lat, lng: worldMap.getCenter().lng } : null);
  if (!target) return alert("Start GPS or pan the map first.");
  const label = (prompt("Name this location pin (e.g., SSC Exam Center, Home, Library):", "My Saved Spot") || "").trim();
  if (!label) return;
  savedMapPins.unshift({ id: `pin_${Date.now()}`, label, lat: target.lat, lng: target.lng, savedAt: new Date().toISOString() });
  saveMapPins();
}

function renderSavedMapPins() {
  const el = document.getElementById("mapSavedPinsList");
  if (!el) return;
  if (!savedMapPins.length) {
    el.innerHTML = `<span style="font-size:0.82rem; color:var(--muted);">No saved pins yet.</span>`;
    return;
  }
  el.innerHTML = savedMapPins
    .map(
      (p) => `
    <div class="map-pin-chip">
      <button type="button" class="btn btn-outline btn-sm" onclick="focusMapPlace(${p.lat}, ${p.lng}, '${escapeHtml(p.label).replace(/'/g, "\\'")}')">&#128205; ${escapeHtml(p.label)}</button>
      <button type="button" class="btn btn-outline btn-sm" style="color:var(--red); padding:4px 7px;" onclick="deleteMapPin('${p.id}')">&#10005;</button>
    </div>`
    )
    .join("");
}

function deleteMapPin(id) {
  savedMapPins = savedMapPins.filter((p) => p.id !== id);
  saveMapPins();
}

function copyCurrentCoords() {
  if (!lastKnownCoords) return alert("Start GPS Live Tracking first to get your exact coordinates.");
  const txt = `${lastKnownCoords.lat.toFixed(6)}, ${lastKnownCoords.lng.toFixed(6)}`;
  if (typeof copyTextToClipboardSafe === "function") copyTextToClipboardSafe(txt, null);
  else navigator.clipboard?.writeText(txt).catch(() => {});
  alert(`Copied live coordinates: ${txt}`);
}

function cleanupExtrasOnLogout() {
  stopPlaylistPlayer();
  pauseCricketAutoRefresh();
  stopLiveGpsTracking();
}
