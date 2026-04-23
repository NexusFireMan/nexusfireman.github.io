import { fetchCtfMarkdownById } from "./ctf-source.js";
import { escapeHtml, safeExternalUrl } from "./security-utils.js";

const yearEl = document.getElementById("year");
if (yearEl) yearEl.textContent = new Date().getFullYear();

const detailEl = document.getElementById("ctf-detail");
const params = new URLSearchParams(window.location.search);
const ctfId = params.get("id");

const updateHead = (title, description) => {
  document.title = title;

  const descriptionEl = document.querySelector('meta[name="description"]');
  if (descriptionEl) descriptionEl.setAttribute("content", description);

  const canonicalEl = document.querySelector('link[rel="canonical"]');
  if (canonicalEl) canonicalEl.setAttribute("href", window.location.href);
};

const renderMissing = (message) => {
  detailEl.innerHTML = `
    <div class="empty-state">
      <h2>Writeup no encontrado</h2>
      <p class="meta">${escapeHtml(message)}</p>
    </div>
  `;
};

const fallbackLocalDetail = async (id) => {
  const response = await fetch("assets/data/content.json");
  if (!response.ok) throw new Error(`Fallback HTTP ${response.status}`);

  const data = await response.json();
  const decodedId = decodeURIComponent(id);
  const item = (data.ctf || []).find((entry) => {
    const candidate = entry.path || entry.id || entry.title;
    return candidate === decodedId || encodeURIComponent(candidate) === id;
  });

  if (!item) throw new Error("Sin fallback local para este writeup");

  const html = (item.sections || [])
    .map((section) => `<section><h2>${escapeHtml(section.title)}</h2><p>${escapeHtml(section.text)}</p></section>`)
    .join("");

  return {
    title: item.title || "Writeup",
    platform: item.platform || "Unknown",
    html,
    githubUrl: item.github_url || item.url || "",
    status: item.status || "",
    os: item.os || "",
    difficulty: item.difficulty || "",
    vector: item.vector || "",
    datetime: item.date || item.year || "",
    summary: item.summary || item.description || "",
    tags: item.tags || [],
    techniques: item.techniques || []
  };
};

const buildBadges = (values) => `
  <div class="meta-pills">
    ${values.filter(([, value]) => value).map(([label, value]) => `<span class="pill"><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</span>`).join("")}
  </div>
`;

const buildTagGroup = (title, items) => {
  if (!items?.length) return "";
  return `
    <div class="detail-group">
      <p class="detail-group-title">${escapeHtml(title)}</p>
      <div class="badge-row">
        ${items.map((item) => `<span class="badge">${escapeHtml(item)}</span>`).join("")}
      </div>
    </div>
  `;
};

if (!ctfId) {
  renderMissing("Falta el parametro id en la URL.");
} else {
  try {
    let writeup;

    try {
      writeup = await fetchCtfMarkdownById(ctfId);
    } catch {
      writeup = await fallbackLocalDetail(ctfId);
    }

    const safeUrl = safeExternalUrl(writeup.githubUrl);

    detailEl.innerHTML = `
      <header class="writeup-header">
        <p class="card-eyebrow">${escapeHtml(writeup.platform)}</p>
        <h1>${escapeHtml(writeup.title)}</h1>
        <p class="card-summary">${escapeHtml(writeup.summary || "Writeup tecnico orientado a metodologia ofensiva y evidencia reproducible.")}</p>
        ${buildBadges([
          ["Estado", writeup.status],
          ["SO", writeup.os],
          ["Dificultad", writeup.difficulty],
          ["Vector", writeup.vector],
          ["Fecha", writeup.datetime]
        ])}
        <div class="detail-actions">
          <a class="btn btn-secondary" href="ctf.html">Volver al listado</a>
          ${safeUrl ? `<a class="btn btn-ghost" href="${safeUrl}" target="_blank" rel="noreferrer">Ver en GitHub</a>` : ""}
        </div>
        ${buildTagGroup("Tags", writeup.tags || [])}
        ${buildTagGroup("Tecnicas", writeup.techniques || [])}
      </header>
      <div class="markdown-content">${writeup.html}</div>
    `;

    updateHead(
      `${writeup.title} | CTF | NexusFireMan`,
      `${writeup.title} - ${writeup.platform}. Writeup tecnico de offensive security con metodologia, metadata y contenido estructurado.`
    );
  } catch (error) {
    renderMissing(`No se pudo cargar el writeup (${error.message}).`);
  }
}
