const CONTENT_URL = "assets/data/content.json";

let contentPromise;

const toText = (value) => String(value ?? "").trim();

export const toArray = (value) => {
  if (Array.isArray(value)) return value.map((item) => toText(item)).filter(Boolean);
  if (value == null) return [];
  const text = toText(value);
  return text ? [text] : [];
};

export const normalizeDate = (value) => {
  const text = toText(value);
  if (!text) return "";

  const isoMatch = text.match(/\b\d{4}-\d{2}-\d{2}\b/);
  if (isoMatch) return isoMatch[0];

  const parsed = Date.parse(text);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString().slice(0, 10);
  return "";
};

export const extractYear = (value) => {
  const normalized = normalizeDate(value);
  if (normalized) return normalized.slice(0, 4);

  const text = toText(value);
  const match = text.match(/\b(19|20)\d{2}\b/);
  return match ? match[0] : "";
};

export const sortByDateDesc = (items) => [...items].sort((left, right) => {
  const leftDate = normalizeDate(left.date);
  const rightDate = normalizeDate(right.date);

  if (leftDate !== rightDate) return rightDate.localeCompare(leftDate);
  return toText(left.title).localeCompare(toText(right.title), "es");
});

export const pickFeaturedOrRecent = (items, count) => {
  const featured = items.filter((item) => item.featured);
  const recent = sortByDateDesc(items).filter((item) => !item.featured);
  return [...featured, ...recent].slice(0, count);
};

const buildLookupKeys = (item) => {
  const keys = new Set();
  const path = toText(item.path);
  const id = toText(item.id);
  const title = toText(item.title).toLowerCase();
  const githubUrl = toText(item.github_url || item.githubUrl || item.url);
  const repoUrl = toText(item.repo_url || item.repoUrl);

  if (path) keys.add(`path:${path}`);
  if (id) keys.add(`id:${id}`);
  if (id) keys.add(`id_decoded:${decodeURIComponent(id)}`);
  if (title) keys.add(`title:${title}`);
  if (githubUrl) keys.add(`url:${githubUrl}`);
  if (repoUrl) keys.add(`repo:${repoUrl}`);

  return [...keys];
};

const normalizeBaseFields = (item) => ({
  id: toText(item.id),
  path: toText(item.path),
  title: toText(item.title),
  summary: toText(item.summary || item.description),
  description: toText(item.description || item.summary),
  featured: Boolean(item.featured),
  tags: toArray(item.tags || item.tag),
  status: toText(item.status),
  date: normalizeDate(item.date || item.datetime || item.year),
  year: extractYear(item.date || item.datetime || item.year),
  github_url: toText(item.github_url || item.githubUrl || item.url),
  demo_url: toText(item.demo_url || item.demoUrl),
  category: toText(item.category),
  stack: toArray(item.stack || item.language),
  techniques: toArray(item.techniques),
  language: toText(item.language)
});

export const normalizeLocalCtfEntry = (item) => {
  const base = normalizeBaseFields(item);
  return {
    ...item,
    ...base,
    platform: toText(item.platform),
    difficulty: toText(item.difficulty),
    status: base.status || toText(item.state),
    vector: toText(item.vector || item.initial_vector),
    os: toText(item.os),
    techniques: base.techniques,
    category: base.category || "Writeup"
  };
};

export const normalizeLocalExploitEntry = (item) => {
  const base = normalizeBaseFields(item);
  return {
    ...item,
    ...base,
    category: base.category || toText(item.target) || "Exploit",
    target: toText(item.target || item.category),
    severity: toText(item.severity),
    cve: toText(item.cve),
    status: base.status || "Published"
  };
};

export const normalizeLocalRepoEntry = (item) => {
  const base = normalizeBaseFields(item);
  return {
    ...item,
    ...base,
    category: base.category || "Project",
    stack: base.stack.length ? base.stack : toArray(item.language),
    status: base.status || "Active"
  };
};

export const loadContentData = async () => {
  if (!contentPromise) {
    contentPromise = fetch(CONTENT_URL).then(async (response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    });
  }

  return contentPromise;
};

export const findCuratedEntry = (items, candidate, normalizer) => {
  const normalized = items.map((item) => normalizer(item));
  const lookup = new Map();

  normalized.forEach((item) => {
    buildLookupKeys(item).forEach((key) => lookup.set(key, item));
  });

  for (const key of buildLookupKeys(candidate)) {
    if (lookup.has(key)) return lookup.get(key);
  }

  return null;
};

export const mergeEntryData = (baseEntry, curatedEntry) => {
  if (!curatedEntry) return { ...baseEntry };

  return {
    ...baseEntry,
    ...curatedEntry,
    id: baseEntry.id || curatedEntry.id,
    path: baseEntry.path || curatedEntry.path,
    title: curatedEntry.title || baseEntry.title,
    description: curatedEntry.description || curatedEntry.summary || baseEntry.description,
    summary: curatedEntry.summary || curatedEntry.description || baseEntry.summary || baseEntry.description,
    githubUrl: curatedEntry.github_url || curatedEntry.githubUrl || baseEntry.githubUrl || baseEntry.url,
    github_url: curatedEntry.github_url || curatedEntry.githubUrl || baseEntry.github_url || baseEntry.githubUrl,
    demo_url: curatedEntry.demo_url || curatedEntry.demoUrl || baseEntry.demo_url,
    tags: curatedEntry.tags?.length ? curatedEntry.tags : toArray(baseEntry.tags || baseEntry.tag),
    stack: curatedEntry.stack?.length ? curatedEntry.stack : toArray(baseEntry.stack || baseEntry.language),
    techniques: curatedEntry.techniques?.length ? curatedEntry.techniques : toArray(baseEntry.techniques),
    featured: Boolean(curatedEntry.featured || baseEntry.featured),
    date: curatedEntry.date || baseEntry.date || baseEntry.datetime || "",
    year: curatedEntry.year || baseEntry.year || extractYear(curatedEntry.date || baseEntry.date),
    category: curatedEntry.category || baseEntry.category,
    platform: curatedEntry.platform || baseEntry.platform,
    difficulty: curatedEntry.difficulty || baseEntry.difficulty,
    status: curatedEntry.status || baseEntry.status,
    language: curatedEntry.language || baseEntry.language,
    severity: curatedEntry.severity || baseEntry.severity,
    target: curatedEntry.target || baseEntry.target,
    cve: curatedEntry.cve || baseEntry.cve
  };
};
