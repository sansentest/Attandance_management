import { useState, useEffect } from 'react'
import { api, saveSession, getCachedSchoolSettings } from '../../utils/api'
import { isSuperAdmin } from '../../utils/accessControl'
import { markAdminSignIn } from '../../utils/adminRoute'
import { signOutAuth } from '../../services/auth'
import { ACTIVITY, lookupNetwork, recordActivity, recordFailedLogin } from '../../services/activityLog'
import { User, Lock, Eye, EyeOff, AlertCircle, Loader2 } from 'lucide-react'
import AppVersionBadge from '../common/AppVersionBadge'
import SchoolBackground from './login/SchoolBackground'

const FALLBACK_LOGO = `${import.meta.env.BASE_URL}icon-192.png`

const inputClass = (hasError) =>
  `peer w-full h-[54px] bg-slate-50 border rounded-2xl pl-12 pr-4 text-[16px] outline-none transition-all focus:bg-white focus:ring-4 ${
    hasError
      ? 'border-red-500 focus:ring-red-500/10'
      : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/10'
  }`

/** Login page for the admin route (#/arkadmin). Only accounts with the admin role may enter. */
export default function AdminLogin({ onLogin }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [schoolInfo, setSchoolInfo] = useState(() => getCachedSchoolSettings())

  useEffect(() => {
    let isMounted = true
    api('settings.get').then(res => {
      if (isMounted && res?.success && res.data?.school) {
        setSchoolInfo(res.data.school)
      }
    }).catch(() => {})
    return () => { isMounted = false }
  }, [])

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    const errors = {}
    if (!username) {
      errors.username = 'សូមបញ្ចូលឈ្មោះអ្នកប្រើប្រាស់'
    } else if (!/^[A-Za-z0-9_]{3,30}$/.test(username)) {
      errors.username = 'ទម្រង់ឈ្មោះមិនត្រឹមត្រូវទេ'
    }
    if (!password) {
      errors.password = 'សូមបញ្ចូលពាក្យសម្ងាត់'
    } else if (password.length < 6) {
      errors.password = 'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៦ តួអក្សរ'
    }
    setFieldErrors(errors)
    if (Object.keys(errors).length > 0) return

    setLoading(true)
    lookupNetwork() // started early so the Activity Log entry is written without delay
    try {
      const result = await api('auth.login', { username, password })

      if (!result.success) {
        recordFailedLogin(result.reason, username)
        setError(result.error || 'ការចូលប្រព័ន្ធបរាជ័យ។ សូមពិនិត្យមើលព័ត៌មានរបស់អ្នកម្ដងទៀត។')
        setLoading(false)
        return
      }

      if (!isSuperAdmin(result.data)) {
        // auth.login already signed this account in to Firebase; undo that before refusing it.
        await signOutAuth()
        recordActivity(ACTIVITY.DENIED, { username })
        setPassword('')
        setError('ទំព័រនេះសម្រាប់តែអ្នកគ្រប់គ្រងប្រព័ន្ធ (Admin) ប៉ុណ្ណោះ។ សូមប្រើទំព័រចូលធម្មតា។')
        setLoading(false)
        return
      }

      const session = markAdminSignIn(result.data)
      saveSession(session)
      recordActivity(ACTIVITY.SUCCESS, { user: session })
      onLogin(session)
    } catch {
      setError('មានបញ្ហាក្នុងការភ្ជាប់ទៅប្រព័ន្ធ។')
      setLoading(false)
    }
  }

  return (
    <div className="relative min-h-dvh flex flex-col lg:flex-row lg:items-center lg:justify-end text-slate-800 font-[family-name:var(--font-primary)] bg-white lg:bg-transparent">
      <div className="relative h-[40dvh] min-h-[230px] lg:absolute lg:inset-0 lg:h-auto">
        <SchoolBackground />
      </div>

      <main className="relative z-10 flex-1 lg:flex-none -mt-7 lg:my-8 lg:mr-[max(2rem,6vw)] w-full lg:w-[430px] bg-white rounded-t-[28px] lg:rounded-[28px] shadow-[0_-12px_40px_-12px_rgba(49,46,129,0.25)] lg:shadow-[0_30px_80px_-20px_rgba(49,46,129,0.45)] px-6 sm:px-10 py-6 lg:py-10">
        <div className="w-full max-w-[400px] mx-auto">
          <header className="flex flex-col items-center text-center">
            <div className="w-16 h-16 lg:w-[76px] lg:h-[76px] rounded-full bg-white border border-slate-100 shadow-lg shadow-indigo-500/15 p-2.5 overflow-hidden">
              <img src={schoolInfo?.logo || FALLBACK_LOGO} alt="" className="w-full h-full object-contain" />
            </div>
            <h1 className="text-[25px] font-extrabold leading-snug mt-3 lg:mt-4">{schoolInfo?.name || 'វិទ្យាល័យអង្គរកា'}</h1>
            <p className="text-[14px] font-bold mt-1 text-transparent bg-clip-text bg-gradient-to-r from-indigo-500 to-sky-500">
              ចូលប្រព័ន្ធសម្រាប់អ្នកគ្រប់គ្រង
            </p>
          </header>

          <form onSubmit={handleSubmit} className="flex flex-col gap-5 mt-7" noValidate>
            <div>
              <label htmlFor="inp-admin-username" className="block text-[14px] font-semibold text-slate-700 mb-2">ឈ្មោះអ្នកប្រើប្រាស់</label>
              <div className="relative">
                <input
                  className={inputClass(fieldErrors.username)}
                  type="text"
                  id="inp-admin-username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  autoCapitalize="none"
                  maxLength="30"
                  spellCheck="false"
                  aria-invalid={Boolean(fieldErrors.username)}
                  required
                />
                <User size={19} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 peer-focus:text-indigo-500 transition-colors pointer-events-none" />
              </div>
              {fieldErrors.username && <p className="text-[13px] text-red-600 font-medium mt-1.5">{fieldErrors.username}</p>}
            </div>

            <div>
              <label htmlFor="inp-admin-password" className="block text-[14px] font-semibold text-slate-700 mb-2">ពាក្យសម្ងាត់</label>
              <div className="relative">
                <input
                  className={`${inputClass(fieldErrors.password)} pr-12`}
                  type={showPassword ? 'text' : 'password'}
                  id="inp-admin-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  maxLength="128"
                  aria-invalid={Boolean(fieldErrors.password)}
                  required
                />
                <Lock size={19} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 peer-focus:text-indigo-500 transition-colors pointer-events-none" />
                <button
                  type="button"
                  onClick={() => setShowPassword((shown) => !shown)}
                  aria-label={showPassword ? 'លាក់ពាក្យសម្ងាត់' : 'បង្ហាញពាក្យសម្ងាត់'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center rounded-[8px] text-slate-400 hover:text-indigo-600 focus-visible:outline-2 focus-visible:outline-indigo-500 transition-colors cursor-pointer"
                >
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </div>
              {fieldErrors.password && <p className="text-[13px] text-red-600 font-medium mt-1.5">{fieldErrors.password}</p>}
            </div>

            {error && (
              <div role="alert" className="bg-red-50 text-red-700 text-[14px] font-medium px-4 py-3 rounded-2xl border border-red-100 flex items-start gap-2.5">
                <AlertCircle size={18} className="shrink-0 mt-0.5" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full h-[54px] mt-2 bg-gradient-to-r from-indigo-500 to-blue-600 hover:from-indigo-600 hover:to-blue-700 text-white font-bold text-[16px] rounded-2xl shadow-[0_8px_24px_rgb(99,102,241,0.28)] transition-all flex items-center justify-center gap-2 cursor-pointer focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:opacity-70 disabled:pointer-events-none"
              disabled={loading}
            >
              {loading ? (
                <><Loader2 className="animate-spin" size={20} /> <span>កំពុងផ្ទៀងផ្ទាត់...</span></>
              ) : (
                <span>ចូលប្រើប្រាស់</span>
              )}
            </button>
          </form>

          <footer className="mt-7 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12px] text-slate-500">
            <span>&copy; {new Date().getFullYear()} {schoolInfo?.name || 'វិទ្យាល័យអង្គរកា'}</span>
            <AppVersionBadge />
          </footer>
        </div>
      </main>
    </div>
  )
}
