import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { findBestMatch } from "./src/lib/nlp";

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Routes
  app.post("/api/chat", async (req, res) => {
    const { userQuestion } = req.body;
    try {
      const match = await findBestMatch(userQuestion);
      
      if (!match) {
        return res.json({
          role: "assistant",
          content: null, // Indicates no FAQ match
          score: 0,
          matchedQuestion: undefined
        });
      }

      res.json({
        role: "assistant",
        content: match.faq.answer,
        score: match.score,
        matchedQuestion: match.faq.question,
        category: match.faq.category
      });
    } catch (error) {
      console.error("Server Chat Error:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
