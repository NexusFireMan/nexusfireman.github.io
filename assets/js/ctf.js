import { fetchCtfEntries } from "./ctf-source.js";

const yearEl = document.getElementById("year");
if (yearEl) yearEl.textContent = new Date().getFullYear();

const ctfList = document.getElementById("ctf-page-list");
const platformFilter = document.getElementById("platform-filter");

const createBadge = (text) => {
  const badge = document.createElement("span");
  badge.className = "badge";
  badge.textContent = text;
  return badge;
};

const createCtfCard = (item) => {
  const article = document.createElement("article");
  article.className = "card listing-card";

  const eyebrow = document.createElement("p");
  eyebrow.className = "card-eyebrow";
  eyebrow.textContent = item.platform ?? "CTF";

  const titleEl = document.createElement("h3");
  titleEl.textContent = item.title ?? "Sin titulo";

  const badgeRow = document.createElement("div");
  badgeRow.className = "badge-row";
  [item.platform, item.difficulty, item.year, ...(item.tags || []).slice(0, 1)].filter(Boolean).forEach((value) => {
    badgeRow.appendChild(createBadge(value));
  });

  const descEl = document.createElement("p");
  descEl.className = "card-summary";
  descEl.textContent = item.summary || item.description || "";

  const linkEl = document.createElement("a");
  linkEl.href = `ctf-detail.html?id=${item.id}`;
  linkEl.className = "text-link";
  linkEl.textContent = "Ver detalle";

  article.append(eyebrow, titleEl, badgeRow, descEl, linkEl);
  return article;
};

const renderCtfList = (items) => {
  if (!items.length) {
    ctfList.textContent = "No hay CTFs para este filtro.";
    return;
  }

  const fragment = document.createDocumentFragment();
  items.forEach((item) => fragment.appendChild(createCtfCard(item)));
  ctfList.replaceChildren(fragment);
};

try {
  const ctfItems = await fetchCtfEntries();

  const platforms = [...new Set(ctfItems.map((item) => item.platform))].sort((a, b) => a.localeCompare(b, "es"));
  platforms.forEach((platform) => {
    const option = document.createElement("option");
    option.value = platform;
    option.textContent = platform;
    platformFilter.appendChild(option);
  });

  const applyFilter = () => {
    const selected = platformFilter.value;
    const filtered = selected === "all" ? ctfItems : ctfItems.filter((item) => item.platform === selected);
    renderCtfList(filtered);
  };

  platformFilter.addEventListener("change", applyFilter);
  applyFilter();
} catch (error) {
  ctfList.textContent = `Error cargando CTFs: ${error.message}`;
}
