require("dotenv").config();
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const session = require("express-session");
const { TelegramClient, Api } = require("telegram");
const { StringSession } = require("telegram/sessions");
const { computeCheck } = require("telegram/Password");

const app = express();
const PORT = process.env.PORT || 3000;

// ==================== MIDDLEWARE ====================
app.use(cors({
  origin: "http://localhost:3000",
  credentials: true,
  methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type"]
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: process.env.SESSION_SECRET || "tg-drive-secret-2024",
  resave: true,
  saveUninitialized: true,
  cookie: { secure: false, httpOnly: true, maxAge: 7 * 24 * 60 * 60 * 1000, sameSite: "lax" }
}));
app.use(express.static(path.join(__dirname, "..")));

// ==================== MULTER ====================
const uploadsDir = path.join(__dirname, "uploads");
if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir, { recursive: true });
const upload = multer({ dest: uploadsDir, limits: { fileSize: 2000 * 1024 * 1024 } });

// ==================== DATABASE ====================
const clients = {};
const fileDatabase = {};
const DB_FILE = path.join(__dirname, "filedb.json");

function loadDB() {
  try {
    if (fs.existsSync(DB_FILE)) {
      Object.assign(fileDatabase, JSON.parse(fs.readFileSync(DB_FILE, "utf8")));
      console.log("✅ Database loaded");
    }
  } catch (e) { console.error("DB load error:", e.message); }
}

function saveDB() {
  try { fs.writeFileSync(DB_FILE, JSON.stringify(fileDatabase, null, 2)); }
  catch (e) { console.error("DB save error:", e.message); }
}

loadDB();

// ==================== HELPERS ====================
function generateId() { return Date.now().toString(36) + Math.random().toString(36).substr(2, 9); }
function formatBytes(b) {
  if (!b) return "0 B";
  const k = 1024, s = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.floor(Math.log(b) / Math.log(k));
  return parseFloat((b / Math.pow(k, i)).toFixed(2)) + " " + s[i];
}

