# Complete Telegram Drive - App Workflow

---

## Big Picture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                     YOUR COMPUTER                               │
│                                                                 │
│  ┌─────────────┐         ┌─────────────────────────────────┐   │
│  │   Browser   │ ◄─────► │     Node.js Server              │   │
│  │  (Frontend) │  HTTP   │     (server.js)                 │   │
│  │             │         │     Port 3000                   │   │
│  └─────────────┘         └──────────────┬──────────────────┘   │
│                                         │                       │
└─────────────────────────────────────────┼───────────────────────┘
                                          │ Telegram API
                                          ▼
                          ┌───────────────────────────────┐
                          │      TELEGRAM SERVERS         │
                          │   (Actual file storage)       │
                          │   Your Channel / Saved Msgs   │
                          └───────────────────────────────┘
```

---

## Part 1: App Startup Flow

```
User opens http://localhost:3000
           │
           ▼
┌─────────────────────┐
│   Browser loads     │
│   index.html        │
│   style.css         │
│   app.js            │
└────────┬────────────┘
         │
         ▼
┌─────────────────────┐
│  app.js starts      │
│  checkAuth()        │
│  function runs      │
└────────┬────────────┘
         │
         ▼
┌─────────────────────────────────────────────┐
│         CHECK 1: Server Session             │
│  GET /api/auth/status                       │
│                                             │
│  Server checks req.session.userId           │
│  Is there an active server session?         │
└────────┬──────────────┬──────────────────────┘
         │ YES          │ NO
         ▼              ▼
┌──────────────┐  ┌─────────────────────────────┐
│  Show App    │  │  CHECK 2: localStorage       │
│  Load Files  │  │                              │
│  ✅ Done     │  │  Is "tgDrive" key present?   │
└──────────────┘  └────────┬──────────┬──────────┘
                           │ YES      │ NO
                           ▼          ▼
              ┌─────────────────┐  ┌────────────┐
              │ Restore Session │  │ Show Login │
              │ POST            │  │ Screen     │
              │ /api/auth/      │  │ ✅ Done    │
              │ restore-session │  └────────────┘
              └────────┬────────┘
                       │
              ┌────────┴────────┐
              │ SUCCESS         │ FAIL
              ▼                 ▼
        ┌──────────┐    ┌────────────┐
        │ Show App │    │ Show Login │
        │ ✅ Done  │    │ Screen     │
        └──────────┘    └────────────┘
```

---

## Part 2: Login / Authentication Flow

```
User enters phone number: +91XXXXXXXXXX
              │
              ▼
┌─────────────────────────────────────────┐
│  STEP 1: Send Code                      │
│                                         │
│  Browser → POST /api/auth/send-code     │
│  Body: { phoneNumber: "+91XXXXXXXXXX" } │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  Server creates TelegramClient          │
│  Connects to Telegram servers           │
│  Calls client.sendCode(phoneNumber)     │
│  Telegram sends OTP to your app         │
│                                         │
│  Server stores:                         │
│  clients["temp_xxx"] = {                │
│    client,                              │
│    phoneNumber,                         │
│    phoneCodeHash  ← Important!          │
│  }                                      │
│                                         │
│  Returns: { sessionId: "temp_xxx" }     │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  User opens Telegram app                │
│  Sees code: 12345                       │
│  Types code in browser                  │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  STEP 2: Verify Code                    │
│                                         │
│  Browser → POST /api/auth/verify-code   │
│  Body: {                                │
│    sessionId: "temp_xxx",               │
│    code: "12345"                        │
│  }                                      │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  Server calls:                          │
│  client.invoke(Api.auth.SignIn({        │
│    phoneNumber,                         │
│    phoneCodeHash,   ← matches code      │
│    phoneCode: "12345"                   │
│  }))                                    │
└────────┬────────────────┬───────────────┘
         │ SUCCESS        │ FAIL (2FA)
         ▼                ▼
┌──────────────┐  ┌───────────────────────┐
│ Get user info│  │ Ask for 2FA password   │
│ Save session │  │ Verify with Telegram   │
│ string       │  └───────────────────────┘
└──────┬───────┘
       │
       ▼
┌─────────────────────────────────────────┐
│  Server saves to:                       │
│                                         │
│  1. req.session (server memory)         │
│     session.userId = "123456789"        │
│     session.telegramSession = "ABC..."  │
│     session.userName = "John"           │
│                                         │
│  2. Returns telegramSession to browser  │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  Browser saves to localStorage:         │
│                                         │
│  localStorage["tgDrive"] = {            │
│    user: { id, name, phone },           │
│    session: "ABC...",  ← Session string │
│    at: 1234567890      ← Timestamp      │
│  }                                      │
│                                         │
│  Valid for 30 days!                     │
└──────────────────┬──────────────────────┘
                   │
                   ▼
              ✅ Logged In!
              Show Main App
