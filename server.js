const express = require("express");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(express.json());

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

// Health check route
app.get("/", (req, res) => {
  res.json({ status: "Education Hub AI Backend Running - app is live now" });
});

// Helper: Gemini API call with Auto-Retry + Fallback Models
async function callGemini(prompt) {
  if (!GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY Render Environment mein set nahi hai!");
  }

  const models = ["gemini-3.8-flash", "gemini-2.5-flash", "gemini-2.5-flash-lite"];

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`;

    for (let attempt = 1; attempt <= 2; attempt++) {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.7,
            maxOutputTokens: 2048,
            responseMimeType: "application/json",
          },
        }),
      });

      if (response.ok) {
        const data = await response.json();
        return (data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
      }

      // 503 (High Demand) ya 429 ho toh 2 sec wait karke retry karega
      if (response.status === 503 || response.status === 429) {
        console.warn(`${model} busy (${response.status}), attempt ${attempt} failed. Retrying...`);
        await new Promise((r) => setTimeout(r, 2000));
        continue;
      }

      // 404 (Model not found) par seedha next model try karega
      if (response.status === 404) break;

      const errText = await response.text();
      throw new Error(`Gemini API Error (${response.status}): ${errText}`);
    }
  }

  throw new Error("Saare Gemini models abhi busy hain. Kripya 1 minute baad try karein.");
}

// 1. Schedule AI Class & Generate Hinglish Script + Whiteboard Steps
app.post("/api/schedule-ai-class", async (req, res) => {
  try {
    const { topic, batch = "SSC CGL / CPO Foundation", durationMin = 10 } = req.body || {};
    if (!topic) {
      return res.status(400).json({ success: false, error: "Topic is required." });
    }

    const prompt = `
You are an expert Indian competitive exam teacher (SSC CGL / CPO / RRB NTPC style).
Create a ${durationMin}-minute Hinglish lecture script for the topic: "${topic}" (Batch: ${batch}).

Return ONLY a valid JSON array (no markdown fences, no extra text before or after).
Each item in the array must have exactly these keys:
- "stepNo": number (1, 2, 3, 4, 5)
- "title": short English/Hinglish heading for whiteboard
- "boardText": concise notes, formula, or solved example to type on whiteboard (use \\n for new lines)
- "speech": natural, friendly Hinglish explanation that the AI teacher will speak aloud (2-4 sentences, Indian teacher tone)

Create 5 well-structured steps:
1. Intro & Concept
2. Core Formula / Short Trick
3. Solved Example 1
4. Solved Example 2 (Exam Level)
5. Quick Revision & Homework
`.trim();

    let raw = await callGemini(prompt);
    raw = raw.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim();

    let steps;
    try {
      steps = JSON.parse(raw);
    } catch (e) {
      const match = raw.match(/\[[\s\S]*\]/);
      if (!match) throw new Error("Gemini ne valid JSON steps return nahi kiye.");
      steps = JSON.parse(match[0]);
    }

    return res.json({
      success: true,
      topic,
      batch,
      steps,
    });
  } catch (err) {
    console.error("schedule-ai-class error:", err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Smart Doubt Filter & Hinglish Reply
app.post("/api/filter-doubt", async (req, res) => {
  try {
    const { topic = "", studentName = "Student", comment = "" } = req.body || {};
    if (!comment.trim()) {
      return res.status(400).json({ relevant: false, reply: "" });
    }

    const prompt = `
You are an Indian competitive exam teacher currently teaching "${topic}".
A student named "${studentName}" commented: "${comment}".

Determine if this comment is a genuine study doubt related to "${topic}" (or exam maths/reasoning/GK context).
Ignore greetings ("hi", "hello", "good morning"), spam, or off-topic chat.

Return ONLY valid JSON (no markdown fences):
{"relevant": true/false, "reply": "short, friendly Hinglish answer (1-2 sentences) if relevant, else empty string"}
`.trim();

    let raw = await callGemini(prompt);
    raw = raw.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim();

    const parsed = JSON.parse(raw);
    return res.json({
      relevant: Boolean(parsed.relevant),
      reply: parsed.reply || "",
    });
  } catch (err) {
    console.error("filter-doubt error:", err.message);
    return res.status(500).json({ relevant: false, reply: "Abhi doubt check nahi ho paya, thodi der mein try karein." });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Education Hub AI Backend running on port ${PORT}`);
});
