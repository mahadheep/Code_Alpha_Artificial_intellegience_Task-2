import { useState, useEffect } from "react";
import { motion } from "motion/react";
import Markdown from "react-markdown";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from "recharts";
import { getFeedbackStats } from "../firebase";
import { ArrowLeft, ThumbsUp, ThumbsDown, MessageSquare, AlertCircle } from "lucide-react";

export default function Analytics({ onBack }: { onBack: () => void }) {
  const [stats, setStats] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchStats() {
      try {
        const data = await getFeedbackStats();
        if (data) {
          // Process data for charts
          const faqMap = new Map();
          data.forEach((item: any) => {
            const key = item.matchedQuestion || "Unmatched";
            if (!faqMap.has(key)) {
              faqMap.set(key, { name: key, positive: 0, negative: 0, total: 0 });
            }
            const stat = faqMap.get(key);
            stat.total++;
            if (item.isPositive) stat.positive++;
            else stat.negative++;
          });
          
          const chartData = Array.from(faqMap.values())
            .sort((a, b) => b.total - a.total)
            .slice(0, 10)
            .map(item => ({
              ...item,
              satisfaction: Math.round((item.positive / item.total) * 100)
            }));
            
          setStats(chartData);
        } else {
          setError("I couldn't retrieve the feedback data right now. 📊\n\nThis could be because:\n* There is **no feedback** recorded yet\n* There is a **temporary connection issue** with the database");
        }
      } catch (err) {
        console.error("Fetch stats error:", err);
        setError("**Error Loading Data:** We encountered a problem while fetching the analytics dashboard. Please try again later.");
      } finally {
        setLoading(false);
      }
    }
    fetchStats();
  }, []);

  return (
    <div className="flex flex-col h-full bg-slate-50">
      <header className="px-6 py-4 bg-white border-b border-slate-100 flex items-center gap-4">
        <button onClick={onBack} className="p-2 hover:bg-slate-100 rounded-lg transition-colors">
          <ArrowLeft size={20} />
        </button>
        <h2 className="font-bold text-slate-800 text-lg">Feedback Analytics</h2>
      </header>

      <main className="flex-1 overflow-y-auto p-6 space-y-8">
        {loading ? (
          <div className="flex items-center justify-center h-64">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600"></div>
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center h-64 text-center p-8 bg-white rounded-3xl border border-slate-100 shadow-sm">
            <div className="p-4 bg-amber-50 text-amber-600 rounded-full mb-4">
              <AlertCircle size={32} />
            </div>
            <div className="markdown-content text-slate-600 max-w-sm">
              <Markdown>{error}</Markdown>
            </div>
          </div>
        ) : (
          <>
            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
                <div className="flex items-center gap-3 mb-2">
                  <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg"><ThumbsUp size={20} /></div>
                  <span className="text-sm font-medium text-slate-500">Total Positive</span>
                </div>
                <div className="text-2xl font-bold text-slate-800">
                  {stats.reduce((acc, curr) => acc + curr.positive, 0)}
                </div>
              </div>
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
                <div className="flex items-center gap-3 mb-2">
                  <div className="p-2 bg-rose-50 text-rose-600 rounded-lg"><ThumbsDown size={20} /></div>
                  <span className="text-sm font-medium text-slate-500">Total Negative</span>
                </div>
                <div className="text-2xl font-bold text-slate-800">
                  {stats.reduce((acc, curr) => acc + curr.negative, 0)}
                </div>
              </div>
              <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
                <div className="flex items-center gap-3 mb-2">
                  <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg"><MessageSquare size={20} /></div>
                  <span className="text-sm font-medium text-slate-500">Total Feedback</span>
                </div>
                <div className="text-2xl font-bold text-slate-800">
                  {stats.reduce((acc, curr) => acc + curr.total, 0)}
                </div>
              </div>
            </div>

            {/* Chart */}
            <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-100">
              <h3 className="font-bold text-slate-800 mb-6">Top FAQs by Satisfaction (%)</h3>
              <div className="h-[300px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stats} layout="vertical" margin={{ left: 40, right: 40 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                    <XAxis type="number" domain={[0, 100]} hide />
                    <YAxis 
                      dataKey="name" 
                      type="category" 
                      width={120} 
                      tick={{ fontSize: 10, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip 
                      cursor={{ fill: '#f8fafc' }}
                      contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)' }}
                    />
                    <Bar dataKey="satisfaction" radius={[0, 4, 4, 0]} barSize={20}>
                      {stats.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.satisfaction > 70 ? '#10b981' : entry.satisfaction > 40 ? '#f59e0b' : '#ef4444'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Table */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-100 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100">
                <h3 className="font-bold text-slate-800">Detailed FAQ Performance</h3>
              </div>
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500 font-bold">
                    <th className="px-6 py-3">FAQ Question</th>
                    <th className="px-6 py-3 text-center">Positive</th>
                    <th className="px-6 py-3 text-center">Negative</th>
                    <th className="px-6 py-3 text-center">Satisfaction</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stats.map((item, i) => (
                    <tr key={i} className="text-sm hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4 font-medium text-slate-700 max-w-xs truncate">{item.name}</td>
                      <td className="px-6 py-4 text-center text-emerald-600 font-bold">{item.positive}</td>
                      <td className="px-6 py-4 text-center text-rose-600 font-bold">{item.negative}</td>
                      <td className="px-6 py-4 text-center">
                        <span className={`px-2 py-1 rounded-full text-[10px] font-bold ${
                          item.satisfaction > 70 ? 'bg-emerald-50 text-emerald-600' : 
                          item.satisfaction > 40 ? 'bg-amber-50 text-amber-600' : 
                          'bg-rose-50 text-rose-600'
                        }`}>
                          {item.satisfaction}%
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
