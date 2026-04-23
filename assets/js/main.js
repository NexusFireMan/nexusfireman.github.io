import { fetchCtfEntries } from "./ctf-source.js";
import { fetchExploitEntries } from "./exploit-source.js";
import {
  loadContentData,
  normalizeLocalCtfEntry,
  normalizeLocalExploitEntry,
  normalizeLocalRepoEntry,
  pickFeaturedOrRecent
} from "./content-utils.js";
import { safeExternalUrl } from "./security-utils.js";

const yearEl = document.getElementById("year");
const terminalOutput = document.getElementById("terminal-output");
const heroName = document.getElementById("hero-name");
const heroRole = document.getElementById("hero-role");
const heroSummary = document.getElementById("hero-summary");
const heroStatus = document.getElementById("hero-status");
const heroActions = document.getElementById("hero-actions");
const heroMetrics = document.getElementById("hero-metrics");
const featuredWriteups = document.getElementById("featured-writeups");
const featuredProjects = document.getElementById("featured-projects-grid");
const featuredResearch = document.getElementById("featured-research");
const focusAreaList = document.getElementById("focus-area-list");
const aboutBlurb = document.getElementById("about-blurb");
const repoList = document.getElementById("repo-list");
const footerLinks = document.getElementById("footer-links");

if (yearEl) yearEl.textContent = new Date().getFullYear();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const createLink = (label, href, className = "", external = false) => {
  const link = document.createElement("a");
  link.textContent = label;
  link.className = className;

  if (String(href || "").startsWith("mailto:")) {
    link.href = href;
    return link;
  }

  if (external) {
    const safeUrl = safeExternalUrl(href);
    link.href = safeUrl || "#";
    link.target = "_blank";
    link.rel = "noreferrer";
  } else {
    link.href = href;
  }

  return link;
};

const createBadge = (text) => {
  const badge = document.createElement("span");
  badge.className = "badge";
  badge.textContent = text;
  return badge;
};

const createBadgeRow = (values) => {
  const row = document.createElement("div");
  row.className = "badge-row";

  values.filter(Boolean).forEach((value) => row.appendChild(createBadge(value)));
  return row;
};

const createCard = (item, config) => {
  const article = document.createElement("article");
  article.className = `card feature-card ${config.variant || ""}`.trim();

  const eyebrow = document.createElement("p");
  eyebrow.className = "card-eyebrow";
  eyebrow.textContent = config.eyebrow(item);

  const title = document.createElement("h3");
  title.textContent = item.title || "Untitled";

  const summary = document.createElement("p");
  summary.className = "card-summary";
  summary.textContent = item.summary || item.description || "";

  const badgeRow = createBadgeRow(config.badges(item));
  const footer = document.createElement("div");
  footer.className = "card-footer";
  footer.appendChild(createLink(config.ctaLabel, config.href(item), config.external ? "inline-link" : "text-link", config.external));

  article.append(eyebrow, title);
  if (badgeRow.childElementCount) article.appendChild(badgeRow);
  article.append(summary, footer);

  return article;
};

const renderCards = (target, items, config) => {
  if (!target) return;
  if (!items.length) {
    target.textContent = "No hay contenido disponible todavia.";
    return;
  }

  const fragment = document.createDocumentFragment();
  items.forEach((item) => fragment.appendChild(createCard(item, config)));
  target.replaceChildren(fragment);
};

