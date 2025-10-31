const express = require("express");
const cors = require("cors");
const app = express();
const PORT = 3000;

app.use(cors());
app.use(express.json());

// Tours Data
const tours = [
  {
    id: "op1",
    name: "Viaduct Adventures",
    lat: -36.842, lng: 174.762,
    desc: "Downtown harbour ride with skyline views.",
    times: [
      { t: "09:00", cap: 4 },
      { t: "10:30", cap: 6 },
      { t: "13:00", cap: 0 },
      { t: "15:00", cap: 5 }
    ]
  },
  {
    id: "op2",
    name: "Westhaven Sailing Co.",
    lat: -36.839, lng: 174.740,
    desc: "Evening sailing around the bay.",
    times: [
      { t: "10:00", cap: 2 },
      { t: "12:00", cap: 4 },
      { t: "16:00", cap: 6 }
    ]
  },
  {
    id: "op3",
    name: "Devonport Explorer",
    lat: -36.830, lng: 174.799,
    desc: "Scenic route with calm waters.",
    times: [
      { t: "09:30", cap: 1 },
      { t: "11:00", cap: 3 },
      { t: "14:30", cap: 4 }
    ]
  },
  {
    id: "op4",
    name: "Half Moon Bay Cruises",
    lat: -36.874, lng: 174.901,
    desc: "Full-day family trip to the eastern bays.",
    times: [
      { t: "08:30", cap: 0 },
      { t: "12:30", cap: 0 },
      { t: "15:30", cap: 0 }
    ]
  },
  {
    id: "op5",
    name: "Mission Bay Tours",
    lat: -36.850, lng: 174.830,
    desc: "Relaxed harbour cruise from Mission Bay beachside marina.",
    times: [
      { t: "09:15", cap: 2 },
      { t: "11:45", cap: 0 },
      { t: "14:15", cap: 0 }
    ]
  },
];

const bookings = []; // {id,name,operatorId,operatorName,time,party}

// GET /api/tours 
app.get("/api/tours", (req, res) => {
  const data = tours.map(t => ({
    ...t,
    totalRemaining: t.times.reduce((sum, slot) => sum + slot.cap, 0)
  }));
  res.json(data);
});

// POST /api/bookings 
app.post("/api/bookings", (req, res) => {
  const { name, party, operatorId, time } = req.body;
  if (!name || !operatorId || !time || typeof party !== "number") {
    return res.status(400).json({ success: false, error: "Missing required fields" });
  }

  const tour = tours.find(t => t.id === operatorId);
  const slot = tour?.times.find(s => s.t === time);
  if (!tour || !slot) {
    return res.status(400).json({ success: false, error: "Invalid operator or time" });
  }
  if (slot.cap < party) {
    return res.status(400).json({ success: false, error: "Not enough capacity" });
  }

  // Full
  slot.cap -= party;

  // Create booking list
  const booking = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
    name,
    operatorId,
    operatorName: tour.name,
    time,
    party
  };
  bookings.push(booking);

  res.json({
    success: true,
    booking,
    updated: { operatorId, time, cap: slot.cap }
  });
});

// GET /api/bookings 
app.get("/api/bookings", (req, res) => {
  const { name } = req.query;
  const list = name
    ? bookings.filter(b => b.name.trim().toLowerCase() === name.trim().toLowerCase())
    : bookings;
  res.json(list);
});

// DELETE /api/bookings/:id 
app.delete("/api/bookings/:id", (req, res) => {
  const { id } = req.params;
  const idx = bookings.findIndex(b => b.id === id);
  if (idx === -1) return res.status(404).json({ success: false, error: "Booking not found" });

  const b = bookings[idx];
  bookings.splice(idx, 1);

  // Return capacity
  const op = tours.find(t => t.id === b.operatorId);
  const slot = op?.times.find(s => s.t === b.time);
  if (slot) slot.cap += b.party;

  res.json({ success: true, restored: { operatorId: b.operatorId, time: b.time, cap: slot?.cap ?? null } });
});

app.listen(PORT, () => console.log(`✅ Server running on http://localhost:${PORT}`));
