const SITTING_LOOKUP_URL = "https://gstudent.gitam.edu/Hallticket/Roomdetails";

const admNoInput = document.getElementById("admNo");
const checkBtn = document.getElementById("checkBtn");
const buildingSelect = document.getElementById("buildingSelect");
const shapeSB = document.getElementById("shapeSB");
const shapeVB = document.getElementById("shapeVB");
const seatInput = document.getElementById("seatInput");
const findSeatBtn = document.getElementById("findSeatBtn");
const printBtn = document.getElementById("printBtn");
const seatChart = document.getElementById("seatChart");

const summaryAdmNo = document.getElementById("summaryAdmNo");
const summaryBuilding = document.getElementById("summaryBuilding");
const summarySeatNo = document.getElementById("summarySeatNo");

// Create status / helper elements dynamically if not already in the DOM
let seatStatus = document.getElementById("seatStatus");
if (!seatStatus && seatInput) {
  seatStatus = document.createElement("p");
  seatStatus.id = "seatStatus";
  seatStatus.style.marginTop = "8px";
  seatStatus.style.fontSize = "12px";
  seatStatus.style.minHeight = "18px";
  seatInput.closest(".flex-1, div")?.appendChild(seatStatus);
}

let summaryMappedInfo = document.getElementById("summaryMappedInfo");
if (!summaryMappedInfo && summarySeatNo?.parentElement) {
  const p = document.createElement("p");
  p.innerHTML = `<strong>Placement:</strong> <span id="summaryMappedInfo">N/A</span>`;
  summarySeatNo.parentElement.insertAdjacentElement("afterend", p);
  summaryMappedInfo = document.getElementById("summaryMappedInfo");
}

let summaryPrintedAt = document.getElementById("summaryPrintedAt");
if (!summaryPrintedAt && summarySeatNo?.parentElement) {
  const p = document.createElement("p");
  p.innerHTML = `<strong>Generated:</strong> <span id="summaryPrintedAt">N/A</span>`;
  summaryMappedInfo.parentElement.insertAdjacentElement("afterend", p);
  summaryPrintedAt = document.getElementById("summaryPrintedAt");
}

const rows = ["A", "B", "C", "D", "E", "F", "G"];

// Columns 1, 2, 3 per row; null represents a [SPACE] slot.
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

const LAYOUT_BY_BUILDING = {
  SB: {
    blocksForRow(row) {
      return ROW_BLOCKS[row] || ROW_BLOCKS.B;
    },
  },
  VB: {
    blocksForRow(row) {
      return ROW_BLOCKS[row] || ROW_BLOCKS.B;
    },
  },
};

let activeHighlight = null;

function getLayout(building = buildingSelect?.value || "SB") {
  return LAYOUT_BY_BUILDING[building] || LAYOUT_BY_BUILDING.SB;
}

function setStatus(message, type = "info") {
  if (!seatStatus) return;
  seatStatus.textContent = message;
  if (type === "error") {
    seatStatus.style.color = "#f87171";
  } else if (type === "success") {
    seatStatus.style.color = "#4ade80";
  } else {
    seatStatus.style.color = "#94a3b8";
  }
}

/**
 * Parses input like "A1-2" or "B3-2" into { row, blockNum, seatParam }
 * and maps it to (row, blockIndex, blockNum, seatNum, slotIndex).
 */
function resolveSeatMapping(
  rawInput,
  building = buildingSelect?.value || "SB",
) {
  const normalized = rawInput.trim().toUpperCase().replace(/\s+/g, "");
  const match = normalized.match(/^([A-G])(\d+)-(\d+)$/);
  if (!match) {
    return {
      error: 'Invalid format. Use "<Row><Block>-<Seat>", e.g. A1-2 or B3-2.',
    };
  }

  const row = match[1];
  const blockNum = parseInt(match[2], 10);
  const seatParam = parseInt(match[3], 10);

  const layout = getLayout(building);
  const blocks = layout.blocksForRow(row);
  const blockIndex = blockNum - 1;

  if (blockIndex < 0 || blockIndex >= blocks.length) {
    return {
      error: `Block ${blockNum} does not exist in Row ${row} (${building}).`,
    };
  }

  const blockSeats = blocks[blockIndex];
  if (!blockSeats) {
    return {
      error: `Row ${row}, Block ${blockNum} is a SPACE in ${building}.`,
    };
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
      error: `Seat ${seatParam} is not available in Row ${row}, Block ${blockNum} [${blockSeats.join(", ")}].`,
    };
  }

  return {
    code: normalized,
    building,
    row,
    blockIndex,
    blockNum,
    slotIndex,
    seatNum: resolvedSeatNum,
  };
}