```

---

## Part 3: File Upload Flow

```
User clicks "Upload" or drops files
              │
              ▼
┌─────────────────────────────────────────┐
│  Browser selects files                  │
│  handleUpload(event) runs               │
│                                         │
│  Creates FormData:                      │
│  formData.append("files", file)         │
│  formData.append("folderId", "root")    │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  XHR request with progress tracking:    │
│                                         │
│  POST /api/files/upload                 │
│  Content-Type: multipart/form-data      │
│                                         │
│  Upload progress bar updates:           │
│  0% → 25% → 50% → 75% → 100%           │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  Server receives file                   │
│  Multer saves to:                       │
│  server/uploads/abc123  (temp file)     │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  Server checks CHANNEL_ID in .env       │
│                                         │
│  CHANNEL_ID set?                        │
│  ├── YES → Upload to Channel            │
│  └── NO  → Upload to Saved Messages     │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  client.sendFile(targetPeer, {          │
│    file: "server/uploads/abc123",       │
│    caption: "🗂 TG-Drive | file.pdf",   │
│    forceDocument: true                  │
│  })                                     │
│                                         │
│  File goes to Telegram servers!         │
│  Returns: { id: 9876 }  ← message ID   │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  Server saves to filedb.json:           │
│                                         │
│  {                                      │
│    id: "abc123",                        │
│    name: "document.pdf",                │
│    size: 2048000,                       │
│    messageId: 9876,  ← Telegram msg ID  │
│    chatId: "-1001234567890",            │
│    folderId: "root",                    │
│    type: "pdf",                         │
│    uploadDate: "2024-01-01"             │
│  }                                      │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  Temp file deleted from server/uploads/ │
│  Response sent to browser               │
│  File appears in the drive UI           │
└──────────────────┬──────────────────────┘
                   │
                   ▼
                ✅ Upload Complete!
```

---

## Part 4: File Download Flow

```
User clicks Download button
              │
              ▼
┌─────────────────────────────────────────┐
│  Browser calls:                         │
│  downloadFile("abc123", "file.pdf")     │
│                                         │
│  GET /api/files/download/abc123         │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  Server looks up filedb.json            │
│  Finds: {                               │
│    messageId: 9876,                     │
│    chatId: "-1001234567890"             │
│  }                                      │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  Server calls Telegram:                 │
│                                         │
│  messages = client.getMessages(         │
│    channel,                             │
│    { ids: [9876] }                      │
│  )                                      │
│                                         │
│  Gets the message that has the file     │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  buffer = client.downloadMedia(         │
│    messages[0]                          │
│  )                                      │
│                                         │
│  Downloads file from Telegram           │
│  into server RAM as buffer              │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  Server sends buffer to browser:        │
│                                         │
│  res.setHeader("Content-Disposition",   │
│    "attachment; filename=file.pdf")     │
│  res.send(buffer)                       │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  Browser receives buffer                │
│  Creates blob URL                       │
│  Triggers auto-download                 │
│  File saved to Downloads folder         │
└──────────────────┬──────────────────────┘
                   │
                   ▼
                ✅ Downloaded!
```

---

## Part 5: File Preview Flow

```
User double-clicks a file
              │
              ▼
┌─────────────────────────────────────────┐
│  previewFile("abc123") runs             │
│  Preview modal opens                    │
│  Shows loading spinner                  │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  GET /api/files/preview/abc123          │
│                                         │
│  Server downloads file from Telegram    │
│  Returns with correct Content-Type      │
└──────────────────┬──────────────────────┘
                   │
         Check file type:
         ┌──────────────────────────────────────────┐
         │                                          │
         ▼          ▼          ▼         ▼         ▼
    ┌─────────┐ ┌───────┐ ┌──────┐ ┌───────┐ ┌────────┐
    │  Image  │ │ Video │ │Audio │ │  PDF  │ │ Code/  │
    │         │ │       │ │      │ │       │ │  Text  │
    │<img src>│ │<video>│ │<aud> │ │<iframe│ │<pre>   │
    │         │ │player │ │plyr  │ │>      │ │syntax  │
    └────┬────┘ └───┬───┘ └──┬───┘ └───┬───┘ └───┬────┘
         │          │         │          │          │
         └──────────┴─────────┴──────────┴──────────┘
                              │
                              ▼
                   ✅ Preview shown in modal!
                   
                   Arrow keys → Navigate files
                   ESC → Close preview
                   Download button → Save file
