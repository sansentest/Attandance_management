import { useState, useRef, useEffect } from 'react'
import { Activity, LayoutDashboard, FileText, Settings, LogOut, Menu, X, Bell, User, ChevronDown, Users, Bot, BookOpen, Mail, ShieldAlert, Database, Edit, GraduationCap, Calendar, School } from 'lucide-react'
import { api, getCachedSchoolSettings } from '../../utils/api'
import {
  isSuperAdmin,
  isTeacher,
  getAssignedClass,
  isPageAllowedForSession,
  formatRoleLabel
} from '../../utils/accessControl'
import AdminDashboard from './dashboard/AdminDashboard'
import AdminStudentAttendance from './attendance/AdminStudentAttendance'
import AdminStudentTracking from './tracking/AdminStudentTracking'
import AdminSettings from './settings/AdminSettings'
import AdminUsers from './users/AdminUsers'
import AdminActivityLog from './activity/AdminActivityLog'
import AdminTelegramBot from './telegram/AdminTelegramBot'
import AdminAcademic from './academic/AdminAcademic'
import AdminTimetable from './academic/AdminTimetable'
import AdminProfile from './profile/AdminProfile'
import AdminInvitationLetters from './invitation/AdminInvitationLetters'
import TeacherInvitationLetters from './invitation/TeacherInvitationLetters'
import AdminStudents from './students/AdminStudents'
import AdminStudentTransfer from './students/AdminStudentTransfer'
import AppVersionBadge from '../common/AppVersionBadge'

