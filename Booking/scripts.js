document.addEventListener("DOMContentLoaded", () => {
  //  Config
  const API_BASE = "http://localhost:3000/api"; 

  //  Elements
  const nameInput  = document.getElementById("name");
  const partyInput = document.getElementById("party");
  const timeSelect = document.getElementById("time");
  const form       = document.querySelector(".form1 form");
  const listHost   = document.getElementById("bookingList");

  // selected tour operator
  let selectedMarina = null;

  const toursById = new Map();
  const markersById = new Map();

  // Hidden input to store selected operator ID
  const hiddenOperator = document.createElement("input");
  hiddenOperator.type = "hidden";
  hiddenOperator.id   = "operator";
  form.appendChild(hiddenOperator);


  //  Leaflet map setup
  const map = L.map("map").setView([-36.842, 174.77], 12);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18,
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map);

  //  API helpers
  async function apiGet(path) {
    const res = await fetch(`${API_BASE}${path}`);
    if (!res.ok) throw new Error(await res.text());
    return res.json();
  }
  async function apiPost(path, body) {
    const res = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) throw new Error(json.error || "Request failed");
    return json;
  }
  async function apiDelete(path) {
    const res = await fetch(`${API_BASE}${path}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.success === false) throw new Error(json.error || "Delete failed");
    return json;
  }

  //  Load tours → markers
  (async function init() {
    try {
      const tours = await apiGet("/tours"); // [{id,name,lat,lng,desc,image,times[], totalRemaining}]
      tours.forEach(op => toursById.set(op.id, op));
      addMarkers(tours);
    } catch (err) {
      console.error(err);
      showToast("Failed to load tours.");
    }
  })();

  function addMarkers(tours) {
    tours.forEach(op => {
      const icon = L.icon({
        iconUrl: op.totalRemaining > 0
          ? "https://cdn-icons-png.flaticon.com/512/252/252025.png"   // Available
          : "https://cdn-icons-png.flaticon.com/512/252/252031.png",  // Full
        iconSize: [25, 41],
        iconAnchor: [12, 41],
        popupAnchor: [0, -34]
      });

      const marker = L.marker([op.lat, op.lng], { icon }).addTo(map);

      const popupHtml = `
        <div style="min-width:200px">
          <strong>${op.name}</strong><br>
          <small>${op.desc}</small><br>
          <span style="color:${op.totalRemaining > 0 ? "blue" : "red"}">
            Total seats left: ${op.totalRemaining}
          </span>
        </div>
      `;
      marker.bindPopup(popupHtml);
      marker.on("mouseover", () => marker.openPopup());
      marker.on("mouseout",  () => marker.closePopup());

      // click event
      marker.on("click", () => {
        if (op.totalRemaining <= 0) {
          showToast(`${op.name} is fully booked!`);
          return;
        }
        selectedMarina = toursById.get(op.id); 
        hiddenOperator.value = op.id;
        renderTimeOptions();
        showToast(`Selected: ${op.name}`);
      });
      markersById.set(op.id, marker);
    });
  }
  // update marker popup
  function refreshMarker(op) {
  const marker = markersById.get(op.id);
  if (!marker) return;

  const newIcon = L.icon({
    iconUrl: op.totalRemaining > 0
      ? "https://cdn-icons-png.flaticon.com/512/252/252025.png"
      : "https://cdn-icons-png.flaticon.com/512/252/252031.png",
    iconSize: [25, 41],
    iconAnchor: [12, 41],
    popupAnchor: [0, -34]
  });

  marker.setIcon(newIcon);
  marker.setPopupContent(`
    <div style="min-width:200px">
      <strong>${op.name}</strong><br>
      <small>${op.desc}</small><br>
      <span style="color:${op.totalRemaining > 0 ? "blue" : "red"}">
        Total seats left: ${op.totalRemaining}
      </span>
    </div>
  `);
}


  //  Time select rendering
  function renderTimeOptions() {
    timeSelect.innerHTML = "";
    const ph = document.createElement("option");
    ph.textContent = "Choose a time…";
    ph.disabled = true;
    ph.selected = true;
    timeSelect.appendChild(ph);

    if (!selectedMarina) return;

    const party = Number(partyInput.value || 0);

    selectedMarina.times.forEach(slot => {
      const opt = document.createElement("option");
      opt.value = slot.t;
      opt.textContent = `${slot.t} (seats: ${slot.cap})`;
      if (slot.cap === 0 || (party > 0 && party > slot.cap)) {
        opt.disabled = true;
        opt.textContent += " — Not enough seats";
      }
      timeSelect.appendChild(opt);
    });
  }

  partyInput.addEventListener("input", () => {
    if (selectedMarina) renderTimeOptions();
  });

  //  Submit booking (→ API POST)
  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    if (!selectedMarina) return alert("Please select a tour from the map first!");

    const chosen = timeSelect.value;
    const slot   = selectedMarina.times.find(x => x.t === chosen);
    const party  = Number(partyInput.value || 0);
    const name   = nameInput.value.trim();

    if (!slot)                 return alert("Please choose a valid launch time.");
    if (slot.cap === 0)        return alert("This time slot is full.");
    if (party <= 0)            return alert("Party size must be greater than 0.");
    if (party > slot.cap)      return alert("Not enough seats for this time slot.");
    if (!name)                 return alert("Please enter your name.");

    const payload = { name, party, operatorId: selectedMarina.id, time: chosen };

    try {
      const json = await apiPost("/bookings", payload);

      const updatedOp   = toursById.get(json.updated.operatorId);
      const targetSlot  = updatedOp.times.find(s => s.t === json.updated.time);
      if (targetSlot) targetSlot.cap = json.updated.cap;
      updatedOp.totalRemaining = updatedOp.times.reduce((s, x) => s + x.cap, 0);

      selectedMarina = updatedOp;
      renderTimeOptions();
      refreshMarker(updatedOp);

      // display summary
      showSummary({
        name,
        party,
        time: chosen,
        operatorId: updatedOp.id,
        operator: updatedOp.name
      });

      // display booking list
      await loadBookings(name);

    } catch (err) {
      console.error(err);
      alert(err.message || "Booking failed.");
    }
  });

  //  Booking list (GET) & render
  async function loadBookings(name) {
    if (!listHost) return;
    try {
      const data = await apiGet(`/bookings?name=${encodeURIComponent(name)}`);
      renderBookingTable(data);
    } catch (err) {
      console.error(err);
      listHost.innerHTML = `<h3>Your Bookings</h3><p style="color:#c00;">Failed to load bookings.</p>`;
    }
  }

  function renderBookingTable(rows) {
    if (!listHost) return;

    if (!rows || rows.length === 0) {
      listHost.innerHTML = `
        <h3>Your Bookings</h3>
        <p>No bookings found.</p>
      `;
      return;
    }

    const table = `
      <h3>Your Bookings</h3>
      <div class="table-responsive w-75 mx-auto">
        <table class="table table-bordered align-middle">
          <thead class="table-light">
            <tr>
              <th>Name</th>
              <th>Tour</th>
              <th>Time</th>
              <th>Party</th>
              <th style="width:110px;">Action</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(b => `
              <tr>
                <td>${escapeHtml(b.name)}</td>
                <td>${escapeHtml(b.operatorName)}</td>
                <td>${escapeHtml(b.time)}</td>
                <td>${b.party}</td>
                <td>
                  <button class="btn btn-sm btn-danger" data-id="${b.id}" data-name="${escapeHtml(b.name)}">
                    Delete
                  </button>
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;
    listHost.innerHTML = table;

    // Delete button handlers
    listHost.querySelectorAll("button.btn-danger").forEach(btn => {
      btn.addEventListener("click", async () => {
        const id   = btn.getAttribute("data-id");
        const name = btn.getAttribute("data-name");
        await handleDeleteBooking(id, name);
      });
    });
  }

  async function handleDeleteBooking(id, name) {
    if (!confirm("Cancel this booking?")) return;
    try {
      const json = await apiDelete(`/bookings/${id}`);
      showToast("Booking deleted.");

      const { operatorId, time, cap } = json.restored || {};
      if (operatorId && time != null && cap != null) {
        const op = toursById.get(operatorId);
        if (op) {
          const slot = op.times.find(s => s.t === time);
          if (slot) slot.cap = cap;
          op.totalRemaining = op.times.reduce((s, x) => s + x.cap, 0);
          if (selectedMarina && selectedMarina.id === operatorId) {
            selectedMarina = op;
            renderTimeOptions();
          }
          refreshMarker(op);
        }
      }

      await loadBookings(name);
    } catch (err) {
      console.error(err);
      alert(err.message || "Failed to delete booking.");
    }
  }

  //  UI helpers
  function showSummary(b) {
    const summary = document.createElement("div");
    summary.className = "booking-summary card shadow-sm p-3 mt-3 w-75 mx-auto";
    summary.innerHTML = `
      <h4 class="mb-3">Booking Summary</h4>
      <div class="table-responsive">
        <table class="table table-sm mb-3">
          <tbody>
            <tr><th style="width:160px;">Name</th><td>${escapeHtml(b.name)}</td></tr>
            <tr><th>Tour</th><td>${escapeHtml(b.operator)}</td></tr>
            <tr><th>Time</th><td>${escapeHtml(b.time)}</td></tr>
            <tr><th>Party Size</th><td>${b.party}</td></tr>
          </tbody>
        </table>
      </div>
      <button class="btn btn-secondary btn-sm" id="closeSummary" style="display:block;margin:10px auto 0;width:100px;">
        Close
      </button>
    `;
    document.querySelector("main").appendChild(summary);
    document.getElementById("closeSummary").addEventListener("click", () => summary.remove());
  }

  function showToast(msg) {
    const el = document.createElement("div");
    el.textContent = msg;
    Object.assign(el.style, {
      position: "fixed",
      bottom: "80px",
      left: "50%",
      transform: "translateX(-50%)",
      background: "#f1ca9d",
      color: "#333",
      padding: "8px 16px",
      borderRadius: "6px",
      boxShadow: "0 2px 6px rgba(0,0,0,0.2)",
      fontWeight: "500",
      zIndex: "10000"
    });
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2000);
  }

  function escapeHtml(s) {
    return String(s)
      .replaceAll("&","&amp;")
      .replaceAll("<","&lt;")
      .replaceAll(">","&gt;")
      .replaceAll('"',"&quot;")
      .replaceAll("'","&#039;");
  }
});




