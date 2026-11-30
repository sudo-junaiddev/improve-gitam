const SITTING_LOOKUP_URL = "https://gstudent.gitam.edu/Hallticket/Roomdetails";

document.getElementById("checkBtn").addEventListener("click", () => {
  const admNo = document.getElementById("admNo").value.trim();
  if (!admNo) return;
  document.getElementById("summaryAdmNo").textContent = admNo;
  const url = `${SITTING_LOOKUP_URL}?regdno=${encodeURIComponent(admNo)}`;
  window.open(url, "_blank");
});

const buildingSelect = document.getElementById("buildingSelect");
const shapeSB = document.getElementById("shapeSB");
const shapeVB = document.getElementById("shapeVB");
const seatStatus = document.getElementById("seatStatus");

const rows = ["A", "B", "C", "D", "E", "F", "G"];

// Columns 1, 2, 3 per row; null represents a [GAP] slot.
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

function getLayout(building = buildingSelect.value) {
  return LAYOUT_BY_BUILDING[building] || LAYOUT_BY_BUILDING.SB;
}

/**
 * Parses input like "A1-2" or "B3-2" into { row, blockNum, seatParam }
 * and maps it to (row, blockIndex, seatNum).
 */
function resolveSeatMapping(rawInput, building = buildingSelect.value) {
  const match = rawInput
    .trim()
    .toUpperCase()
    .match(/^([A-G])(\d+)-(\d+)$/);
  if (!match) {
    return {
      error: 'Use format "A1-2" (Row A, Block 1, Seat 2).',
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
      error: `Block ${blockNum} does not exist in row ${row} (${building}).`,
    };
  }

  const blockSeats = blocks[blockIndex];
  if (!blockSeats) {
    return {
      error: `Row ${row}, Block ${blockNum} is a GAP (${building}).`,
    };
  }

  let resolvedSeatNum = null;
  if (blockSeats.includes(seatParam)) {
    resolvedSeatNum = seatParam;
  } else if (seatParam >= 1 && seatParam <= blockSeats.length) {
    resolvedSeatNum = blockSeats[seatParam - 1];
  }

  if (resolvedSeatNum === null) {
    return {
      error: `Seat ${seatParam} is not valid for row ${row}, block ${blockNum} [${blockSeats.join(", ")}].`,
    };
  }

  return {
    row,
    blockIndex,
    blockNum,
    seatNum: resolvedSeatNum,
  };
}

function renderChart(highlight = null, building = buildingSelect.value) {
  const container = document.getElementById("seatChart");
  const layout = getLayout(building);
  container.innerHTML = "";

  rows.forEach((row) => {
    const rowEl = document.createElement("div");
    rowEl.className = "seat-row";

    const label = document.createElement("div");
    label.className = "seat-row-label";
    label.textContent = row;
    rowEl.appendChild(label);

    const blocks = layout.blocksForRow(row);
    blocks.forEach((blockSeats, blockIndex) => {
      const pairEl = document.createElement("div");
      pairEl.className = "seat-pair";

      if (!blockSeats) {
        pairEl.style.width = "74px";
        pairEl.style.justifyContent = "center";
        pairEl.innerHTML = `<span class="text-[var(--muted)] text-[10px]">GAP</span>`;
        rowEl.appendChild(pairEl);
        return;
      }

      blockSeats.forEach((seatNum) => {
        const seatEl = document.createElement("div");
        seatEl.className = "seat";
        if (
          highlight &&
          highlight.row === row &&
          highlight.blockIndex === blockIndex &&
          highlight.seatNum === seatNum
        ) {
          seatEl.classList.add("highlight");
        }
        seatEl.textContent = seatNum;
        pairEl.appendChild(seatEl);
      });

      rowEl.appendChild(pairEl);
    });

    container.appendChild(rowEl);
  });
}

function applySeatLookup() {
  const building = buildingSelect.value;
  const raw = document.getElementById("seatInput").value.trim().toUpperCase();
  document.getElementById("summaryBuilding").textContent = building;

  if (!raw) {
    seatStatus.textContent = "";
    renderChart(null, building);
    return;
  }

  const mapped = resolveSeatMapping(raw, building);
  if (mapped.error) {
    seatStatus.textContent = mapped.error;
    renderChart(null, building);
    return;
  }

  seatStatus.textContent = `Mapped to ${building} — Row ${mapped.row}, Block ${mapped.blockNum}, Seat ${mapped.seatNum}`;
  document.getElementById("summarySeatNo").textContent = `${building} ${raw}`;
  renderChart(mapped, building);
}

buildingSelect.addEventListener("change", (e) => {
  const isSB = e.target.value === "SB";
  shapeSB.style.display = isSB ? "block" : "none";
  shapeVB.style.display = isSB ? "none" : "block";
  shapeSB.classList.toggle("selected", isSB);
  shapeVB.classList.toggle("selected", !isSB);
  document.getElementById("summaryBuilding").textContent = e.target.value;
  applySeatLookup();
});

renderChart();

document
  .getElementById("findSeatBtn")
  .addEventListener("click", applySeatLookup);
document.getElementById("seatInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") applySeatLookup();
});

document.getElementById("printBtn").addEventListener("click", () => {
  const admNo = document.getElementById("admNo").value.trim();
  const seatNo = document
    .getElementById("seatInput")
    .value.trim()
    .toUpperCase();
  const building = buildingSelect.value;
  document.getElementById("summaryBuilding").textContent = building;
  if (admNo) document.getElementById("summaryAdmNo").textContent = admNo;
  if (seatNo) {
    document.getElementById("summarySeatNo").textContent =
      `${building} ${seatNo}`;
  }
  window.print();
});