function updateBuildingVisual(building = buildingSelect?.value || "SB") {
  const isSB = building === "SB";
  if (shapeSB) {
    shapeSB.style.display = isSB ? "block" : "none";
    shapeSB.classList.toggle("selected", isSB);
  }
  if (shapeVB) {
    shapeVB.style.display = isSB ? "none" : "block";
    shapeVB.classList.toggle("selected", !isSB);
  }
}

function renderChart(
  highlight = null,
  building = buildingSelect?.value || "SB",
) {
  if (!seatChart) return;
  const layout = getLayout(building);
  seatChart.innerHTML = "";

  // Column header row for block numbers & layout clarity
  const headerEl = document.createElement("div");
  headerEl.className = "seat-row seat-header";
  headerEl.style.opacity = "0.75";
  headerEl.style.marginBottom = "10px";

  const cornerSpacer = document.createElement("div");
  cornerSpacer.className = "seat-row-label";
  cornerSpacer.textContent = "#";
  headerEl.appendChild(cornerSpacer);

  const sampleBlocks = layout.blocksForRow(rows[0]);
  sampleBlocks.forEach((block, idx) => {
    const colHeader = document.createElement("div");
    colHeader.className = "seat-pair";
    colHeader.style.width = "74px";
    colHeader.style.justifyContent = "center";
    colHeader.style.fontSize = "11px";
    colHeader.style.fontWeight = "600";
    colHeader.style.color =
      highlight && highlight.blockIndex === idx ? "#facc15" : "#94a3b8";
    colHeader.textContent = block ? `${idx + 1}` : `${idx + 1}`;
    headerEl.appendChild(colHeader);
  });

  seatChart.appendChild(headerEl);

  rows.forEach((row) => {
    const rowEl = document.createElement("div");
    rowEl.className = "seat-row";

    const isHighlightedRow = highlight && highlight.row === row;
    if (isHighlightedRow) {
      rowEl.classList.add("row-highlight");
      rowEl.style.background = "rgba(250, 204, 21, 0.06)";
      rowEl.style.borderRadius = "8px";
      rowEl.style.padding = "2px 4px";
      rowEl.style.margin = "0 -4px 8px -4px";
    }

    const label = document.createElement("div");
    label.className = "seat-row-label";
    label.textContent = row;
    if (isHighlightedRow) {
      label.style.color = "#facc15";
      label.style.fontWeight = "700";
    }
    rowEl.appendChild(label);

    const blocks = layout.blocksForRow(row);
    blocks.forEach((blockSeats, blockIndex) => {
      const pairEl = document.createElement("div");
      pairEl.className = "seat-pair";

      const isHighlightedBlock =
        isHighlightedRow && highlight.blockIndex === blockIndex;
      if (isHighlightedBlock) {
        pairEl.classList.add("block-highlight");
        pairEl.style.outline = "1px dashed rgba(250, 204, 21, 0.65)";
        pairEl.style.borderRadius = "8px";
        pairEl.style.padding = "2px";
        pairEl.style.margin = "-2px";
      }

      if (!blockSeats) {
        pairEl.style.width = "74px";
        pairEl.style.justifyContent = "center";
        pairEl.innerHTML = `<span style="color:#64748b;font-size:10px;letter-spacing:0.05em;">SPACE</span>`;
        rowEl.appendChild(pairEl);
        return;
      }

      blockSeats.forEach((seatNum, slotIndex) => {
        const seatEl = document.createElement("div");
        seatEl.className = "seat";
        seatEl.title = `${building} | Row ${row}, Block ${blockIndex + 1}, Seat ${seatNum}`;

        const isExactSeat =
          isHighlightedBlock &&
          highlight.seatNum === seatNum &&
          highlight.slotIndex === slotIndex;

        if (isExactSeat) {
          seatEl.classList.add("highlight");
          seatEl.style.transform = "scale(1.08)";
          seatEl.style.boxShadow = "0 0 0 3px rgba(250, 204, 21, 0.35)";
          seatEl.style.zIndex = "2";
        }

        seatEl.textContent = seatNum;
        pairEl.appendChild(seatEl);
      });

      rowEl.appendChild(pairEl);
    });

    seatChart.appendChild(rowEl);
  });
}

