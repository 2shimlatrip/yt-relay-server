const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

// Health check
app.get("/", (req, res) => {
  res.json({ status: "Education Hub AI Backend Running" });
});

// Gemini API Helper
async function callGemini(prompt, expectJson = false) {
  if (!GEMINI_API_KEY) throw new Error("GEMINI_API_KEY missing in Render Environment Variables");
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${GEMINI_API_KEY}`;
  const body = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: expectJson ? { responseMimeType: "application/json" } : {}
  };
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API error: ${errText}`);
  }
  const data = await response.json();
  return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
}

// 1. T-10 Min: Schedule & Pre-generate 10-min Hinglish Script + Whiteboard Steps
app.post("/api/schedule-ai-class", async (req, res) => {
  try {
    const { topic, batch = "SSC CGL / CPO", durationMin = 10 } = req.body;
    if (!topic) return res.status(400).json({ success: false, error: "Topic is required" });

    const prompt = `
You are an experienced, warm Indian Maths/SSC teacher teaching "${topic}" for "${batch}" in natural Hinglish (Roman Hindi + English terms).
Create a ${durationMin}-minute live class plan:
- First 7-8 minutes: Concept + 1 short trick + 1 worked PYQ-style example.
- Last 2 minutes: Doubt invitation prompt.
Return ONLY a valid JSON array of 8-12 steps:
[
  {
    "stepNo": 1,
    "durationSec": 45,
    "title": "Short Heading",
    "boardText": "Line-by-line text/formula to write on whiteboard (use \\n for new lines)",
    "speech": "Natural Hinglish speech while writing on board"
  }
]`;
    const raw = await callGemini(prompt, true);
    const steps = JSON.parse(raw);
    res.json({ success: true, status: "READY", topic, batch, steps });
  } catch (err) {
    console.error("Schedule Error:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Last 2-3 Min: Smart Comment Filter + Teacher Doubt Reply
app.post("/api/filter-doubt", async (req, res) => {
  try {
    const { topic, studentName = "Student", comment } = req.body;
    if (!comment) return res.json({ relevant: false, reply: "" });

    const prompt = `
Current live class topic: "${topic}".
Student "${studentName}" commented: "${comment}".
Rules:
1. If spam, greeting ("hi", "hello", "good morning", "gm"), or off-topic, return JSON: {"relevant": false, "reply": ""}
2. If it is a genuine doubt about "${topic}", reply in 1-2 short sentences like a friendly Indian teacher in Hinglish. Return JSON: {"relevant": true, "reply": "your short Hinglish answer"}`;
    const raw = await callGemini(prompt, true);
    const result = JSON.parse(raw);
    res.json(result);
  } catch (err) {
    console.error("Doubt Error:", err);
    res.status(500).json({ relevant: false, reply: "" });
  }
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
