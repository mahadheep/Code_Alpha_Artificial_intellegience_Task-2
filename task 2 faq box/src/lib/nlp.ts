import { GoogleGenAI } from "@google/genai";
import { FAQS, FAQ } from "../constants/faqs";

// Initialize Gemini AI
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export interface MatchResult {
  faq: FAQ;
  score: number;
}

/**
 * Simple tokenizer and stopword filter for browser compatibility
 */
function tokenize(text: string): string[] {
  const stopwords = new Set(["a", "an", "the", "is", "are", "was", "were", "to", "for", "in", "on", "at", "by", "with", "how", "what", "where", "when", "who", "why", "do", "does", "did", "can", "could", "should", "would"]);
  return text
    .toLowerCase()
    .replace(/[^\w\s]/g, "")
    .split(/\s+/)
    .filter(token => token.length > 0 && !stopwords.has(token));
}

/**
 * Calculates cosine similarity between two vectors
 */
function cosineSimilarity(vecA: number[], vecB: number[]): number {
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * TF-IDF implementation for keyword matching
 */
let idfCache: Map<string, number> | null = null;

function getIDF(): Map<string, number> {
  if (idfCache) return idfCache;

  const idf = new Map<string, number>();
  const numDocs = FAQS.length;
  
  // Count document frequency for each term
  const docFreqs = new Map<string, number>();
  FAQS.forEach(faq => {
    const tokens = new Set(tokenize(faq.question));
    tokens.forEach(token => {
      docFreqs.set(token, (docFreqs.get(token) || 0) + 1);
    });
  });

  // Calculate IDF: log(N / df)
  docFreqs.forEach((df, token) => {
    idf.set(token, Math.log(numDocs / df));
  });

  idfCache = idf;
  return idf;
}

function calculateKeywordScore(query: string, document: string): number {
  const queryTokens = tokenize(query);
  const docTokens = tokenize(document);
  if (queryTokens.length === 0) return 0;

  const idf = getIDF();
  const docSet = new Set(docTokens);
  
  let score = 0;
  let queryWeightSum = 0;

  queryTokens.forEach(token => {
    const termIdf = idf.get(token) || 1; // Default IDF for unknown terms
    queryWeightSum += termIdf;
    
    if (docSet.has(token)) {
      score += termIdf;
    }
  });

  return queryWeightSum > 0 ? score / queryWeightSum : 0;
}

// Cache for FAQ embeddings to avoid redundant API calls
let faqEmbeddingsCache: number[][] | null = null;

async function getFAQEmbeddings(): Promise<number[][]> {
  if (faqEmbeddingsCache) return faqEmbeddingsCache;

  try {
    const result = await ai.models.embedContent({
      model: "text-embedding-004",
      contents: FAQS.map(faq => faq.question),
    });
    
    faqEmbeddingsCache = result.embeddings.map(e => e.values);
    return faqEmbeddingsCache;
  } catch (error) {
    console.error("Error fetching FAQ embeddings:", error);
    return [];
  }
}

/**
 * Uses Gemini to re-rank the top candidates for better nuance and context.
 */
async function rerankMatches(userQuestion: string, candidates: MatchResult[]): Promise<MatchResult | null> {
  if (candidates.length <= 1) return candidates[0] || null;

  try {
    const prompt = `
      You are an expert support analyst for an e-commerce store. A user asked: "${userQuestion}"
      
      We found several possible FAQ matches. Rank them by how accurately they answer the user's specific intent.
      Nuance matters. Consider both the question and the provided answer to ensure the match is truly relevant to what the user is asking.
      
      CANDIDATES:
      ${candidates.map((c, i) => `${i + 1}. [Category: ${c.faq.category}]
         Question: ${c.faq.question}
         Answer Summary: ${c.faq.answer}`).join("\n\n")}
      
      INSTRUCTIONS:
      - Return ONLY the number of the best match (e.g., "1").
      - If none of the candidates accurately address the user's intent, return "0".
      - Prioritize matches where the Answer Summary directly addresses the core of the user's question.
    `;

    const result = await ai.models.generateContent({
      model: "gemini-2.0-flash",
      contents: [{ role: "user", parts: [{ text: prompt }] }]
    });

    const bestIndexText = result.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    const bestIndex = parseInt(bestIndexText || "0");

    if (bestIndex > 0 && bestIndex <= candidates.length) {
      return candidates[bestIndex - 1];
    }
    
    return candidates[0]; // Fallback to the top vector match if re-ranking is ambiguous
  } catch (error) {
    console.error("Re-ranking Error:", error);
    return candidates[0];
  }
}

/**
 * Matches a user question with the top relevant FAQs using Gemini Embeddings and Keyword matching.
 * Returns up to a specified number of matches with their combined scores.
 */
export async function findTopMatches(userQuestion: string, limit: number = 5): Promise<MatchResult[]> {
  if (!userQuestion.trim()) return [];

  try {
    // 1. Get embedding for the user question
    const userEmbeddingResult = await ai.models.embedContent({
      model: "text-embedding-004",
      contents: [userQuestion],
    });
    const userVector = userEmbeddingResult.embeddings[0].values;

    // 2. Get embeddings for all FAQs
    const faqVectors = await getFAQEmbeddings();
    if (faqVectors.length === 0) return [];

    // 3. Calculate initial hybrid scores
    const results: MatchResult[] = FAQS.map((faq, index) => {
      const semanticScore = cosineSimilarity(userVector, faqVectors[index]);
      const keywordScore = calculateKeywordScore(userQuestion, faq.question);
      
      // Hybrid score: 85% semantic, 15% keyword
      // We rely heavily on semantic but give a small boost for exact keyword matches
      const combinedScore = (semanticScore * 0.85) + (keywordScore * 0.15);
      
      return { faq, score: combinedScore };
    });

    // 4. Sort and return the top matches
    results.sort((a, b) => b.score - a.score);
    
    const threshold = 0.35; // Lower threshold to capture more potential related matches
    return results.filter(r => r.score >= threshold).slice(0, limit);
  } catch (error) {
    console.error("Top Matching Error:", error);
    return [];
  }
}

/**
 * Matches a user question with the most similar FAQ using Gemini Embeddings and Keyword matching.
 */
export async function findBestMatch(userQuestion: string): Promise<MatchResult | null> {
  const candidates = await findTopMatches(userQuestion, 3);
  
  if (candidates.length === 0) return null;
  
  // If we have a very high confidence single match, skip re-ranking
  if (candidates.length === 1 || candidates[0].score > 1.8) {
    return candidates[0];
  }

  // Use re-ranking to pick the best from the top candidates
  return await rerankMatches(userQuestion, candidates);
}
