const express = require("express");
const cors = require("cors");
const dns = require("dns");
dns.setDefaultResultOrder("ipv4first");
const app = express();
app.use(cors());
app.use(express.json());

const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

app.get("/", (req, res) => {
  res.json({ status: "Education Hub AI Backend Running - app is live now" });
});

async function callGemini(prompt, schema = null) {
  if (!GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY Render Environment mein set nahi hai!");
  }

  const models = ["gemini-2.5-flash", "gemini-3.8-flash", "gemini-2.5-flash-lite"];

  for (const model of models) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`;

    const generationConfig = {
      temperature: 0.6,
      maxOutputTokens: 8192,
      responseMimeType: "application/json",
    };

    if (schema) {
      generationConfig.responseSchema = schema;
    }

    for (let attempt = 1; attempt <= 2; attempt++) {
      let response;
   try {
     response = await fetch(url, {
       method: "POST",
       headers: { "Content-Type": "application/json" },
       body: JSON.stringify({
         contents: [{ parts: [{ text: prompt }] }],
         generationConfig,
       }),
     });
   } catch (networkErr) {
     console.warn(`${model} network error:`, networkErr.message);
     await new Promise((r) => setTimeout(r, 2000));
     continue;
   }

      if (response.ok) {
        const data = await response.json();
        const text = (data?.candidates?.[0]?.content?.parts?.[0]?.text || "").trim();
        if (text) return text;
      }

      if (response.status === 503 || response.status === 429) {
        await new Promise((r) => setTimeout(r, 2000));
        continue;
      }

      if (response.status === 404) break;

      const errText = await response.text();
      throw new Error(`Gemini API Error (${response.status}): ${errText}`);
    }
  }

  throw new Error("Saare Gemini models abhi busy hain. 1 minute baad try karein.");
}

// 1. Schedule AI Class
app.post("/api/schedule-ai-class", async (req, res) => {
  try {
    const { topic, batch = "SSC CGL / CPO Foundation", durationMin = 10 } = req.body || {};
    if (!topic) {
      return res.status(400).json({ success: false, error: "Topic is required." });
    }

    const prompt = `Create a ${durationMin}-minute Hinglish lecture script for SSC/RRB competitive exam students on the topic: "${topic}" (Batch: ${batch}).
Create exactly 5 concise steps:
1. Intro & Concept
2. Core Formula / Short Trick
3. Solved Example 1
4. Solved Example 2 (Exam Level)
5. Quick Revision & Homework

Keep boardText crisp (formulas/notes) and speech friendly in natural Hinglish (2-3 sentences per step).`;

    const stepsSchema = {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          stepNo: { type: "INTEGER" },
          title: { type: "STRING" },
          boardText: { type: "STRING" },
          speech: { type: "STRING" },
        },
        required: ["stepNo", "title", "boardText", "speech"],
      },
    };

    let raw = await callGemini(prompt, stepsSchema);
    raw = raw.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```$/i, "").trim();

    let steps;
    try {
      steps = JSON.parse(raw);
    } catch (e) {
      const match = raw.match(/\[[\s\S]*\]/);
      if (!match) {
        console.error("Raw Gemini output:", raw.slice(0, 500));
        throw new Error("Gemini output JSON parse nahi ho paya (Check Render Logs).");
      }
      steps = JSON.parse(match[0]);
    }

    return res.json({ success: true, topic, batch, steps });
  } catch (err) {
    console.error("schedule-ai-class error:", err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// 2. Smart Doubt Filter
app.post("/api/filter-doubt", async (req, res) => {
  try {
    const { topic = "", studentName = "Student", comment = "" } = req.body || {};
    if (!comment.trim()) {
      return res.status(400).json({ relevant: false, reply: "" });
    }

    const prompt = `You are an Indian competitive exam teacher teaching "${topic}".
Student "${studentName}" commented: "${comment}".
Is this a genuine study doubt related to "${topic}"? Ignore greetings ("hi", "hello"), spam, or off-topic chat.
Reply in short friendly Hinglish (1-2 sentences) if relevant.`;

    const doubtSchema = {
      type: "OBJECT",
      properties: {
        relevant: { type: "BOOLEAN" },
        reply: { type: "STRING" },
      },
      required: ["relevant", "reply"],
    };

    let raw = await callGemini(prompt, doubtSchema);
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
