import { SearchX } from 'lucide-react'

/** Shown for any URL that is not a route of the app. */
export default function NotFound() {
  return (
    <main className="min-h-screen flex flex-col items-center justify-center p-6 bg-slate-50 relative overflow-hidden font-[family-name:var(--font-primary)]">
      {/* Same background glow as the login page */}
      <div className="absolute top-[-20%] left-[-10%] w-[70%] h-[70%] rounded-full bg-gradient-to-br from-indigo-300/30 via-purple-300/30 to-fuchsia-300/30 blur-[100px] pointer-events-none"></div>
      <div className="absolute bottom-[-20%] right-[-10%] w-[60%] h-[60%] rounded-full bg-gradient-to-tl from-sky-300/30 via-blue-300/30 to-cyan-300/30 blur-[100px] pointer-events-none"></div>

      <div className="w-full max-w-[420px] relative z-10 bg-white/70 backdrop-blur-xl rounded-[2rem] p-8 sm:p-10 shadow-[0_20px_60px_-15px_rgba(0,0,0,0.05)] border border-white flex flex-col items-center text-center animate-in slide-in-from-bottom-5 fade-in duration-700">
        <div className="w-16 h-16 rounded-2xl bg-indigo-50 text-indigo-500 flex items-center justify-center mb-5">
          <SearchX size={30} strokeWidth={2.2} />
        </div>
        <p className="text-[84px] leading-none font-black tracking-tight text-transparent bg-clip-text bg-gradient-to-r from-indigo-500 to-sky-500">
          404
        </p>
        <h1 className="text-[22px] font-extrabold text-slate-800 mt-4">រកមិនឃើញទំព័រនេះទេ</h1>
        <p className="text-[15px] font-medium text-slate-500 leading-relaxed mt-2">
          អាសយដ្ឋានដែលអ្នកបានវាយមិនមាននៅក្នុងប្រព័ន្ធទេ។
        </p>
      </div>
    </main>
  )
}
