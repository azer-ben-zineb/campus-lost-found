// All API calls use relative URLs so nginx can proxy /api/* to the backend service
const API_BASE = "/api";

const reportForm = document.getElementById("report-form");
const formMessage = document.getElementById("form-message");
const itemsContainer = document.getElementById("items-container");

const statLost = document.getElementById("stat-lost");
const statFound = document.getElementById("stat-found");
const statResolved = document.getElementById("stat-resolved");

const filterSearch = document.getElementById("filter-search");
const filterType = document.getElementById("filter-type");
const filterCategory = document.getElementById("filter-category");
const filterStatus = document.getElementById("filter-status");
const dateInput = document.getElementById("date_reported");

// Default date input to today
dateInput.value = new Date().toISOString().split("T")[0];

// Show a feedback message above the form
function showMessage(text, type) {
  formMessage.textContent = text;
  formMessage.className = `alert ${type}`;
}

function clearMessage() {
  formMessage.textContent = "";
  formMessage.className = "alert hidden";
}

// Fetch and update the top stats bar
async function loadStats() {
  try {
    const res = await fetch(`${API_BASE}/stats`);
    if (!res.ok) return;
    const data = await res.json();
    statLost.textContent = data.lost ?? 0;
    statFound.textContent = data.found ?? 0;
    statResolved.textContent = data.resolved ?? 0;
  } catch (err) {
    console.error("Failed to load stats:", err);
  }
}

// Fetch items using current filter values
async function loadItems() {
  const params = new URLSearchParams();
  if (filterSearch.value.trim()) params.set("search", filterSearch.value.trim());
  if (filterType.value) params.set("type", filterType.value);
  if (filterCategory.value) params.set("category", filterCategory.value);
  if (filterStatus.value) params.set("status", filterStatus.value);

  const queryString = params.toString();
  const url = queryString ? `${API_BASE}/items?${queryString}` : `${API_BASE}/items`;

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("Failed to fetch items");
    const items = await res.json();
    renderItems(items);
  } catch (err) {
    console.error("Error loading items:", err);
    itemsContainer.innerHTML = "";
    const msg = document.createElement("p");
    msg.className = "empty-state";
    msg.textContent = "Could not load items. Please check that the backend is running.";
    itemsContainer.appendChild(msg);
  }
}

// Format a date string cleanly (YYYY-MM-DD)
function formatDate(dateStr) {
  if (!dateStr) return "N/A";
  return String(dateStr).split("T")[0];
}

// Build item cards safely using DOM methods (prevents XSS)
function renderItems(items) {
  itemsContainer.innerHTML = "";

  if (items.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "No items match your filters.";
    itemsContainer.appendChild(empty);
    return;
  }

  for (const item of items) {
    const card = document.createElement("article");
    card.className = `card item-card${item.status === "resolved" ? " resolved" : ""}`;

    // Top row: badges + category
    const top = document.createElement("div");
    top.className = "item-top";

    const badgeGroup = document.createElement("div");
    badgeGroup.className = "badge-group";

    const typeBadge = document.createElement("span");
    typeBadge.className = `badge ${item.type === "lost" ? "badge-lost" : "badge-found"}`;
    typeBadge.textContent = item.type;
    badgeGroup.appendChild(typeBadge);

    if (item.status === "resolved") {
      const resolvedBadge = document.createElement("span");
      resolvedBadge.className = "badge badge-resolved";
      resolvedBadge.textContent = "Resolved";
      badgeGroup.appendChild(resolvedBadge);
    }

    const categoryTag = document.createElement("span");
    categoryTag.className = "category-tag";
    categoryTag.textContent = item.category || "Other";

    top.appendChild(badgeGroup);
    top.appendChild(categoryTag);

    // Title & description
    const title = document.createElement("h3");
    title.className = "item-title";
    title.textContent = item.title;

    const desc = document.createElement("p");
    desc.className = "item-description";
    desc.textContent = item.description || "No additional description provided.";

    // Metadata
    const meta = document.createElement("div");
    meta.className = "item-meta";

    const locLine = document.createElement("span");
    locLine.textContent = `Location: ${item.location}`;

    const dateLine = document.createElement("span");
    dateLine.textContent = `Date: ${formatDate(item.date_reported)}`;

    const contactLine = document.createElement("span");
    const contactPrefix = item.contact_name ? `${item.contact_name} — ` : "";
    contactLine.textContent = `Contact: ${contactPrefix}${item.contact_info}`;

    meta.appendChild(locLine);
    meta.appendChild(dateLine);
    meta.appendChild(contactLine);

    // Action buttons
    const actions = document.createElement("div");
    actions.className = "item-actions";

    const resolveBtn = document.createElement("button");
    resolveBtn.type = "button";
    resolveBtn.className = "btn btn-secondary";
    resolveBtn.textContent = item.status === "resolved" ? "Resolved" : "Mark as resolved";
    resolveBtn.disabled = item.status === "resolved";
    resolveBtn.addEventListener("click", () => handleResolve(item.id));

    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-danger";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", () => handleDelete(item.id, item.title));

    actions.appendChild(resolveBtn);
    actions.appendChild(deleteBtn);

    card.appendChild(top);
    card.appendChild(title);
    card.appendChild(desc);
    card.appendChild(meta);
    card.appendChild(actions);

    itemsContainer.appendChild(card);
  }
}

// Submit new item report
reportForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  clearMessage();

  const payload = {
    type: reportForm.type.value,
    title: reportForm.title.value.trim(),
    description: reportForm.description.value.trim(),
    category: reportForm.category.value,
    location: reportForm.location.value.trim(),
    date_reported: reportForm.date_reported.value || null,
    contact_name: reportForm.contact_name.value.trim(),
    contact_info: reportForm.contact_info.value.trim(),
  };

  try {
    const res = await fetch(`${API_BASE}/items`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = await res.json();
    if (!res.ok) {
      showMessage(data.error || "Failed to submit report.", "error");
      return;
    }

    showMessage("Item reported successfully!", "success");
    reportForm.reset();
    dateInput.value = new Date().toISOString().split("T")[0];
    await Promise.all([loadItems(), loadStats()]);
  } catch (err) {
    console.error("Error submitting report:", err);
    showMessage("Network error while submitting report.", "error");
  }
});

// Mark item as resolved
async function handleResolve(id) {
  try {
    const res = await fetch(`${API_BASE}/items/${id}/resolve`, {
      method: "PUT",
    });
    if (!res.ok) {
      const data = await res.json();
      alert(data.error || "Could not mark item as resolved.");
      return;
    }
    await Promise.all([loadItems(), loadStats()]);
  } catch (err) {
    console.error("Error resolving item:", err);
  }
}

// Delete item after user confirmation
async function handleDelete(id, title) {
  const confirmed = window.confirm(`Are you sure you want to delete "${title}"?`);
  if (!confirmed) return;

  try {
    const res = await fetch(`${API_BASE}/items/${id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const data = await res.json();
      alert(data.error || "Could not delete item.");
      return;
    }
    await Promise.all([loadItems(), loadStats()]);
  } catch (err) {
    console.error("Error deleting item:", err);
  }
}

// Filter & search listeners (with a small debounce for typing)
let searchTimer;
filterSearch.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(loadItems, 250);
});

filterType.addEventListener("change", loadItems);
filterCategory.addEventListener("change", loadItems);
filterStatus.addEventListener("change", loadItems);

// Initial load
loadStats();
loadItems();
