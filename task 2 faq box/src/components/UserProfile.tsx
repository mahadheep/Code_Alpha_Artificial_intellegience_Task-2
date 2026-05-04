import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import Markdown from "react-markdown";
import { User, Mail, Calendar, MessageSquare, History, X, LogOut, Edit2, Check, AlertCircle, RefreshCw } from "lucide-react";
import { ChatMessage } from "../services/chatService";
import { auth } from "../firebase";
import { signOut, updateProfile, updateEmail } from "firebase/auth";

interface UserProfileProps {
  user: any;
  messages: ChatMessage[];
  onClose: () => void;
}

export default function UserProfile({ user, messages, onClose }: UserProfileProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [newName, setNewName] = useState(user.displayName || "");
  const [newEmail, setNewEmail] = useState(user.email || "");
  const [isUpdating, setIsUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const assistantMessages = messages.filter(m => m.role === "assistant" && m.content !== "Hello! I'm your FAQ assistant. How can I help you today?");
  
  useEffect(() => {
    if (error) {
      // Security checks are persistent, other failures clear after 5s
      const isPersistent = error.includes("Security Check Required");
      if (!isPersistent) {
        const timer = setTimeout(() => setError(null), 5000);
        return () => clearTimeout(timer);
      }
    }
  }, [error]);

  useEffect(() => {
    if (success) {
      const timer = setTimeout(() => setSuccess(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [success]);

  const handleUpdateProfile = async () => {
    setIsUpdating(true);
    setError(null);
    setSuccess(null);
    try {
      if (newName !== user.displayName) {
        await updateProfile(auth.currentUser!, { displayName: newName });
      }
      if (newEmail !== user.email) {
        await updateEmail(auth.currentUser!, newEmail);
      }
      setSuccess("Profile updated successfully!");
      setIsEditing(false);
    } catch (err: any) {
      console.error("Update error:", err);
      if (err.code === "auth/requires-recent-login") {
        setError("**Security Check Required:** For your protection, please logout and login again before updating sensitive information like your email.");
      } else {
        setError(`**Update Failed:** ${err.message || "An unexpected error occurred while saving your profile."}`);
      }
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <motion.div 
      initial={{ opacity: 0, x: 300 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 300 }}
      className="fixed inset-y-0 right-0 w-full sm:w-96 bg-white shadow-2xl z-50 flex flex-col border-l border-slate-100"
    >
      {/* Header */}
      <div className="p-6 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-indigo-100 text-indigo-600 rounded-xl">
            <User size={20} />
          </div>
          <h2 className="font-bold text-slate-800">Your Profile</h2>
        </div>
        <button 
          onClick={onClose}
          className="p-2 hover:bg-slate-200 rounded-full transition-colors"
        >
          <X size={20} className="text-slate-500" />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6 space-y-8 scrollbar-thin scrollbar-thumb-slate-200 scrollbar-track-transparent">
        {/* User Details */}
        <section className="space-y-4">
          <div className="flex flex-col items-center gap-3 text-center">
            {user.photoURL ? (
              <img src={user.photoURL} alt={user.displayName} className="w-20 h-20 rounded-full shadow-md border-4 border-white" referrerPolicy="no-referrer" />
            ) : (
              <div className="w-20 h-20 bg-indigo-500 text-white rounded-full flex items-center justify-center text-3xl font-bold shadow-md">
                {user.displayName?.charAt(0) || user.email?.charAt(0) || "U"}
              </div>
            )}
            
            <div className="w-full space-y-3">
              <div className="relative group">
                {isEditing ? (
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest text-left block">Display Name</label>
                      <input 
                        type="text" 
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all"
                        placeholder="Your name"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest text-left block">Email Address</label>
                      <input 
                        type="email" 
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none transition-all"
                        placeholder="Email"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button 
                        onClick={handleUpdateProfile}
                        disabled={isUpdating}
                        className="flex-1 py-2 bg-indigo-600 text-white text-xs font-bold rounded-xl hover:bg-indigo-700 transition-all flex items-center justify-center gap-2"
                      >
                        {isUpdating ? <RefreshCw size={14} className="animate-spin" /> : <Check size={14} />}
                        Save Changes
                      </button>
                      <button 
                        onClick={() => { setIsEditing(false); setNewName(user.displayName || ""); setNewEmail(user.email || ""); setError(null); }}
                        className="px-4 py-2 bg-slate-100 text-slate-600 text-xs font-bold rounded-xl hover:bg-slate-200 transition-all"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col items-center">
                    <div className="flex items-center gap-2">
                      <h3 className="text-lg font-bold text-slate-800">{user.displayName || "Support User"}</h3>
                      <button 
                        onClick={() => setIsEditing(true)}
                        className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-all"
                      >
                        <Edit2 size={14} />
                      </button>
                    </div>
                    <div className="flex items-center justify-center gap-1.5 text-slate-500 text-sm">
                      <Mail size={14} />
                      <span>{user.email}</span>
                    </div>
                  </div>
                )}
              </div>

              <AnimatePresence>
                {error && (
                  <motion.div 
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="p-3 bg-rose-50 border border-rose-100 rounded-xl text-[11px] text-rose-600 text-left flex items-start gap-2"
                  >
                    <AlertCircle size={14} className="shrink-0 mt-0.5" />
                    <div className="markdown-content">
                      <Markdown>{error}</Markdown>
                    </div>
                  </motion.div>
                )}
                {success && (
                  <motion.div 
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-[11px] text-emerald-600 text-left flex items-start gap-2"
                  >
                    <Check size={14} className="shrink-0 mt-0.5" />
                    <span>{success}</span>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>

          <div className="p-4 bg-slate-50 rounded-2xl border border-slate-100 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400 font-medium">Account Status</span>
              <span className="px-2 py-0.5 bg-emerald-100 text-emerald-700 rounded-full font-bold uppercase tracking-wider text-[9px]">Verified</span>
            </div>
            <div className="flex items-center gap-2 text-sm text-slate-600">
              <Calendar size={16} className="text-slate-400" />
              <span>Member since April 2026</span>
            </div>
          </div>
        </section>

        {/* Activity Summary */}
        <section className="space-y-4">
          <div className="flex items-center gap-2 text-slate-800 font-bold px-1">
            <History size={18} className="text-indigo-500" />
            <h3>Activity Summary</h3>
          </div>
          
          <div className="grid grid-cols-2 gap-3">
            <div className="p-4 bg-indigo-50/50 rounded-2xl border border-indigo-100/50 text-center">
              <div className="text-2xl font-black text-indigo-600 leading-none mb-1">{messages.filter(m => m.role === "user").length}</div>
              <div className="text-[10px] font-bold text-indigo-400 uppercase tracking-wider">Questions Asked</div>
            </div>
            <div className="p-4 bg-emerald-50/50 rounded-2xl border border-emerald-100/50 text-center">
              <div className="text-2xl font-black text-emerald-600 leading-none mb-1">{assistantMessages.length}</div>
              <div className="text-[10px] font-bold text-emerald-400 uppercase tracking-wider">Smart Answers</div>
            </div>
          </div>
        </section>

        {/* Recent Chat Summaries */}
        <section className="space-y-4">
          <div className="flex items-center gap-2 text-slate-800 font-bold px-1">
            <MessageSquare size={18} className="text-indigo-500" />
            <h3>Recent Interactions</h3>
          </div>
          
          <div className="space-y-3">
            {assistantMessages.length > 0 ? (
              assistantMessages.slice(-3).reverse().map((msg, i) => (
                <div key={i} className="p-3 bg-white border border-slate-100 rounded-xl shadow-sm hover:border-indigo-200 transition-all group relative overflow-hidden">
                  {msg.matchedQuestion && (
                    <div className="absolute top-0 right-0 px-2 py-0.5 bg-emerald-100 text-emerald-700 text-[8px] font-black uppercase tracking-widest rounded-bl-lg">
                      Matched
                    </div>
                  )}
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="px-1.5 py-0.5 bg-slate-100 text-slate-500 text-[9px] font-bold uppercase tracking-wider rounded-md">
                      {msg.category || "General"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed italic">
                    "{ (msg.content.startsWith("ERROR_TYPE:") ? msg.content.split("\n\n").slice(1).join("\n\n") : msg.content).replace(/[#*]/g, '').trim().slice(0, 100)}..."
                  </p>
                </div>
              ))
            ) : (
              <div className="text-center py-6 px-4 bg-slate-50 rounded-2xl text-slate-400 text-xs italic">
                No recent interactions to display yet.
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Footer Actions */}
      <div className="p-6 border-t border-slate-100 bg-slate-50/50">
        <button 
          onClick={() => signOut(auth)}
          className="w-full flex items-center justify-center gap-2 py-3 bg-white border border-slate-200 text-rose-500 font-bold rounded-2xl hover:bg-rose-50 hover:border-rose-100 transition-all shadow-sm"
        >
          <LogOut size={18} />
          Logout from Account
        </button>
      </div>
    </motion.div>
  );
}
