import { useState, useEffect, useCallback } from 'react'
import { api } from '../../../utils/api'
import {
  isTeacher,
  getAssignedClass,
  getTeacherScopeClass,
  getScopedDashboardCacheKey
} from '../../../utils/accessControl'
import { Users, AlertCircle, FileText, TrendingUp, CalendarDays, BarChart3, PieChart as PieChartIcon, BarChart2, RefreshCw, CheckCircle2, GraduationCap, Send } from 'lucide-react'
import { AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'
import { triggerDailySummary, isDailySummarySentToday } from '../../../services/dailySummaryScheduler'
import { getCambodiaNowParts, getDailySummaryScheduleForDay } from '../../../services/telegram'

export default function AdminDashboard({ session }) {
  const teacherMode = isTeacher(session)
  const assignedClass = teacherMode ? getAssignedClass(session) : ''
  const scopeClass = getTeacherScopeClass(session)
  const cacheKey = getScopedDashboardCacheKey(scopeClass)
  const cacheTimeKey = `${cacheKey}_time`

  const [data, setData] = useState(() => {
    try {
      const cached = localStorage.getItem(cacheKey)
      if (cached) return JSON.parse(cached)
    } catch (e) {}
    return null
  })
  const [loading, setLoading] = useState(() => {
    try {
      const cached = localStorage.getItem(cacheKey)
      return !cached
    } catch (e) {
      return true
    }
  })
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [lastSynced, setLastSynced] = useState(() => {
    try {
      const t = localStorage.getItem(cacheTimeKey) || (!teacherMode ? localStorage.getItem('school_dashboard_cache_time') : null)
      return t ? Number(t) : null
    } catch (e) {
      return null
    }
  })
  const [toast, setToast] = useState(null)
  const [summarySentToday, setSummarySentToday] = useState(false)
  const [isSendingSummary, setIsSendingSummary] = useState(false)

  useEffect(() => {
    let mounted = true
    const checkSent = async () => {
      const today = getCambodiaNowParts().date
      const sent = await isDailySummarySentToday(today)
      if (mounted) setSummarySentToday(sent)
    }
    checkSent()
    const onSent = () => { if (mounted) setSummarySentToday(true) }
    window.addEventListener('school_daily_summary_sent', onSent)
    return () => {
      mounted = false
      window.removeEventListener('school_daily_summary_sent', onSent)
    }
  }, [])

  const handleSendDailySummaryNow = async () => {
    setIsSendingSummary(true)
    try {
      const today = getCambodiaNowParts().date
      const res = await triggerDailySummary(today, true)
      if (res && res.success) {
        setSummarySentToday(true)
        setToast({ type: 'success', message: `បានផ្ញើរបាយការណ៍សង្ខេបវត្តមានប្រចាំថ្ងៃទៅ Telegram (${res.count} ក្រុម) ជោគជ័យ!` })
      } else {
        setToast({ type: 'error', message: res.error || 'បរាជ័យក្នុងការផ្ញើរបាយការណ៍សង្ខេប' })
      }
      setTimeout(() => setToast(null), 4000)
    } catch (err) {
      setToast({ type: 'error', message: 'កំហុសពេលផ្ញើ: ' + err.message })
      setTimeout(() => setToast(null), 4000)
    } finally {
      setIsSendingSummary(false)
    }
  }

  const loadData = useCallback(async (force = false) => {
    if (force) setIsRefreshing(true)
    try {
      const res = await api('admin.dashboardStats', { force, scopeClass })
      if (res && res.success && res.data) {
        setData(res.data)
        const nowTs = Date.now()
        try {
          localStorage.setItem(cacheTimeKey, String(nowTs))
        } catch (e) {}
        setLastSynced(nowTs)
        if (force) {
          setToast({ type: 'success', message: 'បានទាញយកទិន្នន័យថ្មីពី Cloud រួចរាល់!' })
          setTimeout(() => setToast(null), 3000)
        }
      } else if (force) {
        setToast({ type: 'error', message: 'មិនអាចទាញទិន្នន័យបានទេ សូមពិនិត្យ Internet!' })
        setTimeout(() => setToast(null), 3000)
      }
    } catch (err) {
      console.error('Failed to load admin dashboard stats:', err)
      if (force) {
        setToast({ type: 'error', message: 'មានបញ្ហាក្នុងការទាញទិន្នន័យ!' })
        setTimeout(() => setToast(null), 3000)
      }
    } finally {
      setLoading(false)
      setIsRefreshing(false)
    }
  }, [scopeClass, cacheTimeKey])

  useEffect(() => {
    try {
      const cached = localStorage.getItem(cacheKey)
      if (cached) {
        setData(JSON.parse(cached))
        const t = localStorage.getItem(cacheTimeKey) || (!teacherMode ? localStorage.getItem('school_dashboard_cache_time') : null)
        setLastSynced(t ? Number(t) : null)
        setLoading(false)
        return
      }
    } catch (e) {}
    loadData(false)
  }, [cacheKey, cacheTimeKey, teacherMode, loadData])

  const formatLastSynced = (ts) => {
    if (!ts) return 'ទិន្នន័យពី Cache ក្នុងម៉ាស៊ីន (សន្សំ Quota)'
    try {
      const d = new Date(ts)
      const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
      const date = d.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })
      return `ទាញទិន្នន័យចុងក្រោយ៖ ${time} (${date})`
    } catch (e) {
      return 'ទិន្នន័យពី Cache ក្នុងម៉ាស៊ីន'
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full min-h-[400px]">
        <div className="w-12 h-12 border-[5px] border-indigo-100 border-t-indigo-600 rounded-full animate-spin"></div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6 max-w-7xl mx-auto w-full pb-10">

      {/* Toast Notification */}
      {toast && (
        <div className={`flex items-center gap-2.5 px-4 py-3 rounded-2xl text-[13px] font-bold shadow-sm border animate-in fade-in ${
          toast.type === 'success'
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
            : 'bg-rose-50 text-rose-700 border-rose-200'
        }`}>
          {toast.type === 'success' ? <CheckCircle2 size={17} className="shrink-0" /> : <AlertCircle size={17} className="shrink-0" />}
          <span>{toast.message}</span>
        </div>
      )}

     
      {/* Top Sync / Refresh Bar (Manual Firebase Fetch & Telegram Daily Summary) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white rounded-[20px] px-5 py-3.5 shadow-[0_4px_20px_rgb(0,0,0,0.03)] border border-slate-100">
        <div className="flex items-center gap-2.5 text-[12px] sm:text-[13px] font-bold text-slate-500">
          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
          <span>{formatLastSynced(lastSynced)}</span>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {!teacherMode && (() => {
            const todaySchedule = getDailySummaryScheduleForDay(getCambodiaNowParts().dayOfWeek)
            const btnTitle = todaySchedule.enabled ? `របាយការណ៍${todaySchedule.shortLabel}` : 'របាយការណ៍ប្រចាំថ្ងៃ'
            return (
              <button
                type="button"
                onClick={handleSendDailySummaryNow}
                disabled={isSendingSummary}
                className={`flex items-center justify-center gap-2 py-2 px-3.5 rounded-xl font-bold text-[12.5px] transition-all shadow-xs cursor-pointer border ${
                  summarySentToday
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                    : 'bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100'
                } disabled:opacity-60`}
                title="ផ្ញើរបាយការណ៍សង្ខេបវត្តមានប្រចាំថ្ងៃទៅកាន់ Telegram Channel"
              >
                <Send size={14} className={isSendingSummary ? 'animate-pulse' : ''} />
                <span>{isSendingSummary ? 'កំពុងផ្ញើ...' : summarySentToday ? `${btnTitle} (ផ្ញើរួច)` : `ផ្ញើ${btnTitle}`}</span>
              </button>
            )
          })()}

          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={isRefreshing}
            className="flex items-center justify-center gap-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 hover:border-indigo-200 py-2 px-4 rounded-xl font-bold text-[13px] transition-all shadow-xs hover:shadow hover:-translate-y-0.5 disabled:opacity-60 cursor-pointer shrink-0"
            title="ចុចដើម្បីទាញយកទិន្នន័យស្ថិតិថ្មីបំផុតពី Cloud Firebase"
          >
            <RefreshCw size={15} strokeWidth={2.3} className={`text-indigo-600 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>{isRefreshing ? 'កំពុងទាញទិន្នន័យ...' : 'ទាញទិន្នន័យថ្មី'}</span>
          </button>
        </div>
      </div>
      
      {/* Top Stats - Focused on Absences and Leaves */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-6">
        <div className="bg-white rounded-[20px] sm:rounded-[24px] p-4 sm:p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-slate-100 flex flex-col justify-center relative overflow-hidden group hover:-translate-y-1 transition-transform">
          <div className="absolute -right-4 -top-4 w-20 sm:w-24 h-20 sm:h-24 bg-blue-500/5 rounded-full transition-transform group-hover:scale-150 duration-500"></div>
          <div className="flex items-center gap-2 sm:gap-3 mb-2.5 sm:mb-4 relative z-10">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-blue-50 text-blue-500 flex items-center justify-center shrink-0">
              <Users size={17} strokeWidth={2.5} className="sm:w-5 sm:h-5" />
            </div>
            <div className="text-[12px] sm:text-[14px] font-bold text-slate-500 truncate">សិស្សសរុប</div>
          </div>
          <div className="text-2xl sm:text-3xl lg:text-4xl font-black text-slate-800 relative z-10">{data?.totalStudents ?? 0}</div>
        </div>
        
        <div className="bg-white rounded-[20px] sm:rounded-[24px] p-4 sm:p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-rose-100 flex flex-col justify-center relative overflow-hidden group hover:-translate-y-1 transition-transform">
          <div className="absolute -right-4 -top-4 w-20 sm:w-24 h-20 sm:h-24 bg-rose-500/5 rounded-full transition-transform group-hover:scale-150 duration-500"></div>
          <div className="flex items-center gap-2 sm:gap-3 mb-2.5 sm:mb-4 relative z-10">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-rose-50 text-rose-500 flex items-center justify-center shrink-0">
              <AlertCircle size={17} strokeWidth={2.5} className="sm:w-5 sm:h-5" />
            </div>
            <div className="text-[12px] sm:text-[14px] font-bold text-slate-500 truncate">អវត្តមានសរុប</div>
          </div>
          <div className="text-2xl sm:text-3xl lg:text-4xl font-black text-rose-500 relative z-10">{data?.totalAbsent ?? 0}</div>
        </div>

        <div className="bg-white rounded-[20px] sm:rounded-[24px] p-4 sm:p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-amber-100 flex flex-col justify-center relative overflow-hidden group hover:-translate-y-1 transition-transform">
          <div className="absolute -right-4 -top-4 w-20 sm:w-24 h-20 sm:h-24 bg-amber-500/5 rounded-full transition-transform group-hover:scale-150 duration-500"></div>
          <div className="flex items-center gap-2 sm:gap-3 mb-2.5 sm:mb-4 relative z-10">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-amber-50 text-amber-500 flex items-center justify-center shrink-0">
              <FileText size={17} strokeWidth={2.5} className="sm:w-5 sm:h-5" />
            </div>
            <div className="text-[12px] sm:text-[14px] font-bold text-slate-500 truncate">ច្បាប់សរុប</div>
          </div>
          <div className="text-2xl sm:text-3xl lg:text-4xl font-black text-amber-500 relative z-10">{data?.totalLeave ?? 0}</div>
        </div>

        <div className="bg-indigo-600 rounded-[20px] sm:rounded-[24px] p-4 sm:p-6 shadow-[0_8px_30px_rgba(99,102,241,0.2)] flex flex-col justify-center relative overflow-hidden group text-white hover:-translate-y-1 transition-transform">
          <div className="absolute -right-4 -top-4 w-20 sm:w-24 h-20 sm:h-24 bg-white/10 rounded-full transition-transform group-hover:scale-150 duration-500"></div>
          <div className="absolute bottom-0 right-0 w-32 h-32 bg-white/5 rounded-full blur-2xl"></div>
          <div className="flex items-center gap-2 sm:gap-3 mb-2.5 sm:mb-4 relative z-10">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center shrink-0">
              <TrendingUp size={17} strokeWidth={2.5} className="text-white sm:w-5 sm:h-5" />
            </div>
            <div className="text-[12px] sm:text-[14px] font-bold text-indigo-100 truncate">អត្រាវត្តមានរួម</div>
          </div>
          <div className="text-2xl sm:text-3xl lg:text-4xl font-black text-white relative z-10">{data?.globalRate ?? 100}%</div>
        </div>
      </div>

      {/* Row 1: Weekly & Monthly Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        {/* Weekly Trend (Area Chart) */}
        <div className="bg-white rounded-[20px] sm:rounded-[24px] p-4 sm:p-6 lg:p-8 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-slate-100 flex flex-col h-full">
          <h3 className="text-[14px] sm:text-[16px] lg:text-lg font-black text-slate-800 mb-4 sm:mb-6 flex items-center gap-2">
            <CalendarDays size={18} className="text-rose-500" /> និន្នាការអវត្តមានប្រចាំសប្តាហ៍
          </h3>
          <div className="h-[210px] sm:h-[260px] w-full mt-auto">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data?.weeklyTrend} margin={{ top: 15, right: 10, left: -25, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorWeeklyAbsent" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#f43f5e" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="date" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 11, fontWeight: 700 }} dy={10}/>
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 700 }}/>
                <Tooltip 
                  cursor={{ stroke: '#cbd5e1', strokeWidth: 1, strokeDasharray: '4 4' }}
                  contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)', padding: '12px 16px' }}
                  labelStyle={{ fontWeight: 'bold', color: '#1e293b', marginBottom: '8px', fontSize: '15px' }}
                  itemStyle={{ fontWeight: 'bold', color: '#f43f5e', fontSize: '16px' }}
                  formatter={(value) => [value, 'អវត្តមាន']}
                />
                <Area type="monotone" dataKey="absent" stroke="#f43f5e" strokeWidth={3} fillOpacity={1} fill="url(#colorWeeklyAbsent)" activeDot={{ r: 6, fill: '#f43f5e', stroke: '#fff', strokeWidth: 2 }}/>
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Monthly Trend (Bar Chart) */}
        <div className="bg-white rounded-[20px] sm:rounded-[24px] p-4 sm:p-6 lg:p-8 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-slate-100 flex flex-col h-full">
          <h3 className="text-[14px] sm:text-[16px] lg:text-lg font-black text-slate-800 mb-4 sm:mb-6 flex items-center gap-2">
            <BarChart3 size={18} className="text-indigo-500" /> ទិន្នន័យអវត្តមានប្រចាំខែ
          </h3>
          <div className="h-[210px] sm:h-[260px] w-full mt-auto">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.monthlyTrend} margin={{ top: 15, right: 10, left: -25, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 11, fontWeight: 700 }} dy={10}/>
                <YAxis allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 11, fontWeight: 700 }}/>
                <Tooltip 
                  cursor={{ fill: '#f8fafc' }}
                  contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1)', padding: '12px 16px' }}
                  labelStyle={{ fontWeight: 'bold', color: '#1e293b', marginBottom: '8px', fontSize: '15px' }}
                  itemStyle={{ fontWeight: 'bold', color: '#6366f1', fontSize: '16px' }}
                  formatter={(value) => [value, 'អវត្តមាន']}
                />
                <Bar dataKey="absent" fill="#6366f1" radius={[6, 6, 6, 6]} barSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 2: Grade & Class Charts (Hidden on Mobile) */}
      <div className="hidden sm:grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6">
        
        {/* Grade Trend (Pie/Donut Chart) */}
        <div className="bg-white rounded-[20px] sm:rounded-[24px] p-4 sm:p-6 lg:p-8 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-slate-100 flex flex-col h-full">
          <h3 className="text-[14px] sm:text-[16px] lg:text-lg font-black text-slate-800 mb-4 sm:mb-6 flex items-center gap-2">
            <PieChartIcon size={18} className="text-amber-500" /> អវត្តមានប្រចាំកម្រិតថ្នាក់ (Grade)
          </h3>
          <div className="h-[220px] sm:h-[260px] w-full mt-auto relative">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data?.gradeTrend || []}
                  cx="50%"
                  cy="50%"
                  innerRadius={70}
                  outerRadius={100}
                  paddingAngle={5}
                  dataKey="absent"
                  stroke="none"
                >
                  {(data?.gradeTrend || []).map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.fill} />
                  ))}
                </Pie>
                <Tooltip 
                  contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1), 0 8px 10px -6px rgb(0 0 0 / 0.1)', padding: '12px 16px' }}
                  itemStyle={{ fontWeight: 'bold', fontSize: '16px' }}
                  formatter={(value) => [value + ' នាក់', 'អវត្តមាន']}
                />
                <Legend 
                  verticalAlign="bottom" 
                  height={36} 
                  iconType="circle"
                  wrapperStyle={{ fontWeight: 'bold', fontSize: '13px', color: '#475569' }}
                />
              </PieChart>
            </ResponsiveContainer>
            {/* Center Text for Donut */}
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none pb-8">
              <span className="text-[12px] font-bold text-slate-400">សរុប</span>
              <span className="text-2xl font-black text-slate-800">
                {(data?.gradeTrend || []).reduce((acc, curr) => acc + curr.absent, 0)}
              </span>
            </div>
          </div>
        </div>

        {/* Class Trend (Horizontal Bar Chart) */}
        <div className="bg-white rounded-[24px] p-6 lg:p-8 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-slate-100 flex flex-col h-full">
          <h3 className="text-[16px] lg:text-lg font-black text-slate-800 mb-6 flex items-center gap-2">
            <BarChart2 size={20} className="text-blue-500" /> អវត្តមានប្រចាំថ្នាក់ (Class)
          </h3>
          <div className="h-[260px] w-full mt-auto">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.classTrend} layout="vertical" margin={{ top: 10, right: 30, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" horizontal={true} vertical={false} stroke="#f1f5f9" />
                <XAxis type="number" axisLine={false} tickLine={false} tick={{ fill: '#94a3b8', fontSize: 13, fontWeight: 700 }}/>
                <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fill: '#64748b', fontSize: 13, fontWeight: 700 }} width={45}/>
                <Tooltip 
                  cursor={{ fill: '#f8fafc' }}
                  contentStyle={{ borderRadius: '16px', border: 'none', boxShadow: '0 20px 25px -5px rgb(0 0 0 / 0.1)', padding: '12px 16px' }}
                  labelStyle={{ fontWeight: 'bold', color: '#1e293b', marginBottom: '8px', fontSize: '15px' }}
                  itemStyle={{ fontWeight: 'bold', color: '#3b82f6', fontSize: '16px' }}
                  formatter={(value) => [value, 'អវត្តមាន']}
                />
                <Bar dataKey="absent" fill="#3b82f6" radius={[0, 8, 8, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  )
}