```

---

## Part 6: Folder System Flow

```
┌─────────────────────────────────────────┐
│  FOLDER STRUCTURE in filedb.json:       │
│                                         │
│  folders: [                             │
│    { id: "root", parentId: null },      │
│    { id: "abc", parentId: "root" },     │
│    { id: "def", parentId: "abc"  },     │
│  ]                                      │
│                                         │
│  files: [                               │
│    { id: "f1", folderId: "root" },      │
│    { id: "f2", folderId: "abc"  },      │
│    { id: "f3", folderId: "def"  },      │
│  ]                                      │
└─────────────────────────────────────────┘

Visual Tree:
━━━━━━━━━━━
📁 My Drive (root)
├── 📄 f1
├── 📁 abc
│   ├── 📄 f2
│   └── 📁 def
│       └── 📄 f3

Navigation:
━━━━━━━━━━
User clicks folder "abc"
→ navFolder("abc")
→ loadFiles("abc")
→ GET /api/files/list?folderId=abc
→ Returns: folders where parentId=abc
           files where folderId=abc
→ Breadcrumb: My Drive › abc

User clicks breadcrumb "My Drive"
→ navFolder("root")
→ Goes back to root
```

---

## Part 7: Move Files/Folders Flow

```
User right-clicks file → "Move to"
              │
              ▼
┌─────────────────────────────────────────┐
│  GET /api/folders/all                   │
│  Gets all folders                       │
│  Shows folder tree in modal             │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  Folder Tree shown:                     │
│  📁 My Drive                            │
│  ├── 📁 Photos                          │
│  ├── 📁 Videos                          │
│  └── 📁 Documents                       │
│                                         │
│  User clicks "Documents"                │
│  moveTargetId = "documents_folder_id"   │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  User clicks "Move Here"                │
│                                         │
│  PUT /api/files/abc123/move             │
│  Body: { folderId: "documents_id" }     │
│                                         │
│  Server updates filedb.json:            │
│  file.folderId = "documents_id"         │
└──────────────────┬──────────────────────┘
                   │
                   ▼
                ✅ File moved!
    (Note: actual file stays in Telegram,
     only folderId changes in filedb.json)
```

---

## Part 8: Trash System Flow

```
User clicks "Move to Trash"
              │
              ▼
┌─────────────────────────────────────────┐
│  DELETE /api/files/abc123               │
│  (without ?permanent=true)              │
│                                         │
│  Server sets in filedb.json:            │
│  file.trashed = true                    │
│  file.trashedDate = "2024-01-01"        │
│  file.originalFolderId = "root"         │
│                                         │
│  File still exists in Telegram!         │
└──────────────────┬──────────────────────┘
                   │
        ┌──────────┴─────────┐
        │                    │
        ▼                    ▼
┌──────────────┐    ┌──────────────────────┐
│  Restore     │    │  Empty Trash         │
│              │    │  (Permanent Delete)  │
│  POST        │    │                      │
│  /restore    │    │  POST                │
│              │    │  /files/empty-trash  │
│  file.trashed│    │                      │
│  = false     │    │  Deletes from        │
│  Back to     │    │  Telegram server     │
│  original    │    │  AND filedb.json     │
│  folder      │    │                      │
└──────────────┘    └──────────────────────┘
```

---

## Part 9: Search Flow

```
User types "photo" in search box
              │
              ▼
┌─────────────────────────────────────────┐
│  300ms debounce timer                   │
│  (waits for user to stop typing)        │
└──────────────────┬──────────────────────┘
                   │
                   ▼
┌─────────────────────────────────────────┐
│  GET /api/files/search?q=photo          │
│                                         │
│  Server searches filedb.json:           │
│  files.filter(f =>                      │
│    f.name.toLowerCase()                 │
│    .includes("photo")                   │
│  )                                      │
│                                         │
│  Returns matching files                 │
│  (searches ALL folders at once)         │
└──────────────────┬──────────────────────┘
                   │
                   ▼
           ✅ Results shown!
```

---

## Part 10: Session Persistence Flow

```
First Login:
━━━━━━━━━━
Login → Server creates session
      → Returns telegramSession string
      → Browser saves to localStorage
      → Session valid 30 days

Browser Closed & Reopened:
━━━━━━━━━━━━━━━━━━━━━━━━━
Open browser
→ checkAuth() runs
→ Server session = EXPIRED (server restarted)
→ Check localStorage
→ Found! session string exists
→ POST /api/auth/restore-session
→ Server creates new TelegramClient
→ Connects to Telegram with saved string
→ Verifies session still valid
→ Creates new server session
→ Returns user info
→ Show app automatically
→ ✅ No login needed!

