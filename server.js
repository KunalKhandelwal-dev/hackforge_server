import express from "express";
import cors from "cors";
import bodyParser from "body-parser";
import multer from "multer";
import { google } from "googleapis";
import dotenv from "dotenv";
dotenv.config();
import fs from "fs";
// import { sendConfirmationEmail } from "./sendEmail.js";

const keyPath =
  process.env.NODE_ENV === "production"
    ? "/etc/secrets/service-account.json"
    : "./service-account.json";

const key = JSON.parse(fs.readFileSync(keyPath, "utf8"));

const app = express();

// ------------------------------------
// 🌐 CORS, Body Parser, Multer Config
// ------------------------------------
app.use(
  cors({
    origin: [
      "https://hack-forge.netlify.app",
      "http://localhost:3000",
      "http://localhost:5173",
    ],
    methods: ["GET", "POST"],
    credentials: true,
  })
);

app.use(bodyParser.json({ limit: "10mb" }));

const uploadDir = "./uploads";
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir);

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename: (req, file, cb) =>
    cb(null, Date.now() + "-" + file.originalname.replace(/\s+/g, "_")),
});
const upload = multer({ storage });

app.use("/uploads", express.static("uploads"));

// ------------------------------------
// 📊 Google Sheets Setup
// ------------------------------------
const auth = new google.auth.GoogleAuth({
  credentials: {
    client_email: key.client_email,
    private_key: key.private_key,
  },
  scopes: ["https://www.googleapis.com/auth/spreadsheets"],
});

const sheets = google.sheets({ version: "v4", auth });
const SPREADSHEET_ID = process.env.GOOGLE_SHEET_ID;

// ------------------------------------
// 🗂 Save Data to Google Sheet
// ------------------------------------
async function saveToSheet(data, fileUrl) {
  try {
    const {
      name,
      email,
      phone,
      year,
      teamName,
      track,
      teamSize,
      teamMembers,
      upiId,
      transactionId,
      feePerMember,
      totalFee,
    } = data;

    let membersArr = [];
    if (!teamMembers) membersArr = [];
    else if (typeof teamMembers === "string") {
      try {
        membersArr = JSON.parse(teamMembers);
      } catch {
        membersArr = teamMembers
          .split(",")
          .map((s) => ({ name: s.trim() }));
      }
    } else if (Array.isArray(teamMembers)) {
      membersArr = teamMembers;
    }

    // Normalize members to simple list of names
    const normalizedMembers = membersArr.map((m, index) => {
  if (typeof m === "string") return m.trim();

  const name = m.name || "-";
  const roll = m.rollNumber || "-";
  const program = m.program || "-";

  return `${name} | ${roll} | ${program}`;
});

const formattedTeamMembers =
  normalizedMembers.length ? normalizedMembers.join("\n") : "-";


    await sheets.spreadsheets.values.append({
      spreadsheetId: SPREADSHEET_ID,
      range: "Submissions!B:Q",
      valueInputOption: "RAW",
      requestBody: {
        values: [
          [
            name || "-",
            email || "-",
            phone || "-",
            year || "-",
            teamName || "-",
            track || "-",
            teamSize || "-",
            formattedTeamMembers,
            feePerMember || "-",
            totalFee || "-",
            fileUrl || "-",
            upiId || "-",
            transactionId || "-",
            new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
          ],
        ],
      },
    });

    console.log(`[SHEET] Added: ${name} (${email})`);

    // if (email) {
    //   await sendConfirmationEmail(email, {
    //     name,
    //     event: "HackForge 2.0",
    //     teamName,
    //     teamMembers: normalizedMembers,
    //     transactionId,
    //     whatsappLink: "https://chat.whatsapp.com/YOUR_GROUP_LINK"
    //   });

    // }
  } catch (error) {
    console.error("❌ Sheet Save Error:", error);
  }
}

// ------------------------------------
// 🚀 Routes
// ------------------------------------
app.get("/", (req, res) => {
  res.send("HackForge 2.0 Backend Running!");
});

// New/updated route to accept registration from the frontend
app.post("/api/registrations", upload.single("paymentReceipt"), async (req, res) => {
  try {
    // Fields expected from the frontend
    const {
      name,
      email,
      phone,
      year,
      teamName,
      track,
      teamSize,
      teamMembers,
      upiId,
      transactionId,
      feePerMember,
      totalFee,
    } = req.body;

    // Validate required fields
    if (!name || !email || !phone || !year || !track || !teamSize || !teamMembers || !upiId || !transactionId) {
      return res.status(400).send("Missing required fields.");
    }

    const size = Number(teamSize);
    if (!Number.isInteger(size) || size < 2 || size > 4) {
      return res.status(400).send("Team size must be an integer between 2 and 4.");
    }

    // Validate uploaded file
    if (!req.file) {
      return res.status(400).send("Missing payment receipt file.");
    }

    const allowedMimes = ["image/jpeg", "image/jpg", "application/pdf"];
    if (!allowedMimes.includes(req.file.mimetype)) {
      // remove uploaded file for safety
      try { fs.unlinkSync(req.file.path); } catch (e) { }
      return res.status(400).send("Payment receipt must be JPG, JPEG, or PDF.");
    }

    // Build file URL
const paymentReceiptUrl =
  `${process.env.PUBLIC_BACKEND_URL}/uploads/${req.file.filename}`;


    // Respond early then save to sheet asynchronously
    res.status(200).send("Registration received!");

    // Save to Google Sheet (async)
    saveToSheet(
      {
        name,
        email,
        phone,
        year,
        teamName,
        track,
        teamSize: size,
        teamMembers,
        upiId,
        transactionId,
        feePerMember,
        totalFee,
      },
      paymentReceiptUrl
    );
    console.log(req.body);
  } catch (error) {
    console.error("❌ Registration Error:", error);
    if (!res.headersSent) res.status(500).send("Error while submitting.");
  }
});

// ------------------------------------
// 🖥️ Server Listen
// ------------------------------------
const PORT = process.env.PORT || 5000;
app.listen(PORT, () =>
  console.log(`HackForge 2.0 Backend running on port ${PORT}`)
);