import { useState, useEffect } from 'react'
import Login from './components/Login'
import Dashboard from './components/Dashboard'
import Attendance from './components/Attendance'
import Report from './components/Report'
import AdminLayout from './components/admin/AdminLayout'
import AdminLogin from './components/admin/AdminLogin'
import InstallAppBanner from './components/common/InstallAppBanner'
import AppUpdateBanner from './components/common/AppUpdateBanner'
import ErrorBoundary from './components/common/ErrorBoundary'
import NotFound from './components/common/NotFound'
import { loadSession, saveSession, clearSession, api } from './utils/api'
import { canAccessAdminPanel, isSuperAdmin } from './utils/accessControl'
import { ROUTES, useRoute, enterAdminRoute, leaveAdminRoute, mustSignInAgain } from './utils/adminRoute'
import { isFirebaseConfigured } from './services/firebase'
import { waitForAuthUser } from './services/auth'
import { recordIpChange, recordLogout } from './services/activityLog'
import { startDailySummaryScheduler } from './services/dailySummaryScheduler'
import { startMonthlyBackupScheduler } from './services/monthlyBackupScheduler'
import { syncOfflineAttendanceQueue } from './utils/offlineSync'
import { Home, ListChecks, LogOut, X, Loader2 } from 'lucide-react'