const renderToolingStrip = (target, repos) => {
  if (!target) return;

  const seen = new Set();
  const values = repos.flatMap((repo) => [
    repo.category,
    repo.language,
    ...(repo.stack || [])
  ]).filter(Boolean).filter((value) => {
    const key = value.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 14);

  const fragment = document.createDocumentFragment();
  values.forEach((value) => {
    const item = document.createElement("span");
    item.className = "tooling-item";
    item.textContent = value;
    fragment.appendChild(item);
  });

  target.replaceChildren(fragment);
};

const typeTerminal = async (profile) => {
  if (!terminalOutput) return;

  const lines = [
    "[+] Loading writeups...",
    "[+] Parsing repositories...",
    "[+] Syncing offensive tooling...",
    "[+] Ready",
    "",
    "$ cat profile.json",
    "{",
    `  "brand": "${profile.brand || "NexusFireMan"}",`,
    `  "name": "${profile.person_name || "Javier Duran Garcia"}",`,
    `  "focus": ["${(profile.focus_areas || ["Offensive Security", "Pentesting", "Writeups", "Automation"]).slice(0, 4).join('", "')}"],`,
    '  "stack": ["Linux", "Python", "Bash", "Docker"],',
    '  "status": "building offensive tooling"',
    "}"
  ];

  terminalOutput.textContent = "";
  for (const line of lines) {
    for (const char of line) {
      terminalOutput.textContent += char;
      await sleep(10);
    }
    terminalOutput.textContent += "\n";
    await sleep(90);
  }
};

const renderHero = (site) => {
  if (heroName) heroName.textContent = site.person_name || "Javier Duran Garcia";
  if (heroRole) heroRole.textContent = site.hero_role || "Offensive Security Specialist";
  if (heroSummary) heroSummary.textContent = site.hero_summary || "";
  if (heroStatus) heroStatus.textContent = site.hero_status || "";
  if (aboutBlurb) {
    aboutBlurb.textContent = `${site.person_name || "Javier Duran Garcia"} desarrolla trabajo ofensivo orientado a evidencia: writeups, tooling, research y automatizacion pensados para recruiters tecnicos y equipos de seguridad.`;
  }

  if (heroActions) {
    heroActions.replaceChildren(
      createLink("Ver Writeups", "ctf.html", "btn btn-primary"),
      createLink("Ver Proyectos", "#featured-projects", "btn btn-secondary"),
      createLink("Ver Portfolio", site.portfolio_url || "https://nexusfireman.github.io/portfolio/", "btn btn-ghost", true)
    );
  }

  if (heroMetrics) {
    const fragment = document.createDocumentFragment();
    (site.hero_metrics || []).forEach((metric) => {
      const item = document.createElement("div");
      item.className = "metric";

      const value = document.createElement("strong");
      value.textContent = metric.value;

      const label = document.createElement("span");
      label.textContent = metric.label;

      item.append(value, label);
      fragment.appendChild(item);
    });
    heroMetrics.replaceChildren(fragment);
  }

  if (focusAreaList) {
    const fragment = document.createDocumentFragment();
    (site.focus_areas || []).forEach((area) => {
      const chip = document.createElement("li");
      chip.className = "focus-chip";
      chip.textContent = area;
      fragment.appendChild(chip);
    });
    focusAreaList.replaceChildren(fragment);
  }

  if (footerLinks) {
    footerLinks.replaceChildren(
      createLink("GitHub", site.github_url || "https://github.com/NexusFireMan", "inline-link", true),
      createLink("LinkedIn", site.linkedin_url || "https://www.linkedin.com/in/javierdurangarcia", "inline-link", true),
      createLink("Portfolio", site.portfolio_url || "https://nexusfireman.github.io/portfolio/", "inline-link", true),
      createLink("Contacto", `mailto:${site.email || "nexusfireman@proton.me"}`, "inline-link", true)
    );
  }
};

const loadData = async () => {
  const content = await loadContentData();
  const site = content.site || {};

  const [remoteCtf, remoteExploits] = await Promise.all([
    fetchCtfEntries().catch(() => (content.ctf || []).map(normalizeLocalCtfEntry)),
    fetchExploitEntries().catch(() => (content.exploits || []).map(normalizeLocalExploitEntry))
  ]);

  const repos = (content.repos || []).map(normalizeLocalRepoEntry);

  renderHero(site);
  await typeTerminal(site);

  renderCards(featuredWriteups, pickFeaturedOrRecent(remoteCtf, 3), {
    variant: "feature-card-writeup",
    ctaLabel: "Abrir writeup",
    href: (item) => `ctf-detail.html?id=${item.id}`,
    external: false,
    eyebrow: (item) => item.platform || "Writeup",
    badges: (item) => [item.platform, item.difficulty, item.year, ...(item.tags || []).slice(0, 1)]
  });

  renderCards(featuredProjects, pickFeaturedOrRecent(repos, 3), {
    variant: "feature-card-project",
    ctaLabel: "Ver proyecto",
    href: (item) => item.demo_url || item.github_url || item.url || "#",
    external: true,
    eyebrow: (item) => item.category || "Project",
    badges: (item) => [item.category, ...(item.stack || []).slice(0, 2), item.status]
  });

  renderCards(featuredResearch, pickFeaturedOrRecent(remoteExploits, 3).slice(0, 2), {
    variant: "feature-card-research",
    ctaLabel: "Ver research",
    href: (item) => `exploit-detail.html?id=${item.id}`,
    external: false,
    eyebrow: (item) => item.category || "Research",
    badges: (item) => [item.cve, item.severity, ...(item.tags || []).slice(0, 1)]
  });

  renderToolingStrip(repoList, repos);
};

loadData().catch((error) => {
  if (featuredWriteups) featuredWriteups.textContent = `Error cargando portada: ${error.message}`;
});
