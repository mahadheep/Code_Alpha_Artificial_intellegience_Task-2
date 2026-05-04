import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import Markdown from "react-markdown";
import { Send, Bot, User, ChevronRight, HelpCircle, RefreshCw, Download, Info, BarChart2, Check, ChevronDown, ChevronUp, ExternalLink, X, Sparkles, AlertTriangle, MessageSquare } from "lucide-react";
import { getChatResponse, ChatMessage } from "./services/chatService";
import { FAQS, FAQ } from "./constants/faqs";
import { logFeedback, auth, signInWithGoogle, saveChatMessage, getChatHistory, clearChatHistory } from "./firebase";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { GoogleGenAI } from "@google/genai";
import Analytics from "./components/Analytics";
import UserProfile from "./components/UserProfile";

export default function App() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [feedbackGiven, setFeedbackGiven] = useState<Record<number, boolean>>({});
  const [user, setUser] = useState(auth.currentUser);
  const [showAnalytics, setShowAnalytics] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [selectedFAQ, setSelectedFAQ] = useState<FAQ | null>(null);
  const [isInitialLoad, setIsInitialLoad] = useState(true);
  const [errorStatus, setErrorStatus] = useState<string | null>(null);
  const [notification, setNotification] = useState<{ message: string; type: "success" | "info" } | null>(null);
  const [expandedMessages, setExpandedMessages] = useState<Record<number, boolean>>({});
  const [summaries, setSummaries] = useState<Record<number, string>>({});
  const [isSummarizing, setIsSummarizing] = useState<Record<number, boolean>>({});
  const [reportingIdx, setReportingIdx] = useState<number | null>(null);
  const [errorFeedbackText, setErrorFeedbackText] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const toggleExpand = (idx: number) => {
    setExpandedMessages(prev => ({ ...prev, [idx]: !prev[idx] }));
  };

  const openFAQ = (question: string) => {
    const faq = FAQS.find(f => f.question === question);
    if (faq) setSelectedFAQ(faq);
  };

  const handleSummarize = async (idx: number, content: string) => {
    if (isSummarizing[idx]) return;
    
    setIsSummarizing(prev => ({ ...prev, [idx]: true }));
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: [{ role: "user", parts: [{ text: `Summarize this assistant response:\n\n${content}` }] }],
        config: {
          systemInstruction: "You are a concise summarizer for a support assistant. Simplify long assistant responses into 2-3 short, clear sentences. Focus on the core answer."
        }
      });
      
      const summary = response.text || "Could not generate summary.";
      setSummaries(prev => ({ ...prev, [idx]: summary }));
      showNotification("Summary generated!");
    } catch (error: any) {
      console.error("Summarization failed:", error);
      
      let errorDetail = "We couldn't generate a summary right now.";
      if (error.message?.includes("429")) {
        errorDetail = "**Too Many Requests:** ⏳\nYou've hit the AI usage limit for today. Please check your **API limits** or try again later.";
      } else if (error.message === "Failed to fetch") {
        errorDetail = "**Network Offline:** 🌐\nPlease check your **internet connection** and try again.";
      } else {
        errorDetail = "**AI Service Issue:** 🤖\nOur AI model is temporarily unavailable. This is usually due to high traffic or maintenance.";
      }

      setErrorStatus(`**AI Summarization Update:**\n\n${errorDetail}\n\nIn the meantime, you can read the full context above.`);
    } finally {
      setIsSummarizing(prev => ({ ...prev, [idx]: false }));
    }
  };

  const handleErrorFeedback = async (idx: number) => {
    if (!errorFeedbackText.trim()) return;

    try {
      await logFeedback({
        userQuestion: messages[idx - 1]?.content || "Unknown prompt",
        matchedQuestion: "ERROR_FEEDBACK",
        isPositive: false,
        score: 0
      });
      
      // Save the specific text feedback as a chat message to persistent history
      const feedbackNote: ChatMessage = {
        role: "assistant",
        content: `**Error Feedback Received:** 📨\n\n"${errorFeedbackText}"\n\nThank you for reporting this. Our technical team has been notified to investigate this issue.`
      };

      if (user) {
        await saveChatMessage(user.uid, feedbackNote);
      }
      
      setMessages(prev => [...prev, feedbackNote]);
      showNotification("Error feedback sent!", "success");
      setReportingIdx(null);
      setErrorFeedbackText("");
    } catch (err) {
      console.error("Error feedback failed:", err);
      showNotification("Failed to send feedback", "info");
    }
  };

  const showNotification = (message: string, type: "success" | "info" = "success") => {
    setNotification({ message, type });
    setTimeout(() => setNotification(null), 3000);
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      
      if (currentUser) {
        // Load from Firestore
        const history = await getChatHistory(currentUser.uid);
        if (history && history.length > 0) {
          setMessages(history as unknown as ChatMessage[]);
        } else {
          setMessages([
            {
              role: "assistant",
              content: "Hello! I'm your FAQ assistant. How can I help you today?",
            },
          ]);
        }
      } else {
        // Load from Local Storage for guests
        const saved = localStorage.getItem("chat_history");
        setMessages(saved ? JSON.parse(saved) : [
          {
            role: "assistant",
            content: "Hello! I'm your FAQ assistant. How can I help you today?",
          },
        ]);
      }
      setIsInitialLoad(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (errorStatus) {
      // Clear transient errors after 5 seconds
      // Persistent errors (requiring user action) are kept until resolved
      const isPersistent = errorStatus.includes("Message Required") || 
                          errorStatus.includes("Login Encountered a Problem");
                          
      if (!isPersistent) {
        const timer = setTimeout(() => setErrorStatus(null), 5000);
        return () => clearTimeout(timer);
      }
    }
  }, [errorStatus]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
    if (!user && !isInitialLoad) {
      localStorage.setItem("chat_history", JSON.stringify(messages));
    }
  }, [messages, user, isInitialLoad]);

  const handleLogin = async () => {
    try {
      await signInWithGoogle();
      showNotification("Successfully logged in!");
    } catch (err: any) {
      console.error("Login error:", err);
      setErrorStatus("**Login Encountered a Problem:** 🔐\n\nThis usually happens if:\n* The **login popup** was closed early\n* There's a **network interruption**\n* Please try clicking 'Login' again.");
    }
  };

  const handleSend = async (overrideInput?: string) => {
    const messageText = overrideInput || input;
    
    if (!messageText.trim()) {
      if (!overrideInput) { // Only show for direct user input, not triggered follow-ups
        setErrorStatus("**Ready to Help!** ✨\n\nIt looks like your message is empty. I'm excited to assist you! Please try:\n* **Typing** your question in the box below\n* Choosing a **Quick Suggestion** from the buttons above\n* Using **Shift + Enter** if you'd like to structure a longer message");
      }
      return;
    }

    if (isLoading) return;

    const userMsg: ChatMessage = { role: "user", content: messageText };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setIsLoading(true);
    setErrorStatus(null);

    if (user) {
      await saveChatMessage(user.uid, userMsg);
    }

    const response = await getChatResponse(messageText);
    
    // If no FAQ match, use Gemini for smart fallback (complying with genai skill: frontend only)
    if (response.content === null) {
      try {
        const faqContext = FAQS.map(f => `Q: ${f.question}\nA: ${f.answer}`).join("\n\n");
        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
        const genResult = await ai.models.generateContent({
          model: "gemini-3-flash-preview",
          contents: [{ role: "user", parts: [{ text: `FAQ CONTEXT:\n${faqContext}\n\nUSER QUESTION: ${messageText}` }] }],
          config: {
            systemInstruction: "You are a customer support assistant. Answer using the provided FAQ context. If irrelevant, politely decline and specify your purpose."
          }
        });
        response.content = genResult.text || "I'm having trouble phrasing an answer right now. Please try rephrasing!";
      } catch (error: any) {
        console.error("Gemini Fallback Error:", error);
        response.content = "I couldn't find a direct answer in our guides just yet. 🔍\n\nYou might try:\n* Rephrasing your question slightly.\n* Emailing our support team at **support@example.com**.";
        
        if (error.message?.includes("429")) {
          setErrorStatus("**AI Limit Reached** ⏳\n\nYou've reached the AI generation limit. Please check your **API quota** or wait 60 seconds before trying again.");
        } else if (error.message === "Failed to fetch") {
          setErrorStatus("**AI Connectivity Issue** 🌐\n\nI couldn't reach the AI service. Please check your **internet connection**.");
        }
      }
    }

    setMessages((prev) => [...prev, response]);
    setIsLoading(false);

    if (response.content?.includes("ERROR_TYPE:")) {
      const type = response.content;
      if (type.includes("RATE_LIMIT_ERROR")) {
        setErrorStatus("**Inquiry Limit Reached** ⏳\n\nYou've sent inquiries too quickly. To regain full access, please:\n* **Wait** about 60 seconds\n* **Check your API usage limits** if you are using a custom key\n* Visit our **FAQ section** directly in the meantime");
      } else if (type.includes("SERVER_DOWNTIME_ERROR")) {
        setErrorStatus("**Knowledge Base Busy** 🏢\n\nour primary support server is currently under high traffic. Please try:\n* **Refreshing** this tab in 1-2 minutes\n* Contacting us via **support@example.com** for urgent matters");
      } else if (type.includes("NETWORK_OFFLINE_ERROR")) {
        setErrorStatus("**Offline Mode Detected** 🌐\n\nI can't reach the server. This is usually due to:\n* A dropped **Wi-Fi signal**\n* An active **VPN or Firewall** blocking the request\n* Please verify your settings and **try again**");
      } else {
        setErrorStatus("**Service Interruption** 📡\n\nWe encountered an unexpected technical glitch. Please try:\n* **Retrying** the message in a moment\n* **Rephrasing** your question specifically");
      }
    }

    if (user) {
      await saveChatMessage(user.uid, response);
    }
  };

  const handleFeedback = async (index: number, isPositive: boolean) => {
    setFeedbackGiven(prev => ({ ...prev, [index]: true }));
    
    const assistantMsg = messages[index];
    const userMsg = messages[index - 1];

    if (assistantMsg && userMsg) {
      try {
        await logFeedback({
          userQuestion: userMsg.content,
          matchedQuestion: assistantMsg.matchedQuestion,
          isPositive,
          score: assistantMsg.score
        });
      } catch (error) {
        console.error("Feedback logging failed:", error);
      }
    }
    
    const feedbackMsg: ChatMessage = {
      role: "assistant",
      content: isPositive 
        ? "Great! I'm glad I could help. Is there anything else you'd like to check out? 😊" 
        : "I'm sorry that wasn't exactly what you were looking for. 😔\n\nYou might try:\n* Rephrasing your question\n* Checking our **Return Policy** or **Shipping** guides\n* Or contacting our team at **support@example.com**"
    };
    
    if (user) {
      await saveChatMessage(user.uid, feedbackMsg);
    }

    setTimeout(() => {
      setMessages(prev => [...prev, feedbackMsg]);
    }, 500);
  };

  const handleReset = async () => {
    const initialMsg: ChatMessage[] = [
      { role: "assistant", content: "Hello! I'm your FAQ assistant. How can I help you today?" }
    ];
    setMessages(initialMsg);
    setFeedbackGiven({});
    setExpandedMessages({});
    setSummaries({});
    setIsSummarizing({});
    
    if (user) {
      try {
        await clearChatHistory(user.uid);
        showNotification("Chat history cleared", "info");
      } catch (err) {
        console.error("Clear history error:", err);
      setErrorStatus("**Cleanup Interrupted** 🧹\n\nWe couldn't fully clear your remote history. This usually happens due to:\n* A temporary **network glitch**\n* An expired **user session**\n\n**Note:** Your local view has been reset, but old messages might reappear after a page refresh.");
      }
    } else {
      localStorage.removeItem("chat_history");
      showNotification("Chat history cleared", "info");
    }
  };

  const exportChatHistory = () => {
    const historyText = messages.map(msg => {
      const role = msg.role === "user" ? "User" : "Assistant";
      let text = `[${role}]: ${msg.content}`;
      if (msg.matchedQuestion) {
        text += `\n(Matched FAQ: ${msg.matchedQuestion} | Category: ${msg.category})`;
      }
      return text;
    }).join("\n\n---\n\n");

    const blob = new Blob([historyText], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `chat-history-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showNotification("History exported successfully!");
  };

  const FOLLOW_UPS = [
    "Track my order",
    "Return policy",
    "Payment methods",
    "Rewards program",
    "Redeem gift card",
    "Sustainability",
    "Reset password",
    "Contact support"
  ];

  const handleQuickQuestion = (question: string) => {
    setInput(question);
  };

  if (showAnalytics) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 font-sans text-slate-900">
        <div className="w-full max-w-4xl bg-white rounded-3xl shadow-xl shadow-slate-200/50 border border-slate-100 flex flex-col h-[85vh] overflow-hidden">
          <Analytics onBack={() => setShowAnalytics(false)} />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 font-sans text-slate-900">
      <div className="w-full max-w-2xl bg-white rounded-3xl shadow-xl shadow-slate-200/50 border border-slate-100 flex flex-col h-[85vh] overflow-hidden">
        {/* Header */}
        <header className="px-6 py-4 border-bottom border-slate-100 bg-white flex items-center justify-between z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-indigo-600 rounded-2xl flex items-center justify-center text-white shadow-lg shadow-indigo-200">
              <Bot size={24} />
            </div>
            <div>
              <h1 className="font-bold text-slate-800">Support Assistant</h1>
              <div className="flex items-center gap-1.5">
                <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
                <span className="text-xs text-slate-500 font-medium">Online & Ready</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {user?.email === "dpoornachandra2006@gmail.com" && (
              <button 
                onClick={() => setShowAnalytics(true)}
                className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-colors"
                title="View Analytics"
              >
                <BarChart2 size={20} />
              </button>
            )}
            {user ? (
              <div className="flex items-center gap-2">
                <button 
                  onClick={() => setShowProfile(true)}
                  className="flex items-center gap-2 px-2 py-1.5 hover:bg-slate-50 rounded-xl transition-colors group"
                >
                  <div className="w-8 h-8 rounded-full bg-indigo-100 flex items-center justify-center overflow-hidden border-2 border-white shadow-sm transition-transform group-hover:scale-105">
                    {user.photoURL ? (
                      <img src={user.photoURL} alt={user.displayName || "User"} className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <User size={16} className="text-indigo-600" />
                    )}
                  </div>
                  <div className="hidden sm:flex flex-col items-start leading-none">
                    <span className="text-xs font-bold text-slate-800 line-clamp-1">{user.displayName || "My Account"}</span>
                    <span className="text-[10px] text-slate-400 font-medium tracking-tight uppercase">Settings</span>
                  </div>
                </button>
              </div>
            ) : (
              <button 
                onClick={handleLogin}
                className="px-3 py-1.5 text-xs font-bold text-indigo-600 hover:bg-indigo-50 rounded-xl transition-colors"
              >
                Login
              </button>
            )}
            <button 
              onClick={exportChatHistory}
              className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-colors"
              title="Export Chat History"
            >
              <Download size={20} />
            </button>
            <button 
              onClick={handleReset}
              className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-xl transition-colors"
              title="Reset Chat"
            >
              <RefreshCw size={20} />
            </button>
          </div>
        </header>

        {/* Chat Area */}
        <main className="flex-1 overflow-y-auto p-6 space-y-6 scrollbar-thin scrollbar-thumb-slate-200 scrollbar-track-transparent">
          <AnimatePresence initial={false}>
            {messages.map((msg, idx) => (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 10, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div className={`flex gap-3 max-w-[85%] ${msg.role === "user" ? "flex-row-reverse" : "flex-row"}`}>
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 mt-1 transition-colors duration-300 ${
                    msg.role === "user" 
                      ? "bg-indigo-100 text-indigo-600" 
                      : msg.matchedQuestion 
                        ? "bg-indigo-600 text-white shadow-md shadow-indigo-100" 
                        : "bg-slate-100 text-slate-600"
                  }`}>
                    {msg.role === "user" ? <User size={18} /> : msg.matchedQuestion ? <Check size={18} /> : <Bot size={18} />}
                  </div>
                  <div className="flex flex-col gap-2">
                    <div className={`px-4 py-3 rounded-2xl text-sm leading-relaxed shadow-sm transition-all duration-300 border ${
                      msg.role === "user" 
                        ? "bg-indigo-600 text-white rounded-tr-none border-transparent" 
                        : msg.matchedQuestion
                          ? "bg-indigo-50 text-indigo-900 rounded-tl-none border-indigo-100"
                          : "bg-slate-100 text-slate-700 rounded-tl-none border-transparent"
                    }`}>
                      <div className={`markdown-content relative ${msg.role === "assistant" && msg.content.length > 400 && !expandedMessages[idx] ? "max-h-32 overflow-hidden" : ""}`}>
                        <Markdown>
                          {msg.content.startsWith("ERROR_TYPE:") 
                            ? msg.content.split("\n\n").slice(1).join("\n\n") 
                            : msg.content}
                        </Markdown>
                        {msg.role === "assistant" && msg.content.length > 400 && !expandedMessages[idx] && (
                          <div className={`absolute bottom-0 left-0 right-0 h-12 bg-gradient-to-t pointer-events-none ${
                            msg.matchedQuestion ? "from-indigo-50" : "from-slate-100"
                          } to-transparent`} />
                        )}
                      </div>
                      
                        {msg.role === "assistant" && msg.content.length > 400 && (
                          <div className="mt-2 flex items-center gap-3">
                            <button 
                              onClick={() => toggleExpand(idx)}
                              className="flex items-center gap-1 text-[10px] font-bold text-indigo-600 hover:text-indigo-700 transition-colors uppercase tracking-wider group/btn"
                            >
                              {expandedMessages[idx] ? (
                                <>
                                  <ChevronUp size={12} className="transition-transform group-hover/btn:-translate-y-0.5" />
                                  Show less
                                </>
                              ) : (
                                <>
                                  <ChevronDown size={12} className="transition-transform group-hover/btn:translate-y-0.5" />
                                  View full details
                                </>
                              )}
                            </button>
                            
                            {!summaries[idx] && (
                              <button 
                                onClick={() => handleSummarize(idx, msg.content)}
                                disabled={isSummarizing[idx]}
                                className="flex items-center gap-1.5 text-[10px] font-bold text-amber-600 hover:text-amber-700 disabled:opacity-50 transition-colors uppercase tracking-wider group/sparkle"
                              >
                                <Sparkles size={12} className={`transition-transform group-hover/sparkle:scale-110 ${isSummarizing[idx] ? "animate-pulse" : ""}`} />
                                {isSummarizing[idx] ? "Summarizing..." : "AI Summarize"}
                              </button>
                            )}
                          </div>
                        )}

                        <AnimatePresence>
                          {summaries[idx] && (
                            <motion.div 
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: "auto", opacity: 1 }}
                              className="mt-3 p-3 bg-amber-50/50 border border-amber-100 rounded-xl relative overflow-hidden"
                            >
                              <div className="absolute top-0 right-0 p-1">
                                <Sparkles size={10} className="text-amber-300" />
                              </div>
                              <div className="text-[10px] font-black text-amber-500 uppercase tracking-widest mb-1 flex items-center gap-1">
                                AI Summary
                              </div>
                              <p className="text-xs text-amber-900 leading-relaxed font-medium italic">
                                "{summaries[idx]}"
                              </p>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        {msg.role === "assistant" && msg.content?.startsWith("ERROR_TYPE:") && (
                          <div className="mt-4 pt-4 border-t border-slate-200/40">
                            {reportingIdx === idx ? (
                              <motion.div 
                                initial={{ opacity: 0, y: 5 }}
                                animate={{ opacity: 1, y: 0 }}
                                className="space-y-3"
                              >
                                <textarea
                                  value={errorFeedbackText}
                                  onChange={(e) => setErrorFeedbackText(e.target.value)}
                                  placeholder="What went wrong? (e.g., late response, wrong category...)"
                                  className="w-full bg-white border border-slate-200 rounded-xl p-3 text-xs focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none min-h-[80px] text-slate-700"
                                />
                                <div className="flex gap-2">
                                  <button 
                                    onClick={() => handleErrorFeedback(idx)}
                                    className="px-4 py-1.5 bg-indigo-600 text-white text-[10px] font-bold rounded-lg hover:bg-indigo-700 transition-colors"
                                  >
                                    Submit Report
                                  </button>
                                  <button 
                                    onClick={() => {
                                      setReportingIdx(null);
                                      setErrorFeedbackText("");
                                    }}
                                    className="px-4 py-1.5 bg-slate-100 text-slate-600 text-[10px] font-bold rounded-lg hover:bg-slate-200 transition-colors"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </motion.div>
                            ) : (
                              <button 
                                onClick={() => setReportingIdx(idx)}
                                className="flex items-center gap-2 text-[10px] font-bold text-slate-500 hover:text-indigo-600 transition-all group/report"
                              >
                                <div className="p-1.5 bg-slate-50 text-slate-400 group-hover/report:bg-indigo-50 group-hover/report:text-indigo-600 rounded-lg transition-colors">
                                  <AlertTriangle size={12} />
                                </div>
                                <span>Something wrong? Send Feedback</span>
                              </button>
                            )}
                          </div>
                        )}

                      {msg.matchedQuestion && (
                        <div className="mt-2 pt-2 border-t border-slate-200/50 space-y-1">
                          <div className="flex items-center gap-1 text-[10px] uppercase tracking-wider font-bold opacity-70">
                            <HelpCircle size={12} />
                            Matched: {msg.category}
                          </div>
                          <div className="text-[10px] italic opacity-60">
                            " {msg.matchedQuestion} "
                          </div>
                          <button 
                            onClick={() => openFAQ(msg.matchedQuestion!)}
                            className="flex items-center gap-1 text-[9px] font-bold text-indigo-600 hover:text-indigo-800 transition-colors uppercase mt-1 group-hover:underline"
                          >
                            <ExternalLink size={10} />
                            View Original FAQ
                          </button>
                          {msg.score !== undefined && (
                            <div className="flex flex-col gap-1 mt-2">
                              <div className="flex items-center justify-between relative group/info">
                                <div className="flex items-center gap-1.5 cursor-help">
                                  <span className={`text-[9px] font-bold uppercase tracking-wider ${
                                    msg.score > 1.5 ? "text-emerald-600" : msg.score > 0.8 ? "text-amber-600" : "text-slate-500"
                                  }`}>
                                    {msg.score > 1.5 ? "High Confidence" : msg.score > 0.8 ? "Medium Confidence" : "Low Confidence"}
                                  </span>
                                  <Info size={10} className="text-slate-400" />
                                  
                                  {/* Tooltip */}
                                  <div className="absolute bottom-full left-0 mb-2 w-48 p-2 bg-slate-800 text-white text-[10px] rounded-lg opacity-0 group-hover/info:opacity-100 transition-opacity pointer-events-none z-20 shadow-xl">
                                    <div className="font-bold mb-1 border-b border-white/10 pb-1">Match Confidence</div>
                                    {msg.score > 1.5 
                                      ? "High confidence: This looks like a direct match for your request!" 
                                      : msg.score > 0.8 
                                        ? "Medium confidence: I'm pretty sure this is it, but feel free to clarify if not." 
                                        : "Low confidence: I've found something close, but I might need more details to be sure."}
                                    <div className="absolute top-full left-4 border-8 border-transparent border-t-slate-800" />
                                  </div>
                                </div>
                                <span className="text-[9px] font-mono font-bold text-slate-400">
                                  {msg.score.toFixed(2)}
                                </span>
                              </div>
                              <div className="h-1 bg-slate-200 rounded-full overflow-hidden">
                                <motion.div 
                                  initial={{ width: 0 }}
                                  animate={{ width: `${Math.min(100, (msg.score / 2) * 100)}%` }}
                                  className={`h-full transition-all duration-500 ${
                                    msg.score > 1.5 ? "bg-emerald-500" : msg.score > 0.8 ? "bg-amber-500" : "bg-slate-400"
                                  }`}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    
                    {/* Feedback Prompt & Follow-ups */}
                    {msg.role === "assistant" && idx === messages.length - 1 && !isLoading && (
                      <div className="space-y-3">
                        {msg.matchedQuestion && !feedbackGiven[idx] && (
                          <motion.div 
                            initial={{ opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                            className="flex items-center gap-3 px-1"
                          >
                            <span className="text-[10px] font-medium text-slate-400 uppercase tracking-wider">
                              Helpful?
                            </span>
                            <div className="flex gap-1.5">
                              <button 
                                onClick={() => handleFeedback(idx, true)}
                                className="px-3 py-1 bg-white border border-slate-200 rounded-full text-[10px] font-bold text-slate-600 hover:bg-emerald-50 hover:border-emerald-200 hover:text-emerald-600 transition-all shadow-sm"
                              >
                                Yes
                              </button>
                              <button 
                                onClick={() => handleFeedback(idx, false)}
                                className="px-3 py-1 bg-white border border-slate-200 rounded-full text-[10px] font-bold text-slate-600 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 transition-all shadow-sm"
                              >
                                No
                              </button>
                            </div>
                          </motion.div>
                        )}

                        <motion.div 
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          transition={{ delay: 0.3 }}
                          className="flex flex-wrap gap-2 px-1"
                        >
                          {FOLLOW_UPS.map((followUp, fIdx) => (
                            <button
                              key={fIdx}
                              onClick={() => handleSend(followUp)}
                              className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-xl text-[10px] font-semibold text-slate-500 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-600 transition-all shadow-sm flex items-center gap-1"
                            >
                              <ChevronRight size={12} />
                              {followUp}
                            </button>
                          ))}
                        </motion.div>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          
          {isLoading && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex flex-col gap-3"
            >
              <div className="flex justify-start">
                <div className="flex gap-3 max-w-[85%]">
                  <div className="w-8 h-8 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                    <Bot size={18} />
                  </div>
                  <div className="bg-slate-100 px-4 py-3 rounded-2xl rounded-tl-none flex gap-1 items-center">
                    <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce [animation-delay:-0.3s]" />
                    <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce [animation-delay:-0.15s]" />
                    <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce" />
                  </div>
                </div>
              </div>
              
              <motion.div 
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5 }}
                className="flex flex-wrap gap-2 pl-11"
              >
                <span className="w-full text-[9px] font-bold text-slate-400 uppercase tracking-widest mb-1">
                  While you wait, maybe ask:
                </span>
                {FOLLOW_UPS.slice(0, 3).map((followUp, fIdx) => (
                  <button
                    key={fIdx}
                    onClick={() => handleSend(followUp)}
                    className="px-3 py-1.5 bg-white border border-slate-200 rounded-xl text-[10px] font-semibold text-slate-400 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-600 transition-all shadow-sm flex items-center gap-1"
                  >
                    <ChevronRight size={12} />
                    {followUp}
                  </button>
                ))}
              </motion.div>
            </motion.div>
          )}
          <div ref={messagesEndRef} />
        </main>

        {/* Quick Suggestions */}
        {messages.length < 3 && !isLoading && (
          <div className="px-6 py-2 overflow-x-auto flex gap-2 no-scrollbar">
            {FAQS.slice(0, 4).map((faq) => (
              <button
                key={faq.id}
                onClick={() => handleQuickQuestion(faq.question)}
                className="whitespace-nowrap px-4 py-2 bg-indigo-50 text-indigo-700 text-xs font-medium rounded-full border border-indigo-100 hover:bg-indigo-100 transition-colors flex items-center gap-1.5"
              >
                <ChevronRight size={14} />
                {faq.question}
              </button>
            ))}
          </div>
        )}

        {/* Input Area */}
        <footer className="p-6 bg-white border-t border-slate-100 relative">
          <AnimatePresence>
            {notification && (
              <motion.div 
                initial={{ opacity: 0, y: 20, x: "-50%" }}
                animate={{ opacity: 1, y: 0, x: "-50%" }}
                exit={{ opacity: 0, y: 20, x: "-50%" }}
                className={`fixed bottom-24 left-1/2 transform -translate-x-1/2 px-4 py-2 rounded-full text-xs font-bold shadow-2xl z-50 flex items-center gap-2 ${
                  notification.type === "success" ? "bg-emerald-600 text-white" : "bg-slate-800 text-white"
                }`}
              >
                {notification.type === "success" ? <Check size={14} /> : <Info size={14} />}
                {notification.message}
              </motion.div>
            )}
            {errorStatus && (
              <motion.div 
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                className="mb-4 p-4 bg-amber-50 border border-amber-200 rounded-2xl text-[11px] text-amber-800 flex items-start gap-3 shadow-sm shadow-amber-100/50"
              >
                <div className="p-1.5 bg-amber-100 text-amber-600 rounded-lg shrink-0">
                  <Info size={14} />
                </div>
                <div className="flex-1 space-y-3">
                  <div className="markdown-content prose-sm">
                    <Markdown>{errorStatus}</Markdown>
                  </div>
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={() => handleSend(messages[messages.length - 1]?.role === "user" ? messages[messages.length - 1].content! : "")}
                      className="px-3 py-1 bg-amber-200/50 hover:bg-amber-200 text-amber-900 font-bold rounded-lg transition-colors flex items-center gap-1.5"
                    >
                      <RefreshCw size={12} />
                      Retry Last
                    </button>
                    <button 
                      onClick={() => window.location.reload()}
                      className="px-3 py-1 bg-white/50 hover:bg-white text-amber-700 font-bold rounded-lg border border-amber-200 transition-colors"
                    >
                      Refresh App
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <div className="relative flex items-end gap-2 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 focus-within:ring-2 focus-within:ring-indigo-500/20 focus-within:border-indigo-500 transition-all">
            <textarea
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                if (errorStatus?.includes("Message Required")) {
                  setErrorStatus(null);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Ask a question... (Supports Markdown)"
              rows={1}
              className="w-full bg-transparent border-none focus:outline-none text-sm placeholder:text-slate-400 resize-none max-h-32 py-1"
              style={{ height: "auto" }}
              onInput={(e) => {
                const target = e.target as HTMLTextAreaElement;
                target.style.height = "auto";
                target.style.height = `${target.scrollHeight}px`;
              }}
            />
            <button
              onClick={() => handleSend()}
              disabled={!input.trim() || isLoading}
              className="p-2.5 bg-indigo-600 text-white rounded-xl hover:bg-indigo-700 disabled:opacity-50 disabled:hover:bg-indigo-600 transition-all shadow-lg shadow-indigo-200 shrink-0 mb-0.5"
            >
              <Send size={20} />
            </button>
          </div>
        </footer>

        <AnimatePresence>
          {showProfile && user && (
            <UserProfile 
              user={user}
              messages={messages}
              onClose={() => setShowProfile(false)}
            />
          )}
        </AnimatePresence>

        <AnimatePresence>
          {selectedFAQ && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setSelectedFAQ(null)}
                className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
              />
              <motion.div 
                initial={{ opacity: 0, scale: 0.9, y: 20 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.9, y: 20 }}
                className="relative w-full max-w-lg bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-100"
              >
                <div className="px-6 py-4 border-b border-slate-100 bg-slate-50 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 bg-indigo-100 text-indigo-600 rounded-lg flex items-center justify-center">
                      <HelpCircle size={18} />
                    </div>
                    <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Original FAQ Entry</span>
                  </div>
                  <button 
                    onClick={() => setSelectedFAQ(null)}
                    className="p-1.5 hover:bg-slate-200 rounded-full transition-colors"
                  >
                    <X size={18} className="text-slate-500" />
                  </button>
                </div>
                <div className="p-8 space-y-6">
                  <div className="space-y-2">
                    <span className="px-2 py-0.5 bg-indigo-50 text-indigo-600 text-[10px] font-bold uppercase tracking-wider rounded-md">
                      {selectedFAQ.category}
                    </span>
                    <h3 className="text-xl font-bold text-slate-800 leading-tight">
                      {selectedFAQ.question}
                    </h3>
                  </div>
                  <div className="prose prose-sm text-slate-600 leading-relaxed bg-slate-50 p-6 rounded-2xl border border-slate-100">
                    <Markdown>{selectedFAQ.answer}</Markdown>
                  </div>
                  <div className="flex justify-end">
                    <button 
                      onClick={() => setSelectedFAQ(null)}
                      className="px-6 py-2.5 bg-indigo-600 text-white text-sm font-bold rounded-xl hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100"
                    >
                      Got it, thanks!
                    </button>
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
