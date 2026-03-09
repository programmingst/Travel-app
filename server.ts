import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import cookieParser from "cookie-parser";
import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const JWT_SECRET = process.env.JWT_SECRET || "your-secret-key-here";
const db = new Database("vagabond.db");

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS preferences (
    user_id INTEGER PRIMARY KEY,
    interests TEXT, -- JSON array
    cuisine_pref TEXT,
    price_pref TEXT,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    query TEXT,
    result_text TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS bookmarks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    title TEXT,
    uri TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS itineraries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    destination TEXT,
    content TEXT,
    image_url TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());
  app.use(cookieParser());

  // Auth Middleware
  const authenticateToken = (req: any, res: any, next: any) => {
    const token = req.cookies.token;
    if (!token) return res.status(401).json({ error: "Unauthorized" });

    jwt.verify(token, JWT_SECRET, (err: any, user: any) => {
      if (err) return res.status(403).json({ error: "Forbidden" });
      req.user = user;
      next();
    });
  };

  // Auth Routes
  app.post("/api/auth/signup", async (req, res) => {
    const { email, password, name } = req.body;
    try {
      const hashedPassword = await bcrypt.hash(password, 10);
      const stmt = db.prepare("INSERT INTO users (email, password, name) VALUES (?, ?, ?)");
      const result = stmt.run(email, hashedPassword, name);
      const userId = result.lastInsertRowid;
      
      // Create default preferences
      db.prepare("INSERT INTO preferences (user_id, interests) VALUES (?, ?)").run(userId, JSON.stringify([]));

      const token = jwt.sign({ id: userId, email, name }, JWT_SECRET);
      res.cookie("token", token, { httpOnly: true, secure: true, sameSite: "none" });
      res.json({ user: { id: userId, email, name } });
    } catch (err: any) {
      if (err.message.includes("UNIQUE constraint failed")) {
        return res.status(400).json({ error: "Email already exists" });
      }
      res.status(500).json({ error: "Signup failed" });
    }
  });

  app.post("/api/auth/login", async (req, res) => {
    const { email, password } = req.body;
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email) as any;
    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(400).json({ error: "Invalid credentials" });
    }

    const token = jwt.sign({ id: user.id, email: user.email, name: user.name }, JWT_SECRET);
    res.cookie("token", token, { httpOnly: true, secure: true, sameSite: "none" });
    res.json({ user: { id: user.id, email: user.email, name: user.name } });
  });

  app.post("/api/auth/logout", (req, res) => {
    res.clearCookie("token");
    res.json({ message: "Logged out" });
  });

  app.get("/api/auth/me", authenticateToken, (req: any, res) => {
    res.json({ user: req.user });
  });

  // Profile Routes
  app.get("/api/profile/preferences", authenticateToken, (req: any, res) => {
    const prefs = db.prepare("SELECT * FROM preferences WHERE user_id = ?").get(req.user.id) as any;
    if (prefs) {
      prefs.interests = JSON.parse(prefs.interests || "[]");
    }
    res.json(prefs || { interests: [] });
  });

  app.post("/api/profile/preferences", authenticateToken, (req: any, res) => {
    const { interests, cuisine_pref, price_pref } = req.body;
    db.prepare("UPDATE preferences SET interests = ?, cuisine_pref = ?, price_pref = ? WHERE user_id = ?")
      .run(JSON.stringify(interests), cuisine_pref, price_pref, req.user.id);
    res.json({ message: "Preferences updated" });
  });

  app.get("/api/profile/history", authenticateToken, (req: any, res) => {
    const history = db.prepare("SELECT * FROM history WHERE user_id = ? ORDER BY created_at DESC LIMIT 20").all(req.user.id);
    res.json(history);
  });

  app.post("/api/profile/history", authenticateToken, (req: any, res) => {
    const { query, result_text } = req.body;
    db.prepare("INSERT INTO history (user_id, query, result_text) VALUES (?, ?, ?)")
      .run(req.user.id, query, result_text);
    res.json({ message: "History saved" });
  });

  app.get("/api/profile/bookmarks", authenticateToken, (req: any, res) => {
    const bookmarks = db.prepare("SELECT * FROM bookmarks WHERE user_id = ? ORDER BY created_at DESC").all(req.user.id);
    res.json(bookmarks);
  });

  app.post("/api/profile/bookmarks", authenticateToken, (req: any, res) => {
    const { title, uri } = req.body;
    db.prepare("INSERT INTO bookmarks (user_id, title, uri) VALUES (?, ?, ?)")
      .run(req.user.id, title, uri);
    res.json({ message: "Bookmark saved" });
  });

  app.delete("/api/profile/bookmarks/:id", authenticateToken, (req: any, res) => {
    db.prepare("DELETE FROM bookmarks WHERE id = ? AND user_id = ?").run(req.params.id, req.user.id);
    res.json({ message: "Bookmark deleted" });
  });

  app.get("/api/profile/itineraries", authenticateToken, (req: any, res) => {
    const itineraries = db.prepare("SELECT * FROM itineraries WHERE user_id = ? ORDER BY created_at DESC").all(req.user.id);
    res.json(itineraries);
  });

  app.post("/api/profile/itineraries", authenticateToken, (req: any, res) => {
    const { destination, content, image_url } = req.body;
    db.prepare("INSERT INTO itineraries (user_id, destination, content, image_url) VALUES (?, ?, ?, ?)")
      .run(req.user.id, destination, content, image_url);
    res.json({ message: "Itinerary saved" });
  });

  app.delete("/api/profile/itineraries/:id", authenticateToken, (req: any, res) => {
    db.prepare("DELETE FROM itineraries WHERE id = ? AND user_id = ?").run(req.params.id, req.user.id);
    res.json({ message: "Itinerary deleted" });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