Server Restart:
━━━━━━━━━━━━━
Server restarts
→ All clients{} cleared from memory
→ All req.session{} cleared
→ User opens browser
→ localStorage still has session
→ Auto-restore happens
→ ✅ Seamless reconnect!

Logout:
━━━━━━
Click logout
→ POST /api/auth/logout
→ Server destroys session
→ Browser clears localStorage
→ Show login screen
→ ✅ Fully logged out!
```

---

## Part 11: Data Storage Map

```
┌────────────────────────────────────────────────────────────┐
│                    WHERE DATA LIVES                         │
├────────────────┬───────────────────────────────────────────┤
│  Data          │  Storage Location                         │
├────────────────┼───────────────────────────────────────────┤
│  Actual Files  │  Telegram Servers (Forever)               │
├────────────────┼───────────────────────────────────────────┤
│  File Names    │  server/filedb.json                       │
│  File Sizes    │                                           │
│  Folder Names  │                                           │
│  Message IDs   │                                           │
│  Upload Dates  │                                           │
├────────────────┼───────────────────────────────────────────┤
│  Telegram      │  Browser localStorage                     │
│  Session String│  (Survives browser close)                 │
├────────────────┼───────────────────────────────────────────┤
│  Server Session│  Node.js Memory (req.session)             │
│                │  (Lost on server restart)                 │
├────────────────┼───────────────────────────────────────────┤
│  Temp Files    │  server/uploads/ folder                   │
│  During Upload │  (Auto deleted after upload)              │
└────────────────┴───────────────────────────────────────────┘
```

---

## Part 12: Complete API Routes Map

```
AUTH:
━━━━
POST /api/auth/send-code        → Send OTP to Telegram
POST /api/auth/verify-code      → Verify OTP, get session
POST /api/auth/restore-session  → Auto-login from localStorage
GET  /api/auth/status           → Check if logged in
POST /api/auth/logout           → Clear session

FILES:
━━━━━
POST   /api/files/upload          → Upload files to Telegram
GET    /api/files/list            → Get files in folder
GET    /api/files/download/:id    → Download file from Telegram
GET    /api/files/preview/:id     → Preview file in browser
DELETE /api/files/:id             → Move to trash
DELETE /api/files/:id?permanent   → Delete forever
POST   /api/files/:id/restore     → Restore from trash
PUT    /api/files/:id/rename      → Rename file
PUT    /api/files/:id/move        → Move to folder
PUT    /api/files/:id/star        → Star/unstar
POST   /api/files/:id/copy        → Copy file
GET    /api/files/:id/info        → Get file details
POST   /api/files/bulk            → Bulk operations
POST   /api/files/empty-trash     → Empty all trash
GET    /api/files/search          → Search files

FOLDERS:
━━━━━━━
POST   /api/folders/create        → Create folder
PUT    /api/folders/:id/rename    → Rename folder
PUT    /api/folders/:id/move      → Move folder
DELETE /api/folders/:id           → Delete folder+contents
GET    /api/folders/all           → Get all folders (tree)

STORAGE:
━━━━━━━
GET    /api/storage/info          → Storage statistics
GET    /api/health                → Server health check
```

---

## Part 13: Technology Stack

```
FRONTEND:
━━━━━━━━
HTML5          → Structure
CSS3           → Styling (dark theme)
Vanilla JS     → All logic (no framework)
localStorage   → Session persistence
XHR            → File upload with progress
Fetch API      → All other API calls

BACKEND:
━━━━━━━
Node.js        → Runtime
Express.js     → Web server & routing
Multer         → Handle file uploads
express-session→ Server-side sessions
GramJS         → Telegram API library
dotenv         → Environment variables

STORAGE:
━━━━━━━
Telegram API   → Actual file storage
filedb.json    → File metadata database
localStorage   → Auth session (browser)
```

---

## Part 14: Request-Response Cycle

```
Every API call follows this path:

Browser                Server              Telegram
  │                      │                    │
  │  HTTP Request        │                    │
  │─────────────────────►│                    │
  │                      │                    │
  │                      │ Check Auth         │
  │                      │ (requireAuth)      │
  │                      │                    │
  │                      │ Telegram API Call  │
  │                      │───────────────────►│
  │                      │                    │
  │                      │◄───────────────────│
  │                      │ Response           │
  │                      │                    │
  │                      │ Update filedb.json │
  │                      │                    │
  │◄─────────────────────│                    │
  │  JSON Response       │                    │
  │                      │                    │
  ▼                      │                    │
Update UI               │                    │
```

> ✅ **The app works as a bridge between your browser and Telegram servers. Your browser talks to the Node.js server, and the Node.js server talks to Telegram using your account credentials. Files are stored permanently on Telegram's servers, while only metadata (names, IDs, folder structure) is stored locally in `filedb.json`.**