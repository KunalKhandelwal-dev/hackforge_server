import express from "express";
import cors from "cors";
import bodyParser from "body-parser";
import multer from "multer";
import dotenv from "dotenv";

dotenv.config();

const app = express();

// ------------------------------------
// 🌐 CORS
// ------------------------------------
app.use(
  cors({
    origin: [
      "https://hack-forge.netlify.app",
      "http://localhost:3000",
      "http://localhost:5173",
    ],
    methods: ["GET", "POST"],
  })
);

app.use(bodyParser.json({ limit: "15mb" }));

// ------------------------------------
// 📦 Multer (Memory Storage)
// ------------------------------------
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
});

// ------------------------------------
// 🚀 Health Check
// ------------------------------------
app.get("/", (_, res) => {
  res.send("HackForge 2.0 Backend Running!");
});

// ------------------------------------
// 🧾 Registration Endpoint
// ------------------------------------
app.post(
  "/api/registrations",
  upload.single("paymentReceipt"),
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).send("Payment receipt required");
      }

      if (!process.env.APPS_SCRIPT_URL) {
        throw new Error("APPS_SCRIPT_URL not configured");
      }

      /* ---------------- BASE64 PAYLOAD ---------------- */
      const payload = {
        ...req.body,
        receiptBase64: `data:${req.file.mimetype};base64,${req.file.buffer.toString(
          "base64"
        )}`,
      };

      /* ---------------- SEND TO APPS SCRIPT ---------------- */
      const response = await fetch(process.env.APPS_SCRIPT_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const resultText = await response.text();

      if (!response.ok) {
        throw new Error(resultText);
      }

      /* ---------------- LOG SUCCESS ---------------- */
      console.log("✅ Registration saved to Google Sheet");
      console.log("👤 Team Leader:", req.body.name);
      console.log("📧 Email:", req.body.email);
      console.log("🧾 Receipt:", req.file.originalname);

      res.status(200).send("Registration received!");

    } catch (err) {
      console.error("❌ Registration Error:", err.message);
      res.status(500).send("Server error");
    }
  }
);

// ------------------------------------
const PORT = process.env.PORT || 5000;
app.listen(PORT, () =>
  console.log(`HackForge 2.0 Backend running on port ${PORT}`)
);