function syncPrintSummary(mapped = null) {
  const building = buildingSelect?.value || "SB";
  const admNo = admNoInput?.value.trim() || "";
  const rawSeat = seatInput?.value.trim().toUpperCase() || "";

  if (summaryBuilding) summaryBuilding.textContent = building;
  if (summaryAdmNo) summaryAdmNo.textContent = admNo || "N/A";

  if (mapped && !mapped.error) {
    if (summarySeatNo) {
      summarySeatNo.textContent = `${building} ${mapped.code}`;
    }
    if (summaryMappedInfo) {
      summaryMappedInfo.textContent = `Row ${mapped.row} · Block ${mapped.blockNum} · Seat ${mapped.seatNum}`;
    }
  } else {
    if (summarySeatNo) {
      summarySeatNo.textContent = rawSeat ? `${building} ${rawSeat}` : "N/A";
    }
    if (summaryMappedInfo) {
      summaryMappedInfo.textContent = "N/A";
    }
  }

  if (summaryPrintedAt) {
    summaryPrintedAt.textContent = new Date().toLocaleString();
  }
}

function applySeatLookup() {
  const building = buildingSelect?.value || "SB";
  const raw = seatInput?.value.trim().toUpperCase() || "";

  if (!raw) {
    activeHighlight = null;
    setStatus('Enter a seat code like "A1-2" or "B3-2" and press FIND.');
    syncPrintSummary(null);
    renderChart(null, building);
    return;
  }

  const mapped = resolveSeatMapping(raw, building);
  if (mapped.error) {
    activeHighlight = null;
    setStatus(mapped.error, "error");
    syncPrintSummary(null);
    renderChart(null, building);
    return;
  }

  activeHighlight = mapped;
  setStatus(
    `${building}: Row ${mapped.row}, Block ${mapped.blockNum}, Seat ${mapped.seatNum} (${mapped.code})`,
    "success",
  );
  syncPrintSummary(mapped);
  renderChart(mapped, building);

  const highlightedSeat = seatChart?.querySelector(".seat.highlight");
  highlightedSeat?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

checkBtn?.addEventListener("click", () => {
  const admNo = admNoInput?.value.trim();
  if (!admNo) {
    admNoInput?.focus();
    return;
  }
  syncPrintSummary(activeHighlight);
  const url = `${SITTING_LOOKUP_URL}?regdno=${encodeURIComponent(admNo)}`;
  window.open(url, "_blank", "noopener,noreferrer");
});

admNoInput?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") checkBtn?.click();
});

buildingSelect?.addEventListener("change", (e) => {
  const building = e.target.value;
  updateBuildingVisual(building);
  applySeatLookup();
});

findSeatBtn?.addEventListener("click", applySeatLookup);

seatInput?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") applySeatLookup();
});

seatInput?.addEventListener("input", () => {
  if (!seatInput.value.trim() && activeHighlight) {
    activeHighlight = null;
    setStatus("");
    syncPrintSummary(null);
    renderChart(null, buildingSelect?.value || "SB");
  }
});

printBtn?.addEventListener("click", () => {
  applySeatLookup();
  syncPrintSummary(activeHighlight);
  window.print();
});

window.addEventListener("beforeprint", () => {
  syncPrintSummary(activeHighlight);
});

updateBuildingVisual(buildingSelect?.value || "SB");
syncPrintSummary(null);
renderChart(null, buildingSelect?.value || "SB");
