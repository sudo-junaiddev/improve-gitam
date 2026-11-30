const ROWS = ["A", "B", "C", "D", "E", "F", "G"];
const ROW_BLOCKS = {
  A: [[1, 2], null, [3, 4]],
  B: [
    [1, 2],
    [3, 4],
    [4, 5],
  ],
  C: [
    [1, 2],
    [3, 4],
    [4, 5],
  ],
  D: [
    [1, 2],
    [3, 4],
    [4, 5],
  ],
  E: [
    [1, 2],
    [3, 4],
    [4, 5],
  ],
  F: [
    [1, 2],
    [3, 4],
    [4, 5],
  ],
  G: [
    [1, 2],
    [3, 4],
    [4, 5],
  ],
};

const PALETTE = [
  "#facc15",
  "#4ade80",
  "#38bdf8",
  "#fb7185",
  "#c084fc",
  "#fb923c",
  "#2dd4bf",
  "#a3e635",
  "#f472b6",
  "#60a5fa",
];

const roomBadge = document.getElementById("roomBadge");
const copyUrlBtn = document.getElementById("copyUrlBtn");
const shareApiBtn = document.getElementById("shareApiBtn");
const statusBanner = document.getElementById("statusBanner");

const seatForm = document.getElementById("seatForm");
const nameInput = document.getElementById("nameInput");
const seatInput = document.getElementById("seatInput");
const roomInput = document.getElementById("roomInput");
const submitSeatBtn = document.getElementById("submitSeatBtn");
const cancelDraftBtn = document.getElementById("cancelDraftBtn");
const draftIndicator = document.getElementById("draftIndicator");
const formMsg = document.getElementById("formMsg");

const seatMapEl = document.getElementById("seatMap");
const peopleListEl = document.getElementById("peopleList");
const peopleCountEl = document.getElementById("peopleCount");
const hoverDetailsEl = document.getElementById("hoverDetails");

let sharedEntries = [];
let currentDraftId = null;
let fixedRoom = "";
let linkHasBeenShared = false;
let hoveredId = null;
let latestShareUrl = "";
let isBusy = false;

function pickConstantColor(usedColors = []) {
  const available = PALETTE.filter((c) => !usedColors.includes(c));
  const pool = available.length ? available : PALETTE;
  return pool[Math.floor(Math.random() * pool.length)];
}

