import {
  extractYear,
  findCuratedEntry,
  loadContentData,
  mergeEntryData,
  normalizeDate,
  normalizeLocalCtfEntry,
  sortByDateDesc,
  toArray
} from "./content-utils.js";

const OWNER = "NexusFireMan";
const REPO = "CTF";
const BRANCH = "main";

const API_TREE = `https://api.github.com/repos/${OWNER}/${REPO}/git/trees/${BRANCH}?recursive=1`;
const API_MARKDOWN = "https://api.github.com/markdown";
const RAW_BASE = `https://raw.githubusercontent.com/${OWNER}/${REPO}/${BRANCH}`;
const CONTENT_FALLBACK = "assets/data/content.json";
const CACHE_KEY = "ctf_tree_cache_v1";
const META_CACHE_KEY = "ctf_meta_cache_v3";
const CACHE_TTL_MS = 60 * 60 * 1000;

const encodePath = (path) => path.split("/").map((part) => encodeURIComponent(part)).join("/");
const encodeId = (path) => encodeURIComponent(path);
const decodeId = (id) => decodeURIComponent(id);

const escapeHtml = (text) => text
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#39;");

const niceName = (filename) => filename
  .replace(/\.md$/i, "")
  .replaceAll("_", " ")
  .replaceAll("-", " ")
  .replace(/\s+/g, " ")
  .trim();

const titleCase = (text) => text
  .split(" ")
  .filter(Boolean)
  .map((word) => word[0].toUpperCase() + word.slice(1))
  .join(" ");

const normalizeMetaKey = (key) => key.toLowerCase().trim().normalize("NFD").replace(/[^a-z0-9]/g, "");

const pickMeta = (meta, ...keys) => {
  for (const key of keys) {
    if (meta[key]) return meta[key];
  }
  return "";
};

const parseFrontMatter = (markdown) => {
  const normalized = markdown.replace(/\r\n/g, "\n").replace(/^\uFEFF/, "");
  const match = normalized.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  if (!match) return { meta: {}, body: normalized };

  const frontMatterBlock = match[1];
  const body = normalized.slice(match[0].length).trimStart();
  const meta = {};

  frontMatterBlock.split("\n").forEach((line) => {
    // Only parse plain "key: value" lines, ignore list items and nested YAML.
    const kv = line.match(/^\s*([A-Za-zÀ-ÿ0-9_ -]+?)\s*:\s*(.+?)\s*$/);
    if (!kv) return;
    if (kv[1].trim().startsWith("-")) return;
    meta[normalizeMetaKey(kv[1])] = kv[2].trim();
  });

  return { meta, body };
};

const renderMarkdownWithGithub = async (markdown) => {
  const response = await fetch(API_MARKDOWN, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      text: markdown,
      mode: "gfm",
      context: `${OWNER}/${REPO}`
    })
  });

  if (!response.ok) throw new Error(`GitHub Markdown API ${response.status}`);
  return response.text();
};

// La API de GitHub Markdown no reescribe las rutas de imagen/enlace
// relativas: quedan relativas a la pagina donde se inyecta el HTML, no al
// repositorio. Las volvemos absolutas contra raw.githubusercontent.com,
// resueltas desde el directorio del propio fichero .md.
const isRelativeUrl = (url) => Boolean(url) && !/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(url);

const resolveRelativeAssets = (html, filePath) => {
  const dir = filePath.includes("/") ? filePath.slice(0, filePath.lastIndexOf("/")) : "";
  const baseUrl = `${RAW_BASE}/${dir ? `${encodePath(dir)}/` : ""}`;

  const doc = new DOMParser().parseFromString(html, "text/html");

  doc.querySelectorAll("img[src]").forEach((img) => {
    const src = img.getAttribute("src");
    if (isRelativeUrl(src)) img.setAttribute("src", new URL(src, baseUrl).toString());
  });

  doc.querySelectorAll("a[href]").forEach((a) => {
    const href = a.getAttribute("href");
    if (isRelativeUrl(href)) a.setAttribute("href", new URL(href, baseUrl).toString());
  });

  return doc.body.innerHTML;
};

const buildEntry = (path) => {
  const parts = path.split("/");
  const platform = parts[0] || "Unknown";
  const file = parts[parts.length - 1];
  const title = titleCase(niceName(file));

  return {
    id: encodeId(path),
    path,
    platform,
    title,
    description: `Writeup en ${platform}.`,
    difficulty: "N/A",
    year: "N/A",
    tag: "Writeup",
    githubUrl: `https://github.com/${OWNER}/${REPO}/blob/${BRANCH}/${encodeURI(path)}`
  };
};

const loadCachedTree = () => {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    if (Date.now() - parsed.savedAt > CACHE_TTL_MS) return null;
    return parsed.tree;
  } catch {
    return null;
  }
};

const saveCachedTree = (tree) => {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), tree }));
  } catch {
    // ignore cache failures
  }
};