export default function App() {
  const [session, setSession] = useState(null)
  const [activeTab, setActiveTab] = useState('attendance')
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false)
  const route = useRoute()

  // Firebase restores its saved sign-in asynchronously; wait for it before
  // rendering, so no screen reads Firestore while still signed out.
  const [authChecked, setAuthChecked] = useState(() => !isFirebaseConfigured())

  // Check for existing session and initialize background services
  useEffect(() => {
    let cancelled = false
    let stopScheduler = () => {}
    let stopMonthlyBackup = () => {}

    const startBackgroundServices = () => {
      if (cancelled) return
      // 1. Background 5:00 PM Daily Summary scheduler for Telegram + monthly backup
      stopScheduler = startDailySummaryScheduler()
      stopMonthlyBackup = startMonthlyBackupScheduler()
      // 2. Sync once on app launch if online and signed in
      if (typeof navigator !== 'undefined' && navigator.onLine && loadSession()) {
        syncOfflineAttendanceQueue(api)
      }
    }

    const requireAdminSignIn = () => {
      clearSession()
      setSession(null)
      enterAdminRoute()
    }

    const applyFreshSession = (fresh) => {
      if (mustSignInAgain(fresh)) {
        requireAdminSignIn()
        return
      }
      saveSession(fresh)
      setSession(fresh)
      recordIpChange(fresh)
    }

    const boot = async () => {
      const existingSession = loadSession()

      if (!isFirebaseConfigured()) {
        if (mustSignInAgain(existingSession)) {
          requireAdminSignIn()
        } else if (existingSession) {
          setSession(existingSession)
          setActiveTab('attendance')
          recordIpChange(existingSession)
        }
        startBackgroundServices()
        return
      }

      const firebaseUser = await waitForAuthUser().catch(() => null)
      if (cancelled) return

      if (!firebaseUser) {
        // No Firebase sign-in on this device (e.g. a session from before the
        // security update): the user must sign in again.
        if (existingSession) clearSession()
        setSession(null)
        setAuthChecked(true)
        startBackgroundServices()
        return
      }

      if (mustSignInAgain(existingSession)) {
        requireAdminSignIn()
        setAuthChecked(true)
        startBackgroundServices()
        return
      }

      if (existingSession) {
        // Show the app right away (also works offline), then refresh role/class/status.
        setSession(existingSession)
        setActiveTab('attendance')
        setAuthChecked(true)
        startBackgroundServices()
        const res = await api('auth.refreshSession').catch(() => null)
        if (cancelled || !res) return
        if (res.success) {
          applyFreshSession({ ...existingSession, ...res.data, token: existingSession.token })
        } else if (res.revoked) {
          // Deleted, deactivated, or password reset by an admin
          clearSession()
          setSession(null)
        }
        return
      }

      // Signed in with Firebase but no local session (e.g. storage was cleared)
      const res = await api('auth.refreshSession').catch(() => null)
      if (cancelled) return
      if (res?.success) {
        applyFreshSession(res.data)
        setActiveTab('attendance')
      } else {
        clearSession()
      }
      setAuthChecked(true)
      startBackgroundServices()
    }

    boot()

    // Setup online listener for automatic offline queue synchronization
    const handleOnline = () => {
      if (loadSession()) syncOfflineAttendanceQueue(api)
    }
    window.addEventListener('online', handleOnline)

    return () => {
      cancelled = true
      stopScheduler()
      stopMonthlyBackup()
      window.removeEventListener('online', handleOnline)
    }
  }, [])

  // Keep each signed-in person on their own route: admins on #/arkadmin, everyone else on the original one
  useEffect(() => {
    if (!session) return
    if (isSuperAdmin(session)) enterAdminRoute()
    else leaveAdminRoute()
  }, [route, session])

  const handleLogin = (sessionData) => {
    setSession(sessionData)
    setActiveTab('attendance')
    // Upload anything recorded offline while signed out
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      syncOfflineAttendanceQueue(api)
    }
  }

  const handleLogout = () => {
    setShowLogoutConfirm(true)
  }

  const confirmLogout = async () => {
    setShowLogoutConfirm(false)
    await recordLogout(session)
    clearSession()
    setSession(null)
  }

  if (route === ROUTES.NOT_FOUND) return <NotFound />

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 size={32} className="animate-spin text-indigo-500" />
      </div>
    )
  }

  if (!session) {
    return (
      <>
        <AppUpdateBanner />
        {route === ROUTES.ADMIN ? <AdminLogin onLogin={handleLogin} /> : <Login onLogin={handleLogin} />}
      </>
    )
  }

  // Admin & Teacher Portal Routing
  if (canAccessAdminPanel(session)) {
    return (
      <>
        <AppUpdateBanner />
        <AdminLayout session={session} onLogout={handleLogout} onUpdateSession={(updated) => setSession(updated)} />
        {showLogoutConfirm && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
            <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity" onClick={() => setShowLogoutConfirm(false)}></div>
            <div className="bg-white rounded-3xl p-6 w-full max-w-sm shadow-[0_20px_60px_rgba(0,0,0,0.15)] relative z-10 animate-in fade-in zoom-in-95 duration-200">
              <button 
                className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full bg-slate-100 text-slate-400 hover:bg-slate-200 hover:text-slate-600 transition-colors"
                onClick={() => setShowLogoutConfirm(false)}
              >
                <X size={18} />
              </button>
              
              <div className="flex flex-col items-center text-center mt-2">
                <div className="w-16 h-16 bg-red-50 text-danger rounded-full flex items-center justify-center mb-4 border-4 border-white shadow-sm">
                  <LogOut size={28} strokeWidth={2.5} className="ml-1" />
                </div>
                <h3 className="text-[20px] font-extrabold text-slate-800 mb-2">ចាកចេញពីគណនី</h3>
                <p className="text-[15px] font-medium text-slate-500 mb-8 px-2">
                  តើអ្នកពិតជាចង់ចាកចេញពីប្រព័ន្ធមែនទេ?
                </p>

                <div className="flex gap-3 w-full">
                  <button 
                    className="flex-1 py-3 px-4 rounded-xl border border-slate-200 font-bold text-slate-600 hover:bg-slate-50 transition-colors"
                    onClick={() => setShowLogoutConfirm(false)}
                  >
                    បោះបង់
                  </button>
                  <button 
                    className="flex-1 py-3 px-4 rounded-xl bg-danger hover:bg-red-600 font-bold text-white shadow-md hover:shadow-lg transition-all"
                    onClick={confirmLogout}
                  >
                    ចាកចេញ
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </>
    )
  }

  // Define tabs - ONLY Home and Attendance for Monitors
  const tabs = [
    { id: 'dashboard', label: 'ទំព័រដើម', icon: Home },
    { id: 'attendance', label: 'វត្តមាន', icon: ListChecks },
  ]

  return (
    <div className="relative min-h-screen pb-[64px] bg-bg-base font-[family-name:var(--font-primary)] overflow-x-hidden max-w-full">
      {/* Top-Right Floating Install Alert Banner for Mobile Users */}
      <InstallAppBanner />
      <AppUpdateBanner />
      {/* Page Content */}
      <ErrorBoundary onReset={() => setActiveTab('dashboard')}>
        <div className="page-enter">
        {activeTab === 'dashboard' && (
          <Dashboard 
            session={session} 
            onLogout={handleLogout} 
            onNavigate={setActiveTab} 
            onUpdateSession={(updated) => setSession(updated)} 
          />
        )}
        {activeTab === 'attendance' && <Attendance session={session} onNavigate={setActiveTab} onLogout={handleLogout} />}
        {activeTab === 'report' && <Report session={session} onNavigate={setActiveTab} />}
      </div>
      </ErrorBoundary>

      {/* Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 h-[52px] bg-white/95 backdrop-blur-xl border-t border-slate-100 flex items-center justify-around z-[100] shadow-[0_-4px_20px_rgba(0,0,0,0.03)]">
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 min-w-[56px] py-1 px-3 rounded-lg transition-all duration-200 border-none bg-transparent cursor-pointer
                ${isActive ? 'text-accent font-bold scale-105' : 'text-slate-400 hover:text-slate-600 font-medium'}`}
            >
              <tab.icon size={isActive ? 20 : 19} strokeWidth={isActive ? 2.3 : 1.9} />
              <span className="text-[10px] sm:text-[11px] tracking-wide leading-none">{tab.label}</span>
            </button>
          )
        })}
      </nav>

      {/* Logout Confirmation Modal */}
      {showLogoutConfirm && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm transition-opacity" onClick={() => setShowLogoutConfirm(false)}></div>
          <div className="bg-white rounded-3xl p-6 w-full max-w-sm shadow-[0_20px_60px_rgba(0,0,0,0.15)] relative z-10 animate-in fade-in zoom-in-95 duration-200">
            <button 
              className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full bg-slate-100 text-slate-400 hover:bg-slate-200 hover:text-slate-600 transition-colors"
              onClick={() => setShowLogoutConfirm(false)}
            >
              <X size={18} />
            </button>
            
            <div className="flex flex-col items-center text-center mt-2">
              <div className="w-16 h-16 bg-red-50 text-danger rounded-full flex items-center justify-center mb-4 border-4 border-white shadow-sm">
                <LogOut size={28} strokeWidth={2.5} className="ml-1" />
              </div>
              <h3 className="text-[20px] font-extrabold text-slate-800 mb-2">ចាកចេញពីគណនី</h3>
              <p className="text-[15px] font-medium text-slate-500 mb-8 px-2">
                តើអ្នកពិតជាចង់ចាកចេញពីប្រព័ន្ធមែនទេ?
              </p>
              
              <div className="flex gap-3 w-full">
                <button 
                  className="flex-1 py-3.5 px-4 rounded-xl font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition-colors"
                  onClick={() => setShowLogoutConfirm(false)}
                >
                  បោះបង់
                </button>
                <button 
                  className="flex-1 py-3.5 px-4 rounded-xl font-bold text-white bg-gradient-to-r from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700 shadow-[0_4px_14px_0_rgb(225,29,72,0.39)] hover:shadow-[0_6px_20px_rgba(225,29,72,0.23)] hover:-translate-y-0.5 transition-all"
                  onClick={confirmLogout}
                >
                  ចាកចេញ
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