function encodeB64(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function decodeB64(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function toBase64Url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(b64url) {
  const padded =
    b64url.replace(/-/g, "+").replace(/_/g, "/") +
    "===".slice((b64url.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

async function packState(obj) {
  const rawBytes = new TextEncoder().encode(JSON.stringify(obj));
  if (typeof CompressionStream !== "undefined") {
    const cs = new CompressionStream("deflate-raw");
    const writer = cs.writable.getWriter();
    writer.write(rawBytes);
    writer.close();
    const compressed = new Uint8Array(
      await new Response(cs.readable).arrayBuffer(),
    );
    return `z.${toBase64Url(compressed)}`;
  }
  return `p.${encodeB64(JSON.stringify(obj))}`;
}

async function unpackState(token) {
  if (token.startsWith("z.") && typeof DecompressionStream !== "undefined") {
    const bytes = fromBase64Url(token.slice(2));
    const ds = new DecompressionStream("deflate-raw");
    const writer = ds.writable.getWriter();
    writer.write(bytes);
    writer.close();
    const text = await new Response(ds.readable).text();
    return JSON.parse(text);
  }
  if (token.startsWith("p.")) {
    return JSON.parse(decodeB64(token.slice(2)));
  }
  return JSON.parse(decodeB64(token));
}

function parseSeat(rawSeat) {
  const normalized = rawSeat.trim().toUpperCase().replace(/\s+/g, "");
  const match = normalized.match(/^([A-G])(\d+)-(\d+)$/);
  if (!match) {
    return { error: 'Use format "<Row><Block>-<Seat>", e.g. A1-2 or B3-2.' };
  }

  const row = match[1];
  const blockNum = parseInt(match[2], 10);
  const seatParam = parseInt(match[3], 10);
  const blocks = ROW_BLOCKS[row];
  const blockIndex = blockNum - 1;

  if (!blocks || blockIndex < 0 || blockIndex >= blocks.length) {
    return { error: `Block ${blockNum} does not exist in Row ${row}.` };
  }

  const blockSeats = blocks[blockIndex];
  if (!blockSeats) {
    return { error: `Row ${row}, Block ${blockNum} is a GAP.` };
  }

  let resolvedSeatNum = null;
  let slotIndex = -1;

  if (blockSeats.includes(seatParam)) {
    resolvedSeatNum = seatParam;
    slotIndex = blockSeats.indexOf(seatParam);
  } else if (seatParam >= 1 && seatParam <= blockSeats.length) {
    slotIndex = seatParam - 1;
    resolvedSeatNum = blockSeats[slotIndex];
  }

  if (resolvedSeatNum === null || slotIndex === -1) {
    return {
      error: `Seat ${seatParam} is invalid in Row ${row}, Block ${blockNum} [${blockSeats.join(", ")}].`,
    };
  }

  return {
    code: normalized,
    slotKey: `${row}:${blockIndex}:${slotIndex}`,
    row,
    blockIndex,
    blockNum,
    slotIndex,
    seatNum: resolvedSeatNum,
  };
}

function isSeatTakenByAnother(slotKey, ignoreId = null) {
  for (const item of sharedEntries) {
    if (item.id === ignoreId) continue;
    const parsed = parseSeat(item.seat);
    if (!parsed.error && parsed.slotKey === slotKey) {
      return item;
    }
  }
  return null;
}

async function buildCompactUrl() {
  const compactPayload = {
    r: fixedRoom,
    p: sharedEntries.map((e) => {
      const colorIdx = PALETTE.indexOf(e.color);
      return [
        e.name,
        e.seat,
        colorIdx >= 0 ? colorIdx : e.color,
        ...(e.room && e.room !== fixedRoom ? [e.room] : []),
      ];
    }),
  };
  const encoded = await packState(compactPayload);
  const url = new URL(window.location.href);
  url.searchParams.set("d", encoded);
  url.hash = "";
  return url.toString();
}

async function shortenWithServices(longUrl) {
  try {
    const res = await fetch(
      `https://is.gd/create.php?format=json&url=${encodeURIComponent(longUrl)}`,
    );
    if (res.ok) {
      const data = await res.json();
      if (data.shorturl) return data.shorturl;
    }
  } catch {
    // Fallback to next shortener
  }

  const tinyRes = await fetch(
    `https://tinyurl.com/api-create.php?url=${encodeURIComponent(longUrl)}`,
  );
  if (tinyRes.ok) {
    const shortText = (await tinyRes.text()).trim();
    if (/^https?:\/\//i.test(shortText)) return shortText;
  }

  throw new Error("Shortener unavailable");
}

async function syncUrl(updateAddressBar = false) {
  const urlStr = await buildCompactUrl();
  latestShareUrl = urlStr;
  if (updateAddressBar) {
    const u = new URL(urlStr);
    history.replaceState(null, "", `${u.pathname}${u.search}${u.hash}`);
  }
  return urlStr;
}

async function loadFromUrl() {
  const params = new URLSearchParams(window.location.search);
  const hash = window.location.hash || "";
  const hashMatch = hash.match(/[#&]d=([^&]+)/);
  const rawToken =
    params.get("d") || (hashMatch ? decodeURIComponent(hashMatch[1]) : "");

  if (!rawToken) return;

  try {
    const decoded = await unpackState(rawToken);
    fixedRoom =
      typeof (decoded.r ?? decoded.room) === "string"
        ? String(decoded.r ?? decoded.room).trim()
        : "";
    const rawPeople = Array.isArray(decoded.p)
      ? decoded.p
      : Array.isArray(decoded.people)
        ? decoded.people
        : [];

    const seenSlots = new Set();
    const cleanPeople = [];
    rawPeople.forEach((item, idx) => {
      const name = Array.isArray(item) ? item[0] : item?.n;
      const seatRaw = Array.isArray(item) ? item[1] : item?.s;
      const colorVal = Array.isArray(item) ? item[2] : item?.c;
      const roomVal = Array.isArray(item) ? item[3] : item?.r;

      if (!name || !seatRaw) return;
      const parsed = parseSeat(String(seatRaw));
      if (parsed.error || seenSlots.has(parsed.slotKey)) return;

      seenSlots.add(parsed.slotKey);
      const color =
        typeof colorVal === "number" && PALETTE[colorVal]
          ? PALETTE[colorVal]
          : typeof colorVal === "string" && /^#[0-9a-fA-F]{6}$/.test(colorVal)
            ? colorVal
            : PALETTE[idx % PALETTE.length];

      cleanPeople.push({
        id: `p_${idx}_${parsed.slotKey}`,
        name: String(name).trim(),
        seat: parsed.code,
        room: String(roomVal || fixedRoom || "").trim(),
        color,
      });
    });

    sharedEntries = cleanPeople;
    linkHasBeenShared = sharedEntries.length > 0 || Boolean(fixedRoom);
  } catch {
    // Ignore malformed token
  }
}

function applyQueryPrefill() {
  const params = new URLSearchParams(window.location.search);
  const qName = params.get("name");
  const qSeat = params.get("seat");
  const qRoom = params.get("room");

  if (qName && !nameInput.value) nameInput.value = qName.trim();
  if (qSeat && !seatInput.value) seatInput.value = qSeat.trim().toUpperCase();
  if (!fixedRoom && qRoom && !roomInput.value) roomInput.value = qRoom.trim();
}

function syncRoomLockUI() {
  if (fixedRoom) {
    roomBadge.textContent = fixedRoom;
    roomBadge.classList.remove("bg-slate-800", "text-slate-200");
    roomBadge.classList.add(
      "bg-emerald-950",
      "border-emerald-500/50",
      "text-emerald-300",
    );

    roomInput.value = fixedRoom;
    roomInput.readOnly = true;
    roomInput.classList.add("opacity-75", "cursor-not-allowed");
  } else {
    roomBadge.textContent = "Not set yet";
    roomBadge.classList.remove(
      "bg-emerald-950",
      "border-emerald-500/50",
      "text-emerald-300",
    );
    roomBadge.classList.add("bg-slate-800", "text-slate-200");

    roomInput.readOnly = false;
    roomInput.classList.remove("opacity-75", "cursor-not-allowed");
  }
}

function syncActionButtonsUI() {
  const hasDraft = Boolean(currentDraftId);
  submitSeatBtn.textContent = hasDraft
    ? "Update My Seat"
    : linkHasBeenShared
      ? "+ Add"
      : "Save Seat";
  draftIndicator.classList.toggle("hidden", !hasDraft);
  cancelDraftBtn.classList.toggle("hidden", !hasDraft);
  copyUrlBtn.disabled = isBusy;
  shareApiBtn.disabled = isBusy;
  if (!isBusy) {
    copyUrlBtn.textContent = "Copy";
    shareApiBtn.textContent = "Share";
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function updateHoverDetails(entry) {
  if (!entry) {
    hoverDetailsEl.innerHTML =
      '<span class="text-[var(--muted)]">Hover over a person or seat to view Name, Seat No, and Room Number.</span>';
    return;
  }
  hoverDetailsEl.innerHTML = `
    <div class="flex items-center gap-3">
      <span class="w-4 h-4 rounded-full shrink-0" style="background:${entry.color}"></span>
      <div class="text-sm text-white leading-snug">
        <div><strong>Name:</strong> ${escapeHtml(entry.name)}</div>
        <div><strong>Seat No:</strong> ${escapeHtml(entry.seat)}</div>
        <div><strong>Room Number:</strong> ${escapeHtml(entry.room || fixedRoom || "N/A")}</div>
      </div>
    </div>
  `;
}

function scrollToPerson(personId, shouldScrollPage = false) {
  const target = peopleListEl.querySelector(
    `.person-item[data-id="${CSS.escape(personId)}"]`,
  );
  if (!target) return;

  const containerRect = peopleListEl.getBoundingClientRect();
  const itemRect = target.getBoundingClientRect();
  const deltaTop = itemRect.top - containerRect.top;
  const desiredScrollTop =
    peopleListEl.scrollTop +
    deltaTop -
    containerRect.height / 2 +
    itemRect.height / 2;

  peopleListEl.scrollTo({
    top: Math.max(0, desiredScrollTop),
    behavior: "smooth",
  });

  if (shouldScrollPage && window.innerWidth < 1024) {
    target.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
}

function renderSeatMap() {
  const slotOccupant = new Map();
  sharedEntries.forEach((entry) => {
    const parsed = parseSeat(entry.seat);
    if (!parsed.error) {
      slotOccupant.set(parsed.slotKey, entry);
    }
  });

  seatMapEl.innerHTML = "";
  ROWS.forEach((row) => {
    const rowEl = document.createElement("div");
    rowEl.className = "seat-row";

    const labelEl = document.createElement("div");
    labelEl.className = "row-label";
    labelEl.textContent = row;
    rowEl.appendChild(labelEl);

    const blocks = ROW_BLOCKS[row];
    blocks.forEach((blockSeats, blockIndex) => {
      if (!blockSeats) {
        const gapEl = document.createElement("div");
        gapEl.className = "seat-gap";
        gapEl.textContent = "GAP";
        rowEl.appendChild(gapEl);
        return;
      }

      const blockEl = document.createElement("div");
      blockEl.className = "seat-block";

      blockSeats.forEach((seatNum, slotIndex) => {
        const cell = document.createElement("div");
        cell.className = "seat-cell";
        cell.textContent = seatNum;

        const slotKey = `${row}:${blockIndex}:${slotIndex}`;
        const occupant = slotOccupant.get(slotKey);

        if (occupant) {
          cell.classList.add("occupied");
          cell.style.background = occupant.color;
          cell.title = `${occupant.name} • Seat: ${occupant.seat} • Room: ${occupant.room || fixedRoom}`;

          if (hoveredId === occupant.id) {
            cell.classList.add("active-focus");
          }

          cell.addEventListener("mouseenter", () => {
            const isNewHover = hoveredId !== occupant.id;
            hoveredId = occupant.id;
            updateHoverDetails(occupant);
            renderSeatMap();
            syncPersonHover();
            if (isNewHover) {
              scrollToPerson(occupant.id, true);
            }
          });

          cell.addEventListener("mouseleave", () => {
            hoveredId = null;
            updateHoverDetails(null);
            renderSeatMap();
            syncPersonHover();
          });
        }

        blockEl.appendChild(cell);
      });

      rowEl.appendChild(blockEl);
    });

    seatMapEl.appendChild(rowEl);
  });
}

function syncPersonHover() {
  peopleListEl.querySelectorAll(".person-item").forEach((el) => {
    el.classList.toggle("is-hovered", el.dataset.id === hoveredId);
  });
}

function renderPeopleList() {
  peopleCountEl.textContent = String(sharedEntries.length);
  peopleListEl.innerHTML = "";

  if (sharedEntries.length === 0) {
    peopleListEl.innerHTML =
      '<p class="text-xs text-[var(--muted)] py-4 text-center">No seats added yet.</p>';
    return;
  }

  sharedEntries.forEach((entry) => {
    const isCurrentDraft = entry.id === currentDraftId;
    const item = document.createElement("div");
    item.className = "person-item";
    item.dataset.id = entry.id;

    const initials =
      entry.name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0].toUpperCase())
        .join("") || "?";

    item.innerHTML = `
      <div class="flex items-center gap-3 min-w-0">
        <div class="avatar" style="background:${entry.color}">${escapeHtml(initials)}</div>
        <div class="min-w-0">
          <div class="font-semibold text-sm text-white truncate">${escapeHtml(entry.name)}</div>
          <div class="text-xs text-[var(--muted)] truncate">
            Seat: <span class="text-slate-200 font-medium">${escapeHtml(entry.seat)}</span> · Room: <span class="text-slate-200 font-medium">${escapeHtml(entry.room || fixedRoom)}</span>
          </div>
        </div>
      </div>
      <span class="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded shrink-0 ${
        isCurrentDraft
          ? "bg-amber-400/20 text-amber-300 border border-amber-400/40"
          : "bg-slate-800 text-slate-400"
      }">
        ${isCurrentDraft ? "Draft" : "Locked"}
      </span>
    `;

    item.addEventListener("mouseenter", () => {
      hoveredId = entry.id;
      updateHoverDetails(entry);
      renderSeatMap();
      syncPersonHover();
    });

    item.addEventListener("mouseleave", () => {
      hoveredId = null;
      updateHoverDetails(null);
      renderSeatMap();
      syncPersonHover();
    });

    peopleListEl.appendChild(item);
  });

  syncPersonHover();
}

function renderAll() {
  syncRoomLockUI();
  syncActionButtonsUI();
  renderSeatMap();
  renderPeopleList();
}

async function finalizeAndPrepareLink(activeBtn) {
  if (currentDraftId) {
    currentDraftId = null;
    nameInput.value = "";
    seatInput.value = "";
  }

  linkHasBeenShared = true;
  isBusy = true;
  if (activeBtn) activeBtn.textContent = "Shortening...";
  syncActionButtonsUI();

  const compactUrl = await syncUrl(true);
  let finalLink = compactUrl;

  try {
    finalLink = await shortenWithServices(compactUrl);
    latestShareUrl = finalLink;
  } catch {
    finalLink = compactUrl;
    latestShareUrl = compactUrl;
  } finally {
    isBusy = false;
    syncActionButtonsUI();
    renderAll();
  }

  return finalLink;
}

seatForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  formMsg.textContent = "";

  const name = nameInput.value.trim();
  const seatRaw = seatInput.value.trim().toUpperCase();
  const roomRaw = (fixedRoom || roomInput.value).trim();

  if (!name || !seatRaw || !roomRaw) {
    formMsg.textContent = "Please enter Name, Seat Info, and Room Number.";
    return;
  }

  const parsed = parseSeat(seatRaw);
  if (parsed.error) {
    formMsg.textContent = parsed.error;
    return;
  }

  const owner = isSeatTakenByAnother(parsed.slotKey, currentDraftId);
  if (owner) {
    formMsg.textContent = `Seat ${parsed.code} is already taken by ${owner.name}. Choose another seat.`;
    return;
  }

  if (!fixedRoom) {
    fixedRoom = roomRaw;
  }

  if (currentDraftId) {
    const idx = sharedEntries.findIndex((item) => item.id === currentDraftId);
    if (idx !== -1) {
      sharedEntries[idx] = {
        ...sharedEntries[idx],
        name,
        seat: parsed.code,
        room: fixedRoom,
      };
      statusBanner.textContent = `Updated your draft seat to ${parsed.code}. Click Copy or Share to lock.`;
    }
  } else {
    const id = `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    const color = pickConstantColor(sharedEntries.map((item) => item.color));
    currentDraftId = id;
    sharedEntries.push({
      id,
      name,
      seat: parsed.code,
      room: fixedRoom,
      color,
    });
    statusBanner.textContent = `Added ${name} at ${parsed.code} (Draft). You can change it until Copy or Share is clicked.`;
  }

  await syncUrl(false);
  renderAll();
});

cancelDraftBtn.addEventListener("click", async () => {
  if (!currentDraftId) return;
  sharedEntries = sharedEntries.filter((item) => item.id !== currentDraftId);
  currentDraftId = null;
  nameInput.value = "";
  seatInput.value = "";
  formMsg.textContent = "";
  statusBanner.textContent = "Draft cleared.";
  await syncUrl(false);
  renderAll();
});

copyUrlBtn.addEventListener("click", async () => {
  const finalLink = await finalizeAndPrepareLink(copyUrlBtn);
  try {
    await navigator.clipboard.writeText(finalLink);
    statusBanner.textContent =
      "Link copied to clipboard. Your entry is now locked.";
  } catch {
    statusBanner.textContent =
      "Could not copy automatically. Your entry is now locked.";
  }
});

shareApiBtn.addEventListener("click", async () => {
  const finalLink = await finalizeAndPrepareLink(shareApiBtn);
  const shareText = `Hey! Add your exam hall info in Find Me In Exam Hall?\n I added mine and you can also check it : ${finalLink} `;

  if (typeof navigator.share === "function") {
    try {
      await navigator.share({
        title: "Find me in Exam hall?",
        text: shareText,
      });
      statusBanner.textContent = "Shared & entry locked.";
      return;
    } catch (err) {
      if (err && err.name === "AbortError") {
        statusBanner.textContent = "Share cancelled. Entry is locked.";
        return;
      }
    }
  }

  try {
    await navigator.clipboard.writeText(shareText);
    statusBanner.textContent =
      "Web Share unavailable here; share text copied & entry locked.";
  } catch {
    statusBanner.textContent = "Entry locked.";
  }
});

(async function init() {
  await loadFromUrl();
  applyQueryPrefill();
  await syncUrl(false);
  renderAll();
})();