const loadMetaCache = () => {
  try {
    const raw = localStorage.getItem(META_CACHE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
};

const saveMetaCache = (cache) => {
  try {
    localStorage.setItem(META_CACHE_KEY, JSON.stringify(cache));
  } catch {
    // ignore cache failures
  }
};

const hasUsableDateMeta = (meta) => {
  if (!meta) return false;
  return Boolean(
    meta.date && String(meta.date).trim() &&
    meta.difficulty && String(meta.difficulty).trim()
  );
};

const getTreeFromGithub = async () => {
  const response = await fetch(API_TREE);
  if (!response.ok) throw new Error(`GitHub API ${response.status}`);

  const data = await response.json();
  const tree = data.tree || [];
  saveCachedTree(tree);
  return tree;
};

const getTree = async () => {
  const cached = loadCachedTree();
  if (cached) return cached;
  return getTreeFromGithub();
};

const entriesFromTree = (tree) => tree
  .filter((entry) => entry.type === "blob")
  .filter((entry) => /\.md$/i.test(entry.path) && entry.path.includes("/"))
  .filter((entry) => !/\/README\.md$/i.test(entry.path))
  .sort((a, b) => a.path.localeCompare(b.path, "es"))
  .map((entry) => ({
    ...buildEntry(entry.path),
    sha: entry.sha || ""
  }));

const getEntryMetaFromMarkdown = (markdown, fallbackPlatform) => {
  const { meta } = parseFrontMatter(markdown);
  const rawDate = normalizeDate(pickMeta(meta, "fecha", "date"));
  return {
    platform: pickMeta(meta, "plataforma", "platform") || fallbackPlatform,
    difficulty: pickMeta(meta, "dificultad", "difficulty") || "N/A",
    year: extractYear(rawDate) || "N/A",
    date: rawDate || "",
    status: pickMeta(meta, "estado", "status"),
    os: pickMeta(meta, "so", "os"),
    vector: pickMeta(meta, "vectorinicial", "vector", "initialvector"),
    tags: toArray(pickMeta(meta, "tecnicas", "techniques")),
    summary: ""
  };
};

const fetchEntryMeta = async (path, fallbackPlatform) => {
  const rawUrl = `${RAW_BASE}/${encodePath(path)}`;
  const response = await fetch(rawUrl);
  if (!response.ok) throw new Error(`Raw fetch ${response.status}`);
  const markdown = await response.text();
  return getEntryMetaFromMarkdown(markdown, fallbackPlatform);
};

const enrichEntriesWithMeta = async (entries) => {
  const metaCache = loadMetaCache();

  const enriched = await Promise.all(entries.map(async (entry) => {
    const cached = metaCache[entry.path];
    if (cached && cached.sha === entry.sha && hasUsableDateMeta(cached.meta)) {
      return { ...entry, ...cached.meta };
    }

    try {
      const meta = await fetchEntryMeta(entry.path, entry.platform);
      metaCache[entry.path] = { sha: entry.sha, meta };
      return { ...entry, ...meta };
    } catch {
      return entry;
    }
  }));

  saveMetaCache(metaCache);

  try {
    const content = await loadContentData();
    const curated = content.ctf || [];
    const merged = enriched.map((entry) => {
      const curatedEntry = findCuratedEntry(curated, entry, normalizeLocalCtfEntry);
      return mergeEntryData(entry, curatedEntry);
    });
    return sortByDateDesc(merged);
  } catch {
    return sortByDateDesc(enriched);
  }
};

const getLocalFallbackEntries = async () => {
  const response = await fetch(CONTENT_FALLBACK);
  if (!response.ok) throw new Error(`Fallback HTTP ${response.status}`);

  const data = await response.json();
  return (data.ctf || []).map((item) => ({
    ...normalizeLocalCtfEntry(item),
    id: encodeId(item.path || item.id || item.title),
    path: item.path || item.id || item.title,
    githubUrl: item.github_url || item.url || ""
  }));
};

export const fetchCtfEntries = async () => {
  try {
    const tree = await getTree();
    const entries = entriesFromTree(tree);
    return enrichEntriesWithMeta(entries);
  } catch {
    return getLocalFallbackEntries();
  }
};

export const fetchCtfMarkdownById = async (id) => {
  const path = decodeId(id);
  const apiUrl = `https://api.github.com/repos/${OWNER}/${REPO}/contents/${encodePath(path)}?ref=${BRANCH}`;

  const response = await fetch(apiUrl);
  if (!response.ok) throw new Error(`GitHub API ${response.status}`);

  const data = await response.json();
  const b64 = (data.content || "").replace(/\n/g, "");
  const bytes = Uint8Array.from(atob(b64), (char) => char.charCodeAt(0));
  const markdown = new TextDecoder("utf-8").decode(bytes);

  const { meta, body } = parseFrontMatter(markdown);
  const content = body || markdown;

  let html;
  try {
    html = resolveRelativeAssets(await renderMarkdownWithGithub(content), path);
  } catch {
    html = `<pre>${escapeHtml(content)}</pre>`;
  }

  const base = {
    path,
    markdown,
    html,
    meta,
    githubUrl: data.html_url || `https://github.com/${OWNER}/${REPO}/blob/${BRANCH}/${encodeURI(path)}`,
    title: pickMeta(meta, "titulo", "title") || titleCase(niceName(path.split("/").pop() || "Writeup")),
    platform: pickMeta(meta, "plataforma", "platform") || path.split("/")[0] || "Unknown",
    status: pickMeta(meta, "estado", "status"),
    os: pickMeta(meta, "so", "os"),
    difficulty: pickMeta(meta, "dificultad", "difficulty"),
    vector: pickMeta(meta, "vectorinicial", "vector", "initialvector"),
    datetime: normalizeDate(pickMeta(meta, "fecha", "date")),
    date: normalizeDate(pickMeta(meta, "fecha", "date")),
    year: extractYear(pickMeta(meta, "fecha", "date")) || "N/A",
    tags: [],
    techniques: []
  };

  try {
    const content = await loadContentData();
    const curatedEntry = findCuratedEntry(content.ctf || [], base, normalizeLocalCtfEntry);
    return mergeEntryData(base, curatedEntry);
  } catch {
    return base;
  }
};