export default function AdminLayout({ session, onLogout, onUpdateSession }) {
  const [activePage, setActivePage] = useState('dashboard')
  const [settingsInitialTab, setSettingsInitialTab] = useState('school')
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false)
  const [schoolInfo, setSchoolInfo] = useState(() => getCachedSchoolSettings())
  const [openGroups, setOpenGroups] = useState({
    attendance_group: true,
    academic_group: true
  })

  // Sync School Info in real-time from Cloud and local Settings
  useEffect(() => {
    let isMounted = true
    api('settings.get').then(res => {
      if (isMounted && res?.success && res.data?.school) {
        setSchoolInfo(res.data.school)
      }
    }).catch(() => {})

    const handleSettingsUpdate = (e) => {
      if (e.detail?.school) {
        setSchoolInfo(e.detail.school)
      } else if (e.detail?.name) {
        setSchoolInfo(prev => ({ ...prev, ...e.detail }))
      }
    }

    const handleStorageChange = (e) => {
      if (e.key === 'school_settings_cache' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue)
          if (parsed?.school) setSchoolInfo(parsed.school)
        } catch (err) {}
      }
    }

    window.addEventListener('school_settings_updated', handleSettingsUpdate)
    window.addEventListener('storage', handleStorageChange)

    return () => {
      isMounted = false
      window.removeEventListener('school_settings_updated', handleSettingsUpdate)
      window.removeEventListener('storage', handleStorageChange)
    }
  }, [])

  const toggleGroup = (groupId) => {
    setOpenGroups(prev => ({ ...prev, [groupId]: !prev[groupId] }))
  }

  const handleLogout = () => {
    localStorage.removeItem('att_session')
    localStorage.removeItem('session')
    onLogout()
  }

  const superAdmin = isSuperAdmin(session)
  const teacherMode = isTeacher(session)
  const teacherClass = teacherMode ? getAssignedClass(session) : ''

  useEffect(() => {
    if (!isPageAllowedForSession(session, activePage)) {
      setActivePage('dashboard')
    }
  }, [activePage, session])

  const handleTrackingNavigate = (pageId) => {
    if (teacherMode && pageId === 'invitation-letters') {
      setActivePage('teacher-invitation-letters')
      return
    }
    setActivePage(pageId)
  }

  const renderPage = () => {
    const safePage = isPageAllowedForSession(session, activePage) ? activePage : 'dashboard'
    switch (safePage) {
      case 'dashboard': return <AdminDashboard session={session} />
      case 'student_attendance': return <AdminStudentAttendance session={session} />
      case 'student_tracking': return <AdminStudentTracking onNavigate={handleTrackingNavigate} session={session} />
      case 'invitation-letters': return <AdminInvitationLetters session={session} />
      case 'teacher-invitation-letters': return <TeacherInvitationLetters session={session} />
      case 'students': return <AdminStudents onNavigate={setActivePage} />
      case 'student_transfer': return <AdminStudentTransfer session={session} />
      case 'classes': return <AdminAcademic initialTab="classes" />
      case 'subjects': return <AdminAcademic initialTab="subjects" />
      case 'academic': return <AdminAcademic initialTab="classes" />
      case 'timetable': return <AdminTimetable />
      case 'users': return <AdminUsers />
      case 'activity_log': return <AdminActivityLog session={session} />
      case 'telegram': return <AdminTelegramBot />
      case 'settings': return <AdminSettings initialTab={settingsInitialTab} />
      case 'profile': return <AdminProfile session={session} onUpdateSession={onUpdateSession} />
      default: return <AdminDashboard session={session} />
    }
  }

  const allNavItems = [
    { id: 'dashboard', label: 'ផ្ទាំងគ្រប់គ្រងទូទៅ', icon: LayoutDashboard },
    { 
      id: 'attendance_group', 
      label: 'វត្តមាន', 
      icon: FileText,
      subItems: [
        { id: 'student_attendance', label: 'អវត្តមានសិស្ស' },
        { id: 'student_tracking',   label: 'តាមដានវិន័យសិស្ស' },
        { id: teacherMode ? 'teacher-invitation-letters' : 'invitation-letters', label: 'លិខិតកោះហៅ' }
      ]
    },
    {
      id: 'academic_group',
      label: 'ការគ្រប់គ្រងការសិក្សា',
      icon: GraduationCap,
      subItems: [
        { id: 'students',         label: 'បញ្ជីសិស្ស' },
        { id: 'student_transfer', label: 'ប្តូរថ្នាក់ / ឡើងថ្នាក់' },
        { id: 'classes',          label: 'ថ្នាក់ និង មុខវិជ្ជា' },
        { id: 'timetable',        label: 'កាលវិភាគ' }
      ]
    },
    { id: 'users', label: 'អ្នកប្រើប្រាស់', icon: Users },
    { id: 'activity_log', label: 'Activity Log', icon: Activity },
    { id: 'telegram', label: 'Telegram Bot', icon: Bot },
    { id: 'settings', label: 'ការកំណត់', icon: Settings },
  ]

  const navItems = superAdmin
    ? allNavItems
    : teacherMode
      ? allNavItems.filter(item => item.id === 'dashboard' || item.id === 'attendance_group')
      : []

  return (
    <div className="flex h-screen bg-[#F8FAFC] selection:bg-indigo-100 selection:text-indigo-900">
      
      {/* Desktop Sidebar - Clean Unified Theme matching Dashboard */}
      <aside className="hidden lg:flex flex-col w-[280px] bg-white z-20 shrink-0 border-r border-slate-200/60">
        
        {/* Profile & Greeting Header Area */}
        <div className="p-6 pt-7 flex flex-col gap-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-blue-50 flex items-center justify-center shrink-0 border border-blue-100 text-blue-600 overflow-hidden shadow-xs">
              {schoolInfo?.logo ? (
                <img src={schoolInfo.logo} alt="School Logo" className="w-full h-full object-cover" />
              ) : (
                <GraduationCap size={22} className="text-blue-600" />
              )}
            </div>
            <div className="flex flex-col group cursor-default min-w-0 flex-1">
              <h1 className="text-[15px] lg:text-[16px] font-black text-slate-800 group-hover:text-indigo-600 transition-colors leading-tight tracking-tight truncate" title={schoolInfo?.name || 'វិទ្យាល័យអង្គរកា'}>
                ប្រព័ន្ធគ្រប់គ្រងអវត្តមាន
              </h1>
              <span className="text-[11px] font-bold text-slate-400 tracking-wide mt-1 flex items-center gap-1.5">
                {schoolInfo?.name || 'វិទ្យាល័យអង្គរកា'}
              </span>
            </div>
          </div>
        </div>
        
        {/* Navigation Menu */}
        <div className="flex-1 py-4 px-3 flex flex-col gap-1 overflow-y-auto">
          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-3 mb-2">ម៉ឺនុយ (Menu)</div>
          
          {navItems.map((item) => {
            const Icon = item.icon
            
            if (item.subItems) {
              const isGroupActive = item.subItems.some(sub => sub.id === activePage)
              return (
                <div key={item.id} className="flex flex-col">
                  <button
                    onClick={() => toggleGroup(item.id)}
                    className={`flex items-center justify-between px-4 py-3 rounded-xl text-[13px] font-bold transition-all w-full text-left group
                      ${isGroupActive 
                        ? 'text-indigo-700 bg-indigo-50/50' 
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                  >
                    <div className="flex items-center gap-3.5">
                      <Icon size={18} strokeWidth={isGroupActive ? 2.5 : 2} className={isGroupActive ? 'text-indigo-600' : 'text-slate-400 group-hover:text-slate-500'} />
                      {item.label}
                    </div>
                    <ChevronDown size={16} className={`transition-transform duration-300 text-slate-400 group-hover:text-slate-600 ${openGroups[item.id] ? 'rotate-180' : ''}`} />
                  </button>
                  
                  {/* Collapsible Sub-menu */}
                  <div className={`overflow-hidden transition-all duration-300 ${openGroups[item.id] ? 'max-h-80 mt-1 opacity-100' : 'max-h-0 opacity-0'}`}>
                    <div className="flex flex-col gap-1 ml-6 pl-4 border-l-2 border-slate-100/80 py-1">
                      {item.subItems.map(sub => {
                        const isSubActive = activePage === sub.id
                        return (
                          <button
                            key={sub.id}
                            onClick={() => setActivePage(sub.id)}
                            className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-bold transition-all w-full text-left
                              ${isSubActive 
                                ? 'bg-indigo-50 text-indigo-700' 
                                : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                              }`}
                          >
                            <div className={`w-1.5 h-1.5 rounded-full transition-colors ${isSubActive ? 'bg-indigo-600' : 'bg-slate-300'}`}></div>
                            {sub.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )
            }

            const isActive = activePage === item.id
            return (
              <button
                key={item.id}
                onClick={() => {
                  if (item.id === 'settings') setSettingsInitialTab('school');
                  setActivePage(item.id);
                }}
                className={`flex items-center gap-3.5 px-4 py-3 rounded-xl text-[13px] font-bold transition-all w-full text-left group
                  ${isActive 
                    ? 'bg-indigo-50 text-indigo-700' 
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
              >
                <Icon size={18} strokeWidth={isActive ? 2.5 : 2} className={isActive ? 'text-indigo-600' : 'text-slate-400 group-hover:text-slate-500'} />
                {item.label}
              </button>
            )
          })}
        </div>

        {/* Footer section - Animated Logout */}
        <div className="p-4 mt-auto">
          <button 
            onClick={handleLogout}
            className="flex items-center justify-between w-full p-2.5 rounded-xl bg-gradient-to-r from-rose-50 to-red-50 hover:from-rose-500 hover:to-red-500 text-rose-600 hover:text-white border border-rose-100 hover:border-transparent transition-all duration-300 group shadow-sm hover:shadow-md hover:-translate-y-0.5 overflow-hidden relative"
          >
            <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform duration-300"></div>
            <div className="flex items-center gap-2.5 relative z-10">
              <div className="w-7 h-7 rounded-full bg-white text-rose-500 group-hover:text-rose-600 flex items-center justify-center shadow-sm group-hover:scale-110 transition-transform duration-300 shrink-0">
                <LogOut size={14} strokeWidth={2.5} className="group-hover:-translate-x-0.5 transition-transform duration-300" />
              </div>
              <span className="text-[13px] font-bold">ចាកចេញពីប្រព័ន្ធ</span>
            </div>
          </button>
          <div className="mt-2.5 flex justify-center">
            <AppVersionBadge />
          </div>
        </div>
      </aside>

      {/* Mobile Sidebar */}
      {mobileMenuOpen && (
        <div className="lg:hidden fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-40 transition-opacity" onClick={() => setMobileMenuOpen(false)}>
          <aside className="w-[300px] bg-white h-full shadow-2xl flex flex-col" onClick={e => e.stopPropagation()}>
            
            <div className="p-6 flex items-start justify-between border-b border-slate-100">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div className="w-11 h-11 rounded-2xl bg-indigo-50 flex items-center justify-center shrink-0 border border-indigo-100 text-indigo-600 overflow-hidden shadow-xs">
                  {schoolInfo?.logo ? (
                    <img src={schoolInfo.logo} alt="School Logo" className="w-full h-full object-cover" />
                  ) : (
                    <School size={22} className="text-indigo-600" />
                  )}
                </div>
                <div className="flex flex-col min-w-0 flex-1">
                  <h1 className="text-[15px] font-black text-slate-800 leading-tight tracking-tight truncate" title={schoolInfo?.name || 'វិទ្យាល័យអង្គរកា'}>
                    {schoolInfo?.name || 'វិទ្យាល័យអង្គរកា'}
                  </h1>
                  <span className="text-[11px] font-bold text-slate-400 tracking-wide mt-1 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                    <span className="truncate">ប្រព័ន្ធគ្រប់គ្រងអវត្តមាន</span>
                  </span>
                </div>
              </div>
              <button onClick={() => setMobileMenuOpen(false)} className="p-2 text-slate-400 hover:text-slate-600 bg-slate-50 rounded-full hover:bg-slate-100 mt-1 border border-slate-200/50 shrink-0">
                <X size={16} strokeWidth={2.5} />
              </button>
            </div>
            
            <div className="flex-1 py-4 px-4 flex flex-col gap-1 overflow-y-auto">
              <div className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-3 mb-2">ម៉ឺនុយ (Menu)</div>
              {navItems.map((item) => {
                const Icon = item.icon
                
                if (item.subItems) {
                  const isGroupActive = item.subItems.some(sub => sub.id === activePage)
                  return (
                    <div key={item.id} className="flex flex-col">
                      <button
                        onClick={() => toggleGroup(item.id)}
                        className={`flex items-center justify-between px-4 py-3 rounded-xl text-[13px] font-bold transition-all w-full text-left group
                          ${isGroupActive 
                            ? 'text-indigo-700 bg-indigo-50/50' 
                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                          }`}
                      >
                        <div className="flex items-center gap-3.5">
                          <Icon size={18} strokeWidth={isGroupActive ? 2.5 : 2} className={isGroupActive ? 'text-indigo-600' : 'text-slate-400 group-hover:text-slate-500'} />
                          {item.label}
                        </div>
                        <ChevronDown size={16} className={`transition-transform duration-300 text-slate-400 group-hover:text-slate-600 ${openGroups[item.id] ? 'rotate-180' : ''}`} />
                      </button>
                      
                      <div className={`overflow-hidden transition-all duration-300 ${openGroups[item.id] ? 'max-h-80 mt-1 opacity-100' : 'max-h-0 opacity-0'}`}>
                        <div className="flex flex-col gap-1 ml-6 pl-4 border-l-2 border-slate-100/80 py-1">
                          {item.subItems.map(sub => {
                            const isSubActive = activePage === sub.id
                            return (
                              <button
                                key={sub.id}
                                onClick={() => { setActivePage(sub.id); setMobileMenuOpen(false); }}
                                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-bold transition-all w-full text-left
                                  ${isSubActive 
                                    ? 'bg-indigo-50 text-indigo-700' 
                                    : 'text-slate-500 hover:bg-slate-50 hover:text-slate-800'
                                  }`}
                              >
                                <div className={`w-1.5 h-1.5 rounded-full transition-colors ${isSubActive ? 'bg-indigo-600' : 'bg-slate-300'}`}></div>
                                {sub.label}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                  )
                }

                const isActive = activePage === item.id
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      if (item.id === 'settings') setSettingsInitialTab('school');
                      setActivePage(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex items-center gap-3.5 px-4 py-3 rounded-xl text-[13px] font-bold transition-all w-full text-left group
                      ${isActive 
                        ? 'bg-indigo-50 text-indigo-700' 
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                      }`}
                  >
                    <Icon size={18} strokeWidth={isActive ? 2.5 : 2} className={isActive ? 'text-indigo-600' : 'text-slate-400 group-hover:text-slate-500'} />
                    {item.label}
                  </button>
                )
              })}
            </div>
            
            <div className="p-4 mt-auto border-t border-slate-100">
              <button 
                onClick={handleLogout}
                className="flex items-center justify-center gap-2 w-full p-2.5 rounded-xl bg-gradient-to-r from-rose-50 to-red-50 hover:from-rose-500 hover:to-red-500 text-rose-600 hover:text-white border border-rose-100 hover:border-transparent transition-all duration-300 group shadow-sm hover:shadow-md hover:-translate-y-0.5 overflow-hidden relative"
              >
                <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform duration-300"></div>
                <LogOut size={16} strokeWidth={2.5} className="relative z-10 group-hover:-translate-x-1 transition-transform duration-300" /> 
                <span className="relative z-10 font-bold text-[13px]">ចាកចេញពីប្រព័ន្ធ</span>
              </button>
              <div className="mt-2.5 flex justify-center">
                <AppVersionBadge />
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <main 
        className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden bg-white lg:rounded-l-[32px] lg:my-2 lg:mr-2 lg:border lg:border-slate-200/60 shadow-[0_4px_24px_rgba(0,0,0,0.02)]"
        onClick={() => setProfileDropdownOpen(false)}
      >
        {/* Top Header */}
        <header className="h-16 lg:h-[72px] bg-white/90 backdrop-blur-md shrink-0 flex items-center justify-between px-3.5 sm:px-6 lg:px-10 relative z-10 border-b border-slate-100">
          <div className="flex items-center gap-2 sm:gap-4 min-w-0">
            <button 
              onClick={() => setMobileMenuOpen(true)} 
              className="lg:hidden p-2 text-slate-600 hover:text-indigo-600 hover:bg-indigo-50/70 rounded-xl transition-all border border-slate-200/60 shrink-0"
              aria-label="បើកម៉ឺនុយ"
            >
              <Menu size={20} strokeWidth={2.5} />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-[14px] sm:text-[17px] lg:text-[18px] font-black text-slate-800 truncate max-w-[160px] xs:max-w-[220px] sm:max-w-none">
                {activePage === 'profile' ? 'ប្រវត្តិរូបអ្នកប្រើប្រាស់' : (() => {
                  for (const item of navItems) {
                    if (item.id === activePage) return item.label;
                    if (item.subItems) {
                      const subItem = item.subItems.find(sub => sub.id === activePage);
                      if (subItem) return subItem.label;
                    }
                  }
                  return 'គ្រប់គ្រងប្រព័ន្ធ';
                })()}
              </h2>
            </div>
          </div>
          
          <div className="flex items-center gap-1.5 sm:gap-4 relative" onClick={e => e.stopPropagation()}>
            
            {/* Backup Button (Super Admin Only) */}
            {superAdmin && (
              <button 
                onClick={() => {
                  setSettingsInitialTab('backup');
                  setActivePage('settings');
                }}
                className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-600 hover:bg-emerald-100 hover:border-emerald-300 transition-all font-bold text-[12px] shadow-sm hover:shadow cursor-pointer"
                title="ការបម្រុងទុក និងស្ដារទិន្នន័យ (Cloud Backup & Restore)"
              >
                <Database size={14} strokeWidth={2.5} />
                <span>Backup</span>
              </button>
            )}

            {/* Notification Bell with Pulse Animation */}
            <button className="relative p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-full transition-all duration-300 hover:scale-110 active:scale-95">
              <Bell size={20} strokeWidth={2} />
              <span className="absolute top-2 right-2 w-2 h-2 bg-rose-500 rounded-full ring-2 ring-white animate-pulse"></span>
            </button>
            
            {/* Animated Profile Section with Dropdown */}
            <div className="relative">
              <button 
                onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                className={`flex items-center gap-2 p-1 pr-3 lg:pr-4 rounded-full border bg-white hover:bg-slate-50 transition-all duration-300 group ml-1 cursor-pointer ${
                  profileDropdownOpen ? 'border-indigo-300 shadow-sm ring-2 ring-indigo-50' : 'border-slate-200/60 hover:shadow-sm hover:border-indigo-100'
                }`}
              >
                <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-indigo-600 to-indigo-500 text-white flex items-center justify-center relative overflow-hidden shrink-0 border border-indigo-100 shadow-xs">
                  {session?.avatar ? (
                    <img src={session.avatar} alt="Avatar" className="w-full h-full object-cover" />
                  ) : (
                    <>
                      <div className="absolute inset-0 bg-white/20 translate-y-full group-hover:translate-y-0 transition-transform duration-300"></div>
                      <User size={18} strokeWidth={2.5} className="relative z-10" />
                    </>
                  )}
                </div>
                <div className="hidden sm:flex flex-col items-start ml-1">
                  <span className="text-[13px] font-bold text-slate-700 leading-none group-hover:text-indigo-700 transition-colors">
                    {session?.fullName || session?.username || 'Admin'}
                  </span>
                  <span className="text-[10px] font-medium text-indigo-500 mt-1">
                    {teacherMode
                      ? `${formatRoleLabel('teacher', 'short')}${teacherClass ? ` • ថ្នាក់ ${teacherClass}` : ' • មិនទាន់មានថ្នាក់'}`
                      : formatRoleLabel(session?.role, 'short')}
                  </span>
                </div>
                <ChevronDown size={16} className={`text-slate-400 transition-all ml-1 lg:ml-2 duration-300 ${profileDropdownOpen ? 'rotate-180 text-indigo-500' : 'group-hover:text-indigo-500 group-hover:translate-y-0.5'}`} />
              </button>

              {/* Profile Dropdown */}
              {profileDropdownOpen && (
                <div className="absolute right-0 mt-3 w-60 bg-white rounded-2xl shadow-xl border border-slate-100 overflow-hidden animate-in fade-in slide-in-from-top-4 duration-200 z-50">
                  <div className="p-4 border-b border-slate-50 bg-slate-50/50 flex flex-col gap-1">
                    <span className="text-[14px] font-black text-slate-800 truncate">
                      {session?.fullName || session?.username || 'Admin User'}
                    </span>
                    <span className="text-[11px] font-bold text-slate-400 truncate">
                      {teacherMode && teacherClass
                        ? `គ្រូបន្ទុកថ្នាក់ ${teacherClass}`
                        : (session?.email || (session?.username ? `${session.username}@angroka.edu.kh` : 'admin@angroka.edu.kh'))}
                    </span>
                  </div>
                  <div className="p-2 flex flex-col gap-1">
                    {superAdmin && (
                      <button 
                        onClick={() => { setActivePage('profile'); setProfileDropdownOpen(false); }}
                        className="flex items-center gap-3 w-full p-2.5 rounded-xl hover:bg-slate-50 text-slate-600 hover:text-indigo-600 font-bold text-[13px] transition-colors"
                      >
                        <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center">
                          <Edit size={14} />
                        </div>
                        កែប្រែប្រវត្តិរូប
                      </button>
                    )}
                    <button 
                      onClick={handleLogout}
                      className="flex items-center gap-3 w-full p-2.5 rounded-xl hover:bg-rose-50 text-slate-600 hover:text-rose-600 font-bold text-[13px] transition-colors"
                    >
                      <div className="w-8 h-8 rounded-full bg-slate-100 flex items-center justify-center">
                        <LogOut size={14} />
                      </div>
                      ចាកចេញពីប្រព័ន្ធ
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 lg:p-10 pb-24 lg:pb-10 custom-scrollbar relative">
          {renderPage()}
        </div>

        {/* Mobile Bottom Navigation Bar (Teacher & Admin quick access) */}
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-lg border-t border-slate-200/80 px-2 py-1.5 shadow-[0_-4px_20px_rgba(0,0,0,0.04)] flex items-center justify-around">
          <button
            type="button"
            onClick={() => setActivePage('dashboard')}
            className={`flex flex-col items-center gap-1 py-1 px-2 rounded-xl transition-all cursor-pointer ${
              activePage === 'dashboard' ? 'text-indigo-600 font-black' : 'text-slate-400 hover:text-slate-600 font-bold'
            }`}
          >
            <div className={`p-1 rounded-lg ${activePage === 'dashboard' ? 'bg-indigo-50 text-indigo-600' : ''}`}>
              <LayoutDashboard size={19} strokeWidth={activePage === 'dashboard' ? 2.5 : 2} />
            </div>
            <span className="text-[10px] leading-none">ផ្ទាំងគ្រប់គ្រង</span>
          </button>

          <button
            type="button"
            onClick={() => setActivePage('student_attendance')}
            className={`flex flex-col items-center gap-1 py-1 px-2 rounded-xl transition-all cursor-pointer ${
              activePage === 'student_attendance' ? 'text-indigo-600 font-black' : 'text-slate-400 hover:text-slate-600 font-bold'
            }`}
          >
            <div className={`p-1 rounded-lg ${activePage === 'student_attendance' ? 'bg-indigo-50 text-indigo-600' : ''}`}>
              <FileText size={19} strokeWidth={activePage === 'student_attendance' ? 2.5 : 2} />
            </div>
            <span className="text-[10px] leading-none">អវត្តមាន</span>
          </button>

          <button
            type="button"
            onClick={() => setActivePage('student_tracking')}
            className={`flex flex-col items-center gap-1 py-1 px-2 rounded-xl transition-all cursor-pointer ${
              activePage === 'student_tracking' ? 'text-indigo-600 font-black' : 'text-slate-400 hover:text-slate-600 font-bold'
            }`}
          >
            <div className={`p-1 rounded-lg ${activePage === 'student_tracking' ? 'bg-indigo-50 text-indigo-600' : ''}`}>
              <ShieldAlert size={19} strokeWidth={activePage === 'student_tracking' ? 2.5 : 2} />
            </div>
            <span className="text-[10px] leading-none">វិន័យ</span>
          </button>

          <button
            type="button"
            onClick={() => setActivePage(teacherMode ? 'teacher-invitation-letters' : 'invitation-letters')}
            className={`flex flex-col items-center gap-1 py-1 px-2 rounded-xl transition-all cursor-pointer ${
              activePage === 'invitation-letters' || activePage === 'teacher-invitation-letters' ? 'text-indigo-600 font-black' : 'text-slate-400 hover:text-slate-600 font-bold'
            }`}
          >
            <div className={`p-1 rounded-lg ${activePage === 'invitation-letters' || activePage === 'teacher-invitation-letters' ? 'bg-indigo-50 text-indigo-600' : ''}`}>
              <Mail size={19} strokeWidth={activePage === 'invitation-letters' || activePage === 'teacher-invitation-letters' ? 2.5 : 2} />
            </div>
            <span className="text-[10px] leading-none">លិខិតកោះហៅ</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center gap-1 py-1 px-2 rounded-xl transition-all text-slate-400 hover:text-slate-700 font-bold cursor-pointer"
          >
            <div className="p-1 rounded-lg">
              <Menu size={19} strokeWidth={2} />
            </div>
            <span className="text-[10px] leading-none">ម៉ឺនុយ</span>
          </button>
        </nav>
      </main>
    </div>
  )
}