function getFileType(mime, name) {
  if (!mime && !name) return "file";
  const m = (mime || "").toLowerCase();
  if (m.startsWith("image/")) return "image";
  if (m.startsWith("video/")) return "video";
  if (m.startsWith("audio/")) return "audio";
  if (m.includes("pdf")) return "pdf";
  if (m.includes("document") || m.includes("msword") || m.includes("spreadsheet") || m.includes("officedocument") || m.includes("presentation")) return "document";
  if (m.includes("zip") || m.includes("rar") || m.includes("archive") || m.includes("compressed") || m.includes("7z") || m.includes("tar")) return "archive";
  if (m.includes("text") || m.includes("json") || m.includes("xml") || m.includes("javascript") || m.includes("css") || m.includes("html")) return "text";

  if (name) {
    const ext = name.split(".").pop().toLowerCase();
    const map = {
      image: ["jpg", "jpeg", "png", "gif", "bmp", "webp", "svg", "ico", "tiff"],
      video: ["mp4", "mkv", "avi", "mov", "wmv", "flv", "webm", "m4v", "3gp"],
      audio: ["mp3", "wav", "flac", "aac", "ogg", "m4a", "wma", "opus"],
      pdf: ["pdf"],
      document: ["doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "rtf"],
      archive: ["zip", "rar", "7z", "tar", "gz", "bz2", "xz"],
      text: ["txt", "md", "json", "xml", "html", "css", "js", "ts", "py", "java", "c", "cpp", "h", "hpp", "cs", "go", "rb", "php", "sql", "yml", "yaml", "ini", "cfg", "log", "sh", "bat", "ps1", "jsx", "tsx", "vue", "svelte", "rs", "kt", "swift", "dart", "r", "lua", "pl", "scala"]
    };
    for (const [type, exts] of Object.entries(map)) {
      if (exts.includes(ext)) return type;
    }
  }
  return "file";
}

function initUserDB(userId) {
  if (!fileDatabase[userId]) {
    fileDatabase[userId] = {
      files: [],
      folders: [{ id: "root", name: "My Drive", parentId: null, createdDate: new Date().toISOString(), color: "#0088cc" }]
    };
    saveDB();
  }
}

// ==================== CLIENT MANAGEMENT ====================
async function getClient(userId, sessionString) {
  if (clients[userId]?.client) {
    try { await clients[userId].client.getMe(); return clients[userId].client; }
    catch (e) { delete clients[userId]; }
  }
  const client = new TelegramClient(new StringSession(sessionString), parseInt(process.env.API_ID), process.env.API_HASH, { connectionRetries: 5, useWSS: false });
  await client.connect();
  clients[userId] = { client, connectedAt: Date.now() };
  return client;
}

function requireAuth(req, res, next) {
  if (!req.session.userId || !req.session.telegramSession) return res.status(401).json({ error: "Not authenticated" });
  next();
}

async function getTargetPeer(client) {
  const channelId = (process.env.CHANNEL_ID || "").trim();
  if (channelId && channelId !== "your_channel_id_here") {
    try { return { peer: await client.getEntity(channelId), chatId: channelId }; }
    catch (e) { console.log("⚠️ Channel not found, using Saved Messages"); }
  }
  const me = await client.getMe();
  return { peer: "me", chatId: me.id.toString() };
}

// ==================== AUTH ROUTES ====================
app.post("/api/auth/send-code", async (req, res) => {
  try {
    const { phoneNumber } = req.body;
    if (!phoneNumber) return res.status(400).json({ error: "Phone number is required" });
    const client = new TelegramClient(new StringSession(""), parseInt(process.env.API_ID), process.env.API_HASH, { connectionRetries: 5 });
    await client.connect();
    const result = await client.sendCode({ apiId: parseInt(process.env.API_ID), apiHash: process.env.API_HASH }, phoneNumber);
    const tempId = "temp_" + generateId();
    clients[tempId] = { client, phoneNumber, phoneCodeHash: result.phoneCodeHash, createdAt: Date.now() };
    req.session.tempId = tempId;
    req.session.save(() => { });
    res.json({ success: true, sessionId: tempId });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post("/api/auth/verify-code", async (req, res) => {
  try {
    const { sessionId, code, password } = req.body;
    const temp = clients[sessionId];
    if (!temp) return res.status(400).json({ error: "Session expired" });
    const { client, phoneNumber, phoneCodeHash } = temp;
    try {
      await client.invoke(new Api.auth.SignIn({ phoneNumber, phoneCodeHash, phoneCode: code.trim() }));
    } catch (err) {
      if (err.errorMessage === "SESSION_PASSWORD_NEEDED") {
        if (!password) return res.json({ success: false, needPassword: true });
        const pwd = await client.invoke(new Api.account.GetPassword());
        await client.invoke(new Api.auth.CheckPassword({ password: await computeCheck(pwd, password) }));
      } else if (err.errorMessage === "PHONE_CODE_INVALID") return res.status(400).json({ error: "Invalid code" });
      else throw err;
    }
    const me = await client.getMe();
    const savedSession = client.session.save();
    const userId = me.id.toString();
    const userName = me.firstName + (me.lastName ? " " + me.lastName : "");
    const userPhone = me.phone ? "+" + me.phone : phoneNumber;
    req.session.telegramSession = savedSession;
    req.session.userId = userId;
    req.session.userName = userName;
    req.session.userPhone = userPhone;
    req.session.save(() => { });
    clients[userId] = { client, connectedAt: Date.now() };
    delete clients[sessionId];
    initUserDB(userId);
    res.json({ success: true, user: { id: userId, name: userName, phone: userPhone }, telegramSession: savedSession });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post("/api/auth/restore-session", async (req, res) => {
  try {
    const { telegramSession } = req.body;
    if (!telegramSession) return res.status(400).json({ error: "No session" });
    const client = new TelegramClient(new StringSession(telegramSession), parseInt(process.env.API_ID), process.env.API_HASH, { connectionRetries: 5 });
    await client.connect();
    const me = await client.getMe();
    if (!me) return res.status(401).json({ error: "Invalid session" });
    const userId = me.id.toString();
    const userName = me.firstName + (me.lastName ? " " + me.lastName : "");
    const userPhone = me.phone ? "+" + me.phone : "";
    req.session.telegramSession = telegramSession;
    req.session.userId = userId;
    req.session.userName = userName;
    req.session.userPhone = userPhone;
    req.session.save(() => { });
    clients[userId] = { client, connectedAt: Date.now() };
    initUserDB(userId);
    res.json({ success: true, user: { id: userId, name: userName, phone: userPhone } });
  } catch (e) { res.status(401).json({ error: "Session expired" }); }
});

app.get("/api/auth/status", async (req, res) => {
  if (!req.session.userId || !req.session.telegramSession) return res.json({ authenticated: false });
  try {
    if (!clients[req.session.userId]) {
      const client = new TelegramClient(new StringSession(req.session.telegramSession), parseInt(process.env.API_ID), process.env.API_HASH, { connectionRetries: 5 });
      await client.connect();
      clients[req.session.userId] = { client, connectedAt: Date.now() };
    }
    res.json({ authenticated: true, user: { id: req.session.userId, name: req.session.userName, phone: req.session.userPhone } });
  } catch (e) { res.json({ authenticated: false }); }
});

app.post("/api/auth/logout", (req, res) => {
  const uid = req.session.userId;
  if (uid && clients[uid]) { try { clients[uid].client.disconnect(); } catch (e) { } delete clients[uid]; }
  req.session.destroy(() => { });
  res.json({ success: true });
});

// ==================== FILE ROUTES ====================

// Upload single or multiple files
app.post("/api/files/upload", requireAuth, upload.array("files", 50), async (req, res) => {
  const uploadedFiles = [];
  const errors = [];

  try {
    const client = await getClient(req.session.userId, req.session.telegramSession);
    const folderId = req.body.folderId || "root";
    const { peer, chatId } = await getTargetPeer(client);
    const files = req.files || [];

    for (const file of files) {
      try {
        const result = await client.sendFile(peer, {
          file: file.path,
          caption: `🗂 TG-Drive | ${file.originalname}`,
          forceDocument: true,
        });

        const fileEntry = {
          id: generateId(),
          name: file.originalname,
          size: file.size,
          mimeType: file.mimetype,
          folderId,
          messageId: result.id,
          chatId,
          uploadDate: new Date().toISOString(),
          type: getFileType(file.mimetype, file.originalname),
          starred: false,
          trashed: false,
        };

        initUserDB(req.session.userId);
        fileDatabase[req.session.userId].files.push(fileEntry);
        uploadedFiles.push(fileEntry);

        if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
        console.log("✅ Uploaded:", file.originalname);
      } catch (err) {
        errors.push({ name: file.originalname, error: err.message });
        if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
      }
    }

    saveDB();
    res.json({ success: true, files: uploadedFiles, errors });
  } catch (e) {
    // Cleanup all temp files
    (req.files || []).forEach(f => { if (fs.existsSync(f.path)) fs.unlinkSync(f.path); });
    res.status(500).json({ error: e.message });
  }
});

// List files and folders
app.get("/api/files/list", requireAuth, (req, res) => {
  const folderId = req.query.folderId || "root";
  const showTrashed = req.query.trashed === "true";
  const showStarred = req.query.starred === "true";
  const sortBy = req.query.sortBy || "name";
  const sortOrder = req.query.sortOrder || "asc";

  initUserDB(req.session.userId);
  const userData = fileDatabase[req.session.userId];

  let files, folders;

  if (showTrashed) {
    files = userData.files.filter(f => f.trashed);
    folders = [];
  } else if (showStarred) {
    files = userData.files.filter(f => f.starred && !f.trashed);
    folders = [];
  } else {
    files = userData.files.filter(f => f.folderId === folderId && !f.trashed);
    folders = userData.folders.filter(f => f.parentId === folderId);
  }

  // Sort files
  files.sort((a, b) => {
    let valA, valB;
    switch (sortBy) {
      case "name": valA = a.name.toLowerCase(); valB = b.name.toLowerCase(); break;
      case "size": valA = a.size || 0; valB = b.size || 0; break;
      case "date": valA = new Date(a.uploadDate); valB = new Date(b.uploadDate); break;
      case "type": valA = a.type; valB = b.type; break;
      default: valA = a.name.toLowerCase(); valB = b.name.toLowerCase();
    }
    if (sortOrder === "desc") return valA > valB ? -1 : 1;
    return valA > valB ? 1 : -1;
  });

  // Sort folders alphabetically
  folders.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));

  const totalSize = userData.files.filter(f => !f.trashed).reduce((s, f) => s + (f.size || 0), 0);

  // Get current folder info
  const currentFolderInfo = userData.folders.find(f => f.id === folderId) || { id: "root", name: "My Drive" };

  // Build breadcrumb path
  const breadcrumb = [];
  let current = currentFolderInfo;
  while (current) {
    breadcrumb.unshift({ id: current.id, name: current.name });
    current = current.parentId ? userData.folders.find(f => f.id === current.parentId) : null;
  }

  res.json({
    success: true,
    files,
    folders,
    currentFolder: currentFolderInfo,
    breadcrumb,
    storageUsed: totalSize,
    totalFiles: userData.files.filter(f => !f.trashed).length,
    totalFolders: userData.folders.length - 1,
    trashedCount: userData.files.filter(f => f.trashed).length,
  });
});

// Download file
app.get("/api/files/download/:fileId", requireAuth, async (req, res) => {
  try {
    const userData = fileDatabase[req.session.userId];
    if (!userData) return res.status(404).json({ error: "Not found" });
    const file = userData.files.find(f => f.id === req.params.fileId);
    if (!file) return res.status(404).json({ error: "File not found" });

    const client = await getClient(req.session.userId, req.session.telegramSession);
    const me = await client.getMe();
    let targetPeer;
    if (file.chatId === me.id.toString()) targetPeer = "me";
    else { try { targetPeer = await client.getEntity(file.chatId); } catch (e) { targetPeer = "me"; } }

    const messages = await client.getMessages(targetPeer, { ids: [file.messageId] });
    if (!messages?.[0]) return res.status(404).json({ error: "File not found in Telegram" });

    const buffer = await client.downloadMedia(messages[0], {});
    if (!buffer) return res.status(500).json({ error: "Download failed" });

    res.setHeader("Content-Disposition", `attachment; filename="${encodeURIComponent(file.name)}"`);
    res.setHeader("Content-Type", file.mimeType || "application/octet-stream");
    res.setHeader("Content-Length", buffer.length);
    res.send(buffer);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Preview file (stream for images/videos/text)
app.get("/api/files/preview/:fileId", requireAuth, async (req, res) => {
  try {
    const userData = fileDatabase[req.session.userId];
    if (!userData) return res.status(404).json({ error: "Not found" });
    const file = userData.files.find(f => f.id === req.params.fileId);
    if (!file) return res.status(404).json({ error: "File not found" });

    const client = await getClient(req.session.userId, req.session.telegramSession);
    const me = await client.getMe();
    let targetPeer;
    if (file.chatId === me.id.toString()) targetPeer = "me";
    else { try { targetPeer = await client.getEntity(file.chatId); } catch (e) { targetPeer = "me"; } }

    const messages = await client.getMessages(targetPeer, { ids: [file.messageId] });
    if (!messages?.[0]) return res.status(404).json({ error: "Not found in Telegram" });

    const buffer = await client.downloadMedia(messages[0], {});
    if (!buffer) return res.status(500).json({ error: "Preview failed" });

    // Set proper content type for preview
    let contentType = file.mimeType || "application/octet-stream";

    // Fix content types for preview
    const ext = file.name.split(".").pop().toLowerCase();
    const mimeMap = {
      // Images
      jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif",
      webp: "image/webp", svg: "image/svg+xml", bmp: "image/bmp", ico: "image/x-icon",
      // Videos
      mp4: "video/mp4", webm: "video/webm", ogg: "video/ogg", mov: "video/quicktime",
      // Audio
      mp3: "audio/mpeg", wav: "audio/wav", flac: "audio/flac", aac: "audio/aac",
      m4a: "audio/mp4", opus: "audio/opus",
      // Text/Code
      txt: "text/plain", md: "text/markdown", json: "application/json",
      js: "text/javascript", ts: "text/typescript", py: "text/x-python",
      html: "text/html", css: "text/css", xml: "text/xml", yml: "text/yaml",
      yaml: "text/yaml", sql: "text/x-sql", sh: "text/x-shellscript",
      java: "text/x-java", c: "text/x-c", cpp: "text/x-c++", h: "text/x-c",
      cs: "text/x-csharp", go: "text/x-go", rb: "text/x-ruby", php: "text/x-php",
      rs: "text/x-rust", kt: "text/x-kotlin", swift: "text/x-swift",
      dart: "text/x-dart", r: "text/x-r", lua: "text/x-lua",
      jsx: "text/javascript", tsx: "text/typescript", vue: "text/html",
      ini: "text/plain", cfg: "text/plain", log: "text/plain",
      csv: "text/csv", bat: "text/plain", ps1: "text/plain",
      // PDF
      pdf: "application/pdf",
    };

    if (mimeMap[ext]) contentType = mimeMap[ext];

    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Length", buffer.length);
    res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(file.name)}"`);
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.send(buffer);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

// Delete file (move to trash)
app.delete("/api/files/:fileId", requireAuth, (req, res) => {
  const userData = fileDatabase[req.session.userId];
  if (!userData) return res.status(404).json({ error: "Not found" });
  const file = userData.files.find(f => f.id === req.params.fileId);
  if (!file) return res.status(404).json({ error: "File not found" });

  if (req.query.permanent === "true") {
    // Permanent delete
    (async () => {
      try {
        const client = await getClient(req.session.userId, req.session.telegramSession);
        const me = await client.getMe();
        const peer = file.chatId === me.id.toString() ? "me" : await client.getEntity(file.chatId);
        await client.deleteMessages(peer, [file.messageId], { revoke: true });
      } catch (e) { console.error("Telegram delete error:", e.message); }
    })();
    userData.files = userData.files.filter(f => f.id !== req.params.fileId);
  } else {
    // Move to trash
    file.trashed = true;
    file.trashedDate = new Date().toISOString();
    file.originalFolderId = file.folderId;
  }

  saveDB();
  res.json({ success: true });
});

// Restore from trash
app.post("/api/files/:fileId/restore", requireAuth, (req, res) => {
  const userData = fileDatabase[req.session.userId];
  if (!userData) return res.status(404).json({ error: "Not found" });
  const file = userData.files.find(f => f.id === req.params.fileId);
  if (!file) return res.status(404).json({ error: "File not found" });

  file.trashed = false;
  file.folderId = file.originalFolderId || "root";
  delete file.trashedDate;
  delete file.originalFolderId;
  saveDB();
  res.json({ success: true, file });
});

// Empty trash
app.post("/api/files/empty-trash", requireAuth, async (req, res) => {
  const userData = fileDatabase[req.session.userId];
  if (!userData) return res.status(404).json({ error: "Not found" });

  const trashedFiles = userData.files.filter(f => f.trashed);

  try {
    const client = await getClient(req.session.userId, req.session.telegramSession);
    const me = await client.getMe();
    for (const file of trashedFiles) {
      try {
        const peer = file.chatId === me.id.toString() ? "me" : await client.getEntity(file.chatId);
        await client.deleteMessages(peer, [file.messageId], { revoke: true });
      } catch (e) { }
    }
  } catch (e) { }

  userData.files = userData.files.filter(f => !f.trashed);
  saveDB();
  res.json({ success: true, deleted: trashedFiles.length });
});

// Rename file
app.put("/api/files/:fileId/rename", requireAuth, (req, res) => {
  const { name } = req.body;
  const userData = fileDatabase[req.session.userId];
  if (!userData) return res.status(404).json({ error: "Not found" });
  const file = userData.files.find(f => f.id === req.params.fileId);
  if (!file) return res.status(404).json({ error: "File not found" });
  file.name = name.trim();
  saveDB();
  res.json({ success: true, file });
});

// Move file
app.put("/api/files/:fileId/move", requireAuth, (req, res) => {
  const { folderId } = req.body;
  const userData = fileDatabase[req.session.userId];
  if (!userData) return res.status(404).json({ error: "Not found" });
  const file = userData.files.find(f => f.id === req.params.fileId);
  if (!file) return res.status(404).json({ error: "File not found" });
  file.folderId = folderId;
  saveDB();
  res.json({ success: true, file });
});

// Star/Unstar file
app.put("/api/files/:fileId/star", requireAuth, (req, res) => {
  const userData = fileDatabase[req.session.userId];
  if (!userData) return res.status(404).json({ error: "Not found" });
  const file = userData.files.find(f => f.id === req.params.fileId);
  if (!file) return res.status(404).json({ error: "File not found" });
  file.starred = !file.starred;
  saveDB();
  res.json({ success: true, file });
});

// Copy file
app.post("/api/files/:fileId/copy", requireAuth, (req, res) => {
  const { folderId } = req.body;
  const userData = fileDatabase[req.session.userId];
  if (!userData) return res.status(404).json({ error: "Not found" });
  const file = userData.files.find(f => f.id === req.params.fileId);
  if (!file) return res.status(404).json({ error: "File not found" });

  const copy = { ...file, id: generateId(), name: "Copy of " + file.name, folderId: folderId || file.folderId, uploadDate: new Date().toISOString(), starred: false };
  userData.files.push(copy);
  saveDB();
  res.json({ success: true, file: copy });
});

// Bulk operations
app.post("/api/files/bulk", requireAuth, async (req, res) => {
  const { action, ids, folderId } = req.body;
  const userData = fileDatabase[req.session.userId];
  if (!userData) return res.status(404).json({ error: "Not found" });

  let count = 0;
  for (const id of ids) {
    const file = userData.files.find(f => f.id === id);
    if (!file) continue;

    switch (action) {
      case "move":
        file.folderId = folderId;
        count++;
        break;
      case "trash":
        file.trashed = true;
        file.trashedDate = new Date().toISOString();
        file.originalFolderId = file.folderId;
        count++;
        break;
      case "restore":
        file.trashed = false;
        file.folderId = file.originalFolderId || "root";
        count++;
        break;
      case "star":
        file.starred = true;
        count++;
        break;
      case "unstar":
        file.starred = false;
        count++;
        break;
      case "delete":
        try {
          const client = await getClient(req.session.userId, req.session.telegramSession);
          const me = await client.getMe();
          const peer = file.chatId === me.id.toString() ? "me" : await client.getEntity(file.chatId);
          await client.deleteMessages(peer, [file.messageId], { revoke: true });
        } catch (e) { }
        userData.files = userData.files.filter(f => f.id !== id);
        count++;
        break;
    }
  }

  // Handle folder operations
  for (const id of ids) {
    const folder = userData.folders.find(f => f.id === id);
    if (!folder || folder.id === "root") continue;

    switch (action) {
      case "move":
        folder.parentId = folderId;
        count++;
        break;
      case "trash":
        // Move all contents to trash
        const subIds = getAllSubFolderIds(userData, id);
        userData.files.filter(f => subIds.includes(f.folderId)).forEach(f => {
          f.trashed = true;
          f.originalFolderId = f.folderId;
        });
        userData.folders = userData.folders.filter(f => !subIds.includes(f.id) || f.id === "root");
        count++;
        break;
    }
  }

  saveDB();
  res.json({ success: true, affected: count });
});

// Search
app.get("/api/files/search", requireAuth, (req, res) => {
  const q = (req.query.q || "").toLowerCase();
  const type = req.query.type || "";
  initUserDB(req.session.userId);
  let results = fileDatabase[req.session.userId].files.filter(f => !f.trashed);
  if (q) results = results.filter(f => f.name.toLowerCase().includes(q));
  if (type && type !== "all") results = results.filter(f => f.type === type);
  results.sort((a, b) => new Date(b.uploadDate) - new Date(a.uploadDate));
  res.json({ success: true, files: results });
});

// Get file info
app.get("/api/files/:fileId/info", requireAuth, (req, res) => {
  const userData = fileDatabase[req.session.userId];
  if (!userData) return res.status(404).json({ error: "Not found" });
  const file = userData.files.find(f => f.id === req.params.fileId);
  if (!file) return res.status(404).json({ error: "File not found" });

  // Get folder path
  const folder = userData.folders.find(f => f.id === file.folderId);
  res.json({ success: true, file, folder });
});

// ==================== FOLDER ROUTES ====================

function getAllSubFolderIds(userData, parentId) {
  const ids = [parentId];
  userData.folders.filter(f => f.parentId === parentId).forEach(f => ids.push(...getAllSubFolderIds(userData, f.id)));
  return ids;
}

app.post("/api/folders/create", requireAuth, (req, res) => {
  const { name, parentId, color } = req.body;
  if (!name?.trim()) return res.status(400).json({ error: "Folder name required" });
  initUserDB(req.session.userId);
  const userData = fileDatabase[req.session.userId];

  const dup = userData.folders.find(f => f.name.toLowerCase() === name.trim().toLowerCase() && f.parentId === (parentId || "root"));
  if (dup) return res.status(400).json({ error: "Folder already exists" });

  const folder = { id: generateId(), name: name.trim(), parentId: parentId || "root", createdDate: new Date().toISOString(), color: color || "#ffab00" };
  userData.folders.push(folder);
  saveDB();
  res.json({ success: true, folder });
});

app.put("/api/folders/:folderId/rename", requireAuth, (req, res) => {
  const { name, color } = req.body;
  const userData = fileDatabase[req.session.userId];
  if (!userData) return res.status(404).json({ error: "Not found" });
  if (req.params.folderId === "root") return res.status(400).json({ error: "Cannot rename root" });
  const folder = userData.folders.find(f => f.id === req.params.folderId);
  if (!folder) return res.status(404).json({ error: "Folder not found" });
  if (name) folder.name = name.trim();
  if (color) folder.color = color;
  saveDB();
  res.json({ success: true, folder });
});

app.put("/api/folders/:folderId/move", requireAuth, (req, res) => {
  const { parentId } = req.body;
  const userData = fileDatabase[req.session.userId];
  if (!userData) return res.status(404).json({ error: "Not found" });
  const folder = userData.folders.find(f => f.id === req.params.folderId);
  if (!folder) return res.status(404).json({ error: "Folder not found" });

  // Prevent moving folder into itself or its children
  const subIds = getAllSubFolderIds(userData, folder.id);
  if (subIds.includes(parentId)) return res.status(400).json({ error: "Cannot move folder into itself" });

  folder.parentId = parentId || "root";
  saveDB();
  res.json({ success: true, folder });
});

app.delete("/api/folders/:folderId", requireAuth, async (req, res) => {
  const userData = fileDatabase[req.session.userId];
  if (!userData) return res.status(404).json({ error: "Not found" });
  const folderId = req.params.folderId;
  if (folderId === "root") return res.status(400).json({ error: "Cannot delete root" });

  const allIds = getAllSubFolderIds(userData, folderId);
  const filesToDelete = userData.files.filter(f => allIds.includes(f.folderId));

  try {
    const client = await getClient(req.session.userId, req.session.telegramSession);
    const me = await client.getMe();
    for (const file of filesToDelete) {
      try {
        const peer = file.chatId === me.id.toString() ? "me" : await client.getEntity(file.chatId);
        await client.deleteMessages(peer, [file.messageId], { revoke: true });
      } catch (e) { }
    }
  } catch (e) { }

  userData.files = userData.files.filter(f => !allIds.includes(f.folderId));
  userData.folders = userData.folders.filter(f => !allIds.includes(f.id));
  saveDB();
  res.json({ success: true });
});

app.get("/api/folders/all", requireAuth, (req, res) => {
  initUserDB(req.session.userId);
  const folders = fileDatabase[req.session.userId].folders;

  // Build tree structure
  function buildTree(parentId) {
    return folders.filter(f => f.parentId === parentId).map(f => ({
      ...f,
      children: buildTree(f.id)
    }));
  }

  res.json({ success: true, folders, tree: buildTree(null) });
});

// ==================== STORAGE INFO ====================
app.get("/api/storage/info", requireAuth, (req, res) => {
  initUserDB(req.session.userId);
  const data = fileDatabase[req.session.userId];
  const activeFiles = data.files.filter(f => !f.trashed);
  const totalSize = activeFiles.reduce((s, f) => s + (f.size || 0), 0);
  const typeStats = {};
  activeFiles.forEach(f => { typeStats[f.type] = (typeStats[f.type] || 0) + (f.size || 0); });
  res.json({
    success: true,
    totalFiles: activeFiles.length,
    totalFolders: data.folders.length - 1,
    totalSize,
    totalSizeFormatted: formatBytes(totalSize),
    typeStats,
    starredCount: activeFiles.filter(f => f.starred).length,
    trashedCount: data.files.filter(f => f.trashed).length,
  });
});

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", uptime: process.uptime(), clients: Object.keys(clients).filter(k => !k.startsWith("temp_")).length });
});

// Cleanup temp clients
setInterval(() => {
  const now = Date.now();
  Object.keys(clients).forEach(k => {
    if (k.startsWith("temp_") && now - (clients[k].createdAt || 0) > 600000) {
      try { clients[k].client.disconnect(); } catch (e) { }
      delete clients[k];
    }
  });
}, 300000);

app.get("*", (req, res) => { res.sendFile(path.join(__dirname, "..", "index.html")); });

app.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════╗
║       🚀 Telegram Drive Server          ║
║       http://localhost:${PORT}              ║
╚══════════════════════════════════════════╝
  `);
});