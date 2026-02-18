console.log("🔥 server.js started");

const express = require("express");
const cors = require("cors");
const bodyParser = require("body-parser");
const mysql = require("mysql2");

const app = express();

app.use(cors());
app.use(bodyParser.json({ limit: "20mb" }));

// ================= DATABASE CONNECTION =================
const db = mysql.createConnection({
  host: "localhost",
  user: "root",
  password: "root",
  database: "vconnect"
});

db.connect((err) => {
  if (err) {
    console.error("❌ MySQL Connection Failed:", err);
  } else {
    console.log("✅ MySQL Connected");
  }
});

// ================= OTP STORE =================
const otpStore = {};

// =====================================================
// ================= AUTH SECTION ======================
// =====================================================

// REGISTER
app.post("/api/register", (req, res) => {
  const { mobile, password, full_name } = req.body;

  const sql = `
    INSERT INTO users (mobile, password, role, full_name, first_login)
    VALUES (?, ?, 'citizen', ?, TRUE)
  `;

  db.query(sql, [mobile, password, full_name], (err) => {
    if (err) {
      console.log(err);
      return res.status(500).json({ error: "User exists or DB error" });
    }

    res.json({ success: true });
  });
});

// LOGIN
app.post("/api/login", (req, res) => {
  const { mobile, password } = req.body;

  db.query(
    "SELECT * FROM users WHERE mobile=? AND password=?",
    [mobile, password],
    (err, result) => {
      if (err) return res.status(500).json({ error: err });

      if (result.length === 0) {
        return res.json({ success: false });
      }

      const user = result[0];

      res.json({
        success: true,
        role: user.role,
        first_login: user.first_login
      });
    }
  );
});

// =====================================================
// ================= PROFILE SECTION ===================
// =====================================================

// GET PROFILE
app.get("/api/profile/:mobile", (req, res) => {
  const mobile = req.params.mobile;

  db.query("SELECT * FROM users WHERE mobile=?", [mobile], (err, result) => {
    if (err) return res.status(500).json({ error: err });
    res.json(result[0] || {});
  });
});

// UPDATE PROFILE
app.post("/api/update-profile", (req, res) => {
  const {
    full_name,
    mobile,
    village,
    mandal,
    district,
    aadhaar,
    profile_image
  } = req.body;

  const sql = `
    UPDATE users
    SET full_name=?, village=?, mandal=?, district=?, 
        aadhaar=?, profile_image=?, first_login=FALSE
    WHERE mobile=?
  `;

  db.query(
    sql,
    [full_name, village, mandal, district, aadhaar, profile_image, mobile],
    (err) => {
      if (err) {
        console.log(err);
        return res.status(500).json({ error: "DB error" });
      }

      res.json({ success: true });
    }
  );
});

// =====================================================
// ================= OTP SECTION =======================
// =====================================================

app.post("/api/send-otp", (req, res) => {
  const { mobile } = req.body;

  const otp = Math.floor(100000 + Math.random() * 900000);
  otpStore[mobile] = otp;

  console.log("📲 OTP for", mobile, "=", otp);

  res.json({ success: true });
});

app.post("/api/verify-otp", (req, res) => {
  const { mobile, otp } = req.body;

  if (otpStore[mobile] == otp) {
    delete otpStore[mobile];
    res.json({ verified: true });
  } else {
    res.json({ verified: false });
  }
});

// =====================================================
// ================= COMPLAINT SECTION =================
// =====================================================

// ADD COMPLAINT
app.post("/api/complaints/add", (req, res) => {
  const {
    complaint_id,
    user_mobile,
    type,
    location,
    description,
    image
  } = req.body;

  const sql = `
    INSERT INTO complaints
    (complaint_id, user_mobile, type, location, description, image, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'Pending', NOW())
  `;

  db.query(
    sql,
    [complaint_id, user_mobile, type, location, description, image],
    (err) => {
      if (err) {
        console.log(err);
        return res.status(500).json({ error: "Insert failed" });
      }

      console.log("✅ Complaint inserted into MySQL");
      res.json({ success: true });
    }
  );
});

// GET USER COMPLAINTS
app.get("/api/complaints/user/:mobile", (req, res) => {
  const mobile = req.params.mobile;

  db.query(
    "SELECT * FROM complaints WHERE user_mobile=? ORDER BY created_at DESC",
    [mobile],
    (err, result) => {
      if (err) return res.status(500).json({ error: err });
      res.json(result);
    }
  );
});

// =====================================================
// ================= ADMIN SECTION =====================
// =====================================================

// GET ALL COMPLAINTS
app.get("/api/admin/complaints", (req, res) => {
  db.query(
    "SELECT * FROM complaints ORDER BY created_at DESC",
    (err, result) => {
      if (err) return res.status(500).json({ error: err });
      res.json(result);
    }
  );
});

// UPDATE STATUS
app.put("/api/admin/update/:complaint_id", (req, res) => {
  const complaintId = req.params.complaint_id;
  const { status } = req.body;

  db.query(
    "UPDATE complaints SET status=? WHERE complaint_id=?",
    [status, complaintId],
    (err) => {
      if (err) return res.status(500).json({ error: err });
      res.json({ success: true });
    }
  );
});

// ADMIN ANALYTICS
app.get("/api/admin/analytics", async (req, res) => {
  try {
    const [rows] = await db.promise().query(`
      SELECT 
        COUNT(*) as total,
        SUM(status='Pending') as pending,
        SUM(status='In Progress') as inProgress,
        SUM(status='Resolved') as resolved
      FROM complaints
    `);

    res.json(rows[0]);
  } catch (err) {
    res.status(500).json({ error: err });
  }
});

// ADMIN - GET CITIZENS WITH COMPLAINT COUNT
app.get("/api/admin/citizens", (req, res) => {
  const sql = `
    SELECT 
      u.id,
      u.full_name,
      u.mobile,
      u.village,
      u.mandal,
      u.district,
      COUNT(c.id) AS complaint_count
    FROM users u
    LEFT JOIN complaints c 
      ON u.mobile = c.user_mobile
    WHERE u.role = 'citizen'
    GROUP BY u.id
  `;

  db.query(sql, (err, results) => {
    if (err) return res.status(500).json({ error: err });
    res.json(results);
  });
});

// USER DASHBOARD STATS
app.get("/api/dashboard/stats/:mobile", (req, res) => {
  const mobile = req.params.mobile;

  const sql = `
    SELECT 
      COUNT(*) AS total,
      SUM(status='Pending') AS pending,
      SUM(status='In Progress') AS progress,
      SUM(status='Resolved') AS resolved
    FROM complaints
    WHERE user_mobile = ?
  `;

  db.query(sql, [mobile], (err, result) => {
    if (err) return res.status(500).json({ error: err });
    res.json(result[0]);
  });
});

// =====================================================

app.get("/", (req, res) => {
  res.send("🚀 V-Connect Backend Running");
});

app.listen(5000, () => {
  console.log("✅ Server running on http://localhost:5000");
});
