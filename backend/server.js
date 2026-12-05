const express = require("express");
const cors = require("cors");
const { Pool } = require("pg");

const app = express();
const PORT = process.env.PORT || 8080;

// Database configuration read from environment variables with Docker/K8s defaults
const pool = new Pool({
  host: process.env.DB_HOST || "database",
  port: Number(process.env.DB_PORT) || 5432,
  user: process.env.DB_USER || "postgres",
  password: process.env.DB_PASSWORD || "postgres",
  database: process.env.DB_NAME || "lostfound",
});

// Middleware
app.use(cors());
app.use(express.json());

// Simple request logger
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    const duration = Date.now() - start;
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} - ${duration}ms`);
  });
  next();
});

// Sample seed items inserted only when the items table is empty
const SEED_ITEMS = [
  {
    type: "lost",
    title: "Black iPhone 14 in clear case",
    description: "Left on a study table near the quiet zone windows on the 2nd floor.",
    category: "Phone",
    location: "Library",
    date_reported: "2026-12-01",
    contact_name: "Sara Benali",
    contact_info: "sara.benali@campus.edu",
    status: "open",
  },
  {
    type: "found",
    title: "Set of 3 silver keys with blue keychain",
    description: "Found on a bench outside the main entrance. One key has a small tag.",
    category: "Keys",
    location: "Building A",
    date_reported: "2026-12-02",
    contact_name: "Campus Security",
    contact_info: "security@campus.edu / Room A-101",
    status: "open",
  },
  {
    type: "lost",
    title: "Brown leather wallet",
    description: "Contains student ID and bus pass. Lost around lunchtime.",
    category: "Wallet",
    location: "Cafeteria",
    date_reported: "2026-12-02",
    contact_name: "Youssef Amrani",
    contact_info: "+212 600-123456",
    status: "open",
  },
  {
    type: "found",
    title: "Navy blue JanSport backpack",
    description: "Left under seat B14 after the morning algorithms lecture.",
    category: "Bag",
    location: "Lecture Hall B",
    date_reported: "2026-12-03",
    contact_name: "Prof. Martin",
    contact_info: "martin@campus.edu",
    status: "open",
  },
  {
    type: "lost",
    title: "Gray university hoodie (Size M)",
    description: "Forgotten on the bleachers after intramural basketball practice.",
    category: "Clothes",
    location: "Sports Complex",
    date_reported: "2026-12-03",
    contact_name: "Lina Haddad",
    contact_info: "lina.h@campus.edu",
    status: "resolved",
  },
  {
    type: "found",
    title: "Student ID card - Omar K.",
    description: "Picked up near the coffee vending machine in the science wing.",
    category: "Documents",
    location: "Science Building",
    date_reported: "2026-12-04",
    contact_name: "Front Desk",
    contact_info: "desk@campus.edu",
    status: "open",
  },
];

// Create the items table if needed and insert demo data if the table is empty
async function initDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS items (
      id SERIAL PRIMARY KEY,
      type VARCHAR(10) NOT NULL CHECK (type IN ('lost', 'found')),
      title VARCHAR(200) NOT NULL,
      description TEXT DEFAULT '',
      category VARCHAR(50) NOT NULL DEFAULT 'Other',
      location VARCHAR(150) NOT NULL,
      date_reported DATE NOT NULL DEFAULT CURRENT_DATE,
      contact_name VARCHAR(100) DEFAULT '',
      contact_info VARCHAR(150) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
      created_at TIMESTAMP NOT NULL DEFAULT NOW()
    );
  `);

  const countResult = await pool.query("SELECT COUNT(*)::int AS count FROM items");
  if (countResult.rows[0].count === 0) {
    console.log("Items table is empty. Inserting seed data...");
    for (const item of SEED_ITEMS) {
      await pool.query(
        `INSERT INTO items
          (type, title, description, category, location, date_reported, contact_name, contact_info, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          item.type,
          item.title,
          item.description,
          item.category,
          item.location,
          item.date_reported,
          item.contact_name,
          item.contact_info,
          item.status,
        ]
      );
    }
    console.log(`Inserted ${SEED_ITEMS.length} seed items.`);
  }
}

// Retry connecting to PostgreSQL every 3 seconds (up to 20 attempts)
async function connectWithRetry(maxAttempts = 20, delayMs = 3000) {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      await pool.query("SELECT 1");
      console.log("Connected to PostgreSQL database.");
      return;
    } catch (err) {
      console.log(
        `Database connection attempt ${attempt}/${maxAttempts} failed: ${err.message}`
      );
      if (attempt === maxAttempts) {
        throw new Error("Could not connect to PostgreSQL after maximum retries.");
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

// Health check endpoint for Kubernetes liveness/readiness probes
app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});

// GET /api/stats - counts of lost, found, and resolved items
app.get("/api/stats", async (req, res, next) => {
  try {
    const result = await pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE type = 'lost')::int AS lost,
        COUNT(*) FILTER (WHERE type = 'found')::int AS found,
        COUNT(*) FILTER (WHERE status = 'resolved')::int AS resolved,
        COUNT(*)::int AS total
      FROM items
    `);
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// GET /api/items - list items with optional filters (newest first)
app.get("/api/items", async (req, res, next) => {
  try {
    const { type, category, location, status, search } = req.query;
    const conditions = [];
    const values = [];

    if (type) {
      values.push(type);
      conditions.push(`type = $${values.length}`);
    }
    if (category) {
      values.push(category);
      conditions.push(`category = $${values.length}`);
    }
    if (location) {
      values.push(`%${location}%`);
      conditions.push(`location ILIKE $${values.length}`);
    }
    if (status) {
      values.push(status);
      conditions.push(`status = $${values.length}`);
    }
    if (search) {
      values.push(`%${search}%`);
      conditions.push(
        `(title ILIKE $${values.length} OR description ILIKE $${values.length})`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const query = `
      SELECT * FROM items
      ${whereClause}
      ORDER BY created_at DESC, id DESC
    `;

    const result = await pool.query(query, values);
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
});

// GET /api/items/:id - get one item by ID
app.get("/api/items/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid item ID." });
    }

    const result = await pool.query("SELECT * FROM items WHERE id = $1", [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Item not found." });
    }

    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// POST /api/items - create a new lost or found item
app.post("/api/items", async (req, res, next) => {
  try {
    const {
      type,
      title,
      description,
      category,
      location,
      date_reported,
      contact_name,
      contact_info,
    } = req.body;

    // Validate required fields
    if (!type || !["lost", "found"].includes(type)) {
      return res.status(400).json({
        error: "Field 'type' is required and must be 'lost' or 'found'.",
      });
    }
    if (!title || !title.trim()) {
      return res.status(400).json({ error: "Field 'title' is required." });
    }
    if (!location || !location.trim()) {
      return res.status(400).json({ error: "Field 'location' is required." });
    }
    if (!contact_info || !contact_info.trim()) {
      return res.status(400).json({ error: "Field 'contact_info' is required." });
    }

    const result = await pool.query(
      `INSERT INTO items
        (type, title, description, category, location, date_reported, contact_name, contact_info)
       VALUES ($1, $2, $3, $4, $5, COALESCE($6::date, CURRENT_DATE), $7, $8)
       RETURNING *`,
      [
        type,
        title.trim(),
        description ? description.trim() : "",
        category ? category.trim() : "Other",
        location.trim(),
        date_reported || null,
        contact_name ? contact_name.trim() : "",
        contact_info.trim(),
      ]
    );

    res.status(201).json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// PUT /api/items/:id/resolve - mark an item as resolved
app.put("/api/items/:id/resolve", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid item ID." });
    }

    const result = await pool.query(
      "UPDATE items SET status = 'resolved' WHERE id = $1 RETURNING *",
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Item not found." });
    }

    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
});

// DELETE /api/items/:id - delete an item
app.delete("/api/items/:id", async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: "Invalid item ID." });
    }

    const result = await pool.query(
      "DELETE FROM items WHERE id = $1 RETURNING id",
      [id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Item not found." });
    }

    res.json({ message: "Item deleted", id: result.rows[0].id });
  } catch (err) {
    next(err);
  }
});

// Basic error handler
app.use((err, req, res, next) => {
  console.error("Server error:", err);
  res.status(500).json({ error: "Internal server error." });
});

// Start the server only after the database is ready
async function start() {
  try {
    await connectWithRetry();
    await initDatabase();
    app.listen(PORT, () => {
      console.log(`Backend listening on port ${PORT}`);
    });
  } catch (err) {
    console.error("Failed to start backend:", err.message);
    process.exit(1);
  }
}

start();
