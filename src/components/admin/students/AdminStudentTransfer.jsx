import { useState, useEffect } from 'react'
import {
  Search, GraduationCap, Users, CheckCircle2, CheckCircle, ArrowRight, ArrowRightLeft,
  RefreshCw, Eye, Calendar, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight,
  Clock, X, Loader2, AlertTriangle
} from 'lucide-react'
import SearchableDropdown from '../../common/SearchableDropdown'
import { api } from '../../../utils/api'

function getPaginationRange(current, total) {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1)
  }
  if (current <= 4) {
    return [1, 2, 3, 4, 5, '...', total]
  }
  if (current >= total - 3) {
    return [1, '...', total - 4, total - 3, total - 2, total - 1, total]
  }
  return [1, '...', current - 1, current, current + 1, '...', total]
}

const TRANSFER_TYPES = [
  { id: 'transfer', label: 'ប្តូរថ្នាក់ / វេនរៀន' },
  { id: 'promote', label: 'ឡើងថ្នាក់ឆ្នាំថ្មី' },
  { id: 'repeat', label: 'រៀនត្រួតថ្នាក់' },
]

export default function AdminStudentTransfer({ session }) {
  const [students, setStudents] = useState([])
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  // Filters & Pagination
  const [searchQuery, setSearchQuery] = useState('')
  const [filterClass, setFilterClass] = useState('ALL')
  const [filterGender, setFilterGender] = useState('ALL')
  const [filterHistory, setFilterHistory] = useState('ALL') // 'ALL' | 'MOVED'
  const [currentPage, setCurrentPage] = useState(1)
  const [itemsPerPage, setItemsPerPage] = useState(10)

  // Selection
  const [selectedStudentIds, setSelectedStudentIds] = useState([])

  // Modals
  const [transferModal, setTransferModal] = useState({ open: false, targets: [] })
  const [targetClass, setTargetClass] = useState('')
  const [transferType, setTransferType] = useState('transfer')
  const [effectiveDate, setEffectiveDate] = useState(() => new Date().toISOString().split('T')[0])
  const [transferReason, setTransferReason] = useState('')

  const [historyModal, setHistoryModal] = useState({ open: false, student: null })

  // Toast
  const [toast, setToast] = useState(null)
  const showToast = (message) => {
    setToast(message)
    setTimeout(() => setToast(null), 3500)
  }

  const [classOptions, setClassOptions] = useState(() => {
    try {
      const raw = localStorage.getItem('school_classes_cache')
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed) && parsed.length > 0) {
          return [{ id: 'ALL', label: 'គ្រប់ថ្នាក់' }, ...parsed.map(c => ({ id: c.name, label: `ថ្នាក់ ${c.name}` }))]
        }
      }
    } catch (e) {}
    return [{ id: 'ALL', label: 'គ្រប់ថ្នាក់' }]
  })

  const fetchStudents = async (silent = false, force = false) => {
    if (!silent) setIsRefreshing(true)
    try {
      const res = await api('students.getAll', force ? { force: true } : {})
      if (res && res.success && Array.isArray(res.data)) {
        setStudents(res.data)
        if (force) showToast(`បានទាញយកទិន្នន័យសិស្ស ${res.data.length} នាក់ពី Cloud ដោយជោគជ័យ!`)
      }
    } catch (e) {
      if (force) showToast('មានបញ្ហាក្នុងការទាញទិន្នន័យពី Cloud')
    } finally {
      if (!silent) setIsRefreshing(false)
    }
  }

  useEffect(() => {
    fetchStudents(true)
    api('academic.getClasses').then(res => {
      if (res && res.success && Array.isArray(res.data)) {
        if (res.data.length > 0) {
          setClassOptions([{ id: 'ALL', label: 'គ្រប់ថ្នាក់' }, ...res.data.map(c => ({ id: c.name, label: `ថ្នាក់ ${c.name}` }))])
        } else {
          setClassOptions([{ id: 'ALL', label: 'គ្រប់ថ្នាក់' }])
        }
      }
    }).catch(() => {})
  }, [])

  const genderOptions = [
    { id: 'ALL', label: 'គ្រប់ភេទ' },
    { id: 'M', label: 'ប្រុស' },
    { id: 'F', label: 'ស្រី' },
  ]

  const historyFilterOptions = [
    { id: 'ALL', label: 'សិស្សទាំងអស់' },
    { id: 'MOVED', label: 'ធ្លាប់ប្តូរថ្នាក់រួច' },
  ]

  const targetClassOptions = classOptions.filter(c => c.id !== 'ALL')

  // Derived data
  const filteredStudents = students.filter(s => {
    const q = searchQuery.toLowerCase().trim()
    const matchSearch = !q ||
      String(s.name || '').toLowerCase().includes(q) ||
      String(s.id || '').toLowerCase().includes(q) ||
      String(s.class || '').toLowerCase().includes(q) ||
      String(s.previousClass || '').toLowerCase().includes(q)
    const matchClass = filterClass === 'ALL' || s.class === filterClass
    const matchGender = filterGender === 'ALL' || s.gender === filterGender
    const hasHistory = Array.isArray(s.classHistory) && s.classHistory.length > 0
    const matchHistory = filterHistory === 'ALL' || hasHistory
    return matchSearch && matchClass && matchGender && matchHistory
  })

  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / itemsPerPage))
  const paginatedData = filteredStudents.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)

  const totalStudents = students.length
  const totalClasses = targetClassOptions.length
  const movedStudentsCount = students.filter(s => Array.isArray(s.classHistory) && s.classHistory.length > 0).length

  const getStatusBadge = (status) => {
    switch (status) {
      case 'active':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-600 border border-emerald-100">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
            កំពុងសិក្សា
          </span>
        )
      case 'suspended':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-600 border border-rose-100">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 inline-block" />
            ផ្អាកការសិក្សា
          </span>
        )
      case 'transferred':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-600 border border-amber-100">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block" />
            ប្តូរសាលា
          </span>
        )
      case 'dropped':
      case 'dropout':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-500 inline-block" />
            ឈប់រៀន
          </span>
        )
      default:
        return <span className="px-2.5 py-1 rounded-full text-[12px] font-bold bg-slate-50 text-slate-600 border border-slate-200">{status || 'កំពុងសិក្សា'}</span>
    }
  }

  // Selection handlers
  const handleToggleSelectAll = () => {
    const pageIds = paginatedData.map(s => s.id)
    const allSelected = pageIds.length > 0 && pageIds.every(id => selectedStudentIds.includes(id))
    if (allSelected) {
      setSelectedStudentIds(selectedStudentIds.filter(id => !pageIds.includes(id)))
    } else {
      setSelectedStudentIds(Array.from(new Set([...selectedStudentIds, ...pageIds])))
    }
  }

  const handleSelectAllFiltered = () => {
    const allFilteredIds = filteredStudents.map(s => s.id)
    const allSelected = allFilteredIds.length > 0 && allFilteredIds.every(id => selectedStudentIds.includes(id))
    if (allSelected) {
      setSelectedStudentIds([])
    } else {
      setSelectedStudentIds(allFilteredIds)
    }
  }

  const handleToggleSelectStudent = (id) => {
    setSelectedStudentIds(prev => (
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    ))
  }

  // Open transfer modal for 1 or selected students
  const handleOpenTransferModal = (targetsList) => {
    if (!targetsList || targetsList.length === 0) return
    const currentSet = new Set(targetsList.map(t => t.class))
    const defaultNext = targetClassOptions.find(c => !currentSet.has(c.id))?.id || targetClassOptions[0]?.id || ''
    setTargetClass(defaultNext)
    setTransferType('transfer')
    setEffectiveDate(new Date().toISOString().split('T')[0])
    setTransferReason('')
    setTransferModal({ open: true, targets: targetsList })
  }

  const handleConfirmTransfer = async (e) => {
    e.preventDefault()
    const cleanTarget = String(targetClass || '').trim()
    if (!cleanTarget) {
      showToast('សូមជ្រើសរើសថ្នាក់ថ្មីជាមុនសិន!')
      return
    }

    const actorName = session?.fullName || session?.username || 'Admin'
    const typeLabel = TRANSFER_TYPES.find(t => t.id === transferType)?.label || 'ប្តូរថ្នាក់'

    // Build updates only for students actually changing class (avoid redundant no-op records)
    const changedTargets = transferModal.targets.filter(s => String(s.class || '').trim() !== cleanTarget)
    if (changedTargets.length === 0) {
      showToast(`សិស្សដែលបានជ្រើសរើសស្ថិតនៅថ្នាក់ ${cleanTarget} រួចហើយ!`)
      return
    }

    const transfers = changedTargets.map(student => {
      const prevClass = String(student.class || '').trim()
      const prevHistory = Array.isArray(student.classHistory) ? student.classHistory : []
      const historyEntry = {
        from: prevClass,
        to: cleanTarget,
        type: transferType,
        changedAt: effectiveDate || new Date().toISOString().split('T')[0],
        reason: transferReason.trim() || typeLabel,
        by: actorName
      }
      return {
        id: student.id,
        studentId: student.studentId || student.id,
        docId: student.docId || '',
        class: cleanTarget,
        className: cleanTarget,
        previousClass: prevClass,
        classHistory: [historyEntry, ...prevHistory]
      }
    })

    setIsSaving(true)
    const patchMap = new Map(transfers.map(t => [t.id, t]))
    setStudents(prev => prev.map(s => {
      const p = patchMap.get(s.id)
      return p
        ? { ...s, class: p.class, className: p.class, previousClass: p.previousClass, classHistory: p.classHistory }
        : s
    }))
    setTransferModal({ open: false, targets: [] })
    setSelectedStudentIds([])

    try {
      await api('students.transferClass', { transfers })
      showToast(`បាន${typeLabel}សិស្ស ${transfers.length} នាក់ ទៅថ្នាក់ ${cleanTarget} ដោយជោគជ័យ`)
    } catch (err) {
      console.error('Transfer class error:', err)
      showToast('មានបញ្ហាក្នុងការរក្សាទុកការប្តូរថ្នាក់!')
    } finally {
      setIsSaving(false)
    }
  }

  const allFilteredSelected = filteredStudents.length > 0 && filteredStudents.every(s => selectedStudentIds.includes(s.id))
  const selectedObjects = students.filter(s => selectedStudentIds.includes(s.id))

  return (
    <div className="flex flex-col gap-6 max-w-7xl mx-auto w-full pb-10 relative">

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900/95 backdrop-blur text-white px-5 py-3.5 rounded-2xl shadow-2xl flex items-center gap-3 text-[13px] font-bold border border-slate-700/50 animate-in slide-in-from-bottom-4 duration-300">
          <div className="w-6 h-6 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
            <CheckCircle size={15} />
          </div>
          <span>{toast}</span>
        </div>
      )}

      {/* ── Top Stats Cards (4 Cards - Matching AdminStudents) ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-5 w-full">
        {/* Total Students */}
        <div className="bg-white rounded-[24px] p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-slate-100 flex flex-col justify-center relative overflow-hidden group hover:-translate-y-1 transition-transform">
          <div className="absolute -right-4 -top-4 w-24 h-24 bg-blue-500/5 rounded-full transition-transform group-hover:scale-150 duration-500" />
          <div className="flex items-center gap-3 mb-4 relative z-10">
            <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-500 flex items-center justify-center">
              <GraduationCap size={20} strokeWidth={2.5} />
            </div>
            <div className="text-[14px] font-bold text-slate-500">សិស្សសរុប</div>
          </div>
          <div className="text-3xl font-black text-slate-800 relative z-10">{totalStudents}</div>
          <div className="text-[12px] font-medium text-slate-400 mt-1 relative z-10">នាក់</div>
        </div>

        {/* Total Classes */}
        <div className="bg-white rounded-[24px] p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-indigo-100 flex flex-col justify-center relative overflow-hidden group hover:-translate-y-1 transition-transform">
          <div className="absolute -right-4 -top-4 w-24 h-24 bg-indigo-500/5 rounded-full transition-transform group-hover:scale-150 duration-500" />
          <div className="flex items-center gap-3 mb-4 relative z-10">
            <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Users size={20} strokeWidth={2.5} />
            </div>
            <div className="text-[14px] font-bold text-slate-500">ថ្នាក់រៀនសរុប</div>
          </div>
          <div className="text-3xl font-black text-indigo-600 relative z-10">{totalClasses}</div>
          <div className="text-[12px] font-medium text-slate-400 mt-1 relative z-10">ថ្នាក់</div>
        </div>

        {/* Transferred History Count */}
        <div className="bg-white rounded-[24px] p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-emerald-100 flex flex-col justify-center relative overflow-hidden group hover:-translate-y-1 transition-transform">
          <div className="absolute -right-4 -top-4 w-24 h-24 bg-emerald-500/5 rounded-full transition-transform group-hover:scale-150 duration-500" />
          <div className="flex items-center gap-3 mb-4 relative z-10">
            <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-500 flex items-center justify-center">
              <ArrowRightLeft size={20} strokeWidth={2.5} />
            </div>
            <div className="text-[14px] font-bold text-slate-500">ធ្លាប់ប្តូរថ្នាក់រួច</div>
          </div>
          <div className="text-3xl font-black text-emerald-600 relative z-10">{movedStudentsCount}</div>
          <div className="text-[12px] font-medium text-slate-400 mt-1 relative z-10">នាក់</div>
        </div>

        {/* Selected Students Count */}
        <div className="bg-white rounded-[24px] p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-amber-100 flex flex-col justify-center relative overflow-hidden group hover:-translate-y-1 transition-transform">
          <div className="absolute -right-4 -top-4 w-24 h-24 bg-amber-500/5 rounded-full transition-transform group-hover:scale-150 duration-500" />
          <div className="flex items-center gap-3 mb-4 relative z-10">
            <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-500 flex items-center justify-center">
              <CheckCircle2 size={20} strokeWidth={2.5} />
            </div>
            <div className="text-[14px] font-bold text-slate-500">កំពុងជ្រើសរើស</div>
          </div>
          <div className="text-3xl font-black text-amber-500 relative z-10">{selectedStudentIds.length}</div>
          <div className="text-[12px] font-medium text-slate-400 mt-1 relative z-10">នាក់សម្រាប់ប្តូរថ្នាក់</div>
        </div>
      </div>

      {/* ── Main Container (Matching AdminStudents) ── */}
      <div className="bg-white rounded-2xl border border-slate-200/60 shadow-sm overflow-hidden flex flex-col relative">

        {/* ── Toolbar & Filters ── */}
        <div className="p-5 border-b border-slate-100 bg-slate-50/30 flex flex-col gap-4">
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 w-full">

            {/* Search Input */}
            <div className="relative w-full sm:w-[280px] xl:w-[320px] group">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
              <input
                type="text"
                placeholder="ស្វែងរកលេខកូដ, ឈ្មោះ, ឬថ្នាក់..."
                className="w-full bg-white border border-slate-200 text-slate-800 py-2.5 pl-9 pr-4 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-100 transition-all placeholder:text-slate-400 shadow-sm"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value)
                  setCurrentPage(1)
                }}
              />
            </div>

            {/* Action Buttons */}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full lg:w-auto">
              {/* Refresh */}
              <button
                type="button"
                onClick={() => fetchStudents(false, true)}
                disabled={isRefreshing}
                className="flex items-center justify-center gap-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 py-2.5 px-3.5 rounded-xl font-bold text-[13px] transition-all shadow-xs hover:shadow hover:-translate-y-0.5 w-full sm:w-auto disabled:opacity-60 cursor-pointer"
                title="ទាញយកទិន្នន័យផ្ទាល់ពី Cloud Firebase"
              >
                <RefreshCw size={15} strokeWidth={2.2} className={`text-indigo-600 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>{isRefreshing ? 'កំពុងទាញ...' : 'ទាញទិន្នន័យថ្មី'}</span>
              </button>

              {/* Select all filtered helper (handy for year-end class promotion) */}
              {filteredStudents.length > 0 && (
                <button
                  type="button"
                  onClick={handleSelectAllFiltered}
                  className={`flex items-center justify-center gap-2 border py-2.5 px-3.5 rounded-xl font-bold text-[13px] transition-all shadow-xs w-full sm:w-auto cursor-pointer ${
                    allFilteredSelected
                      ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                      : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <CheckCircle2 size={15} className={allFilteredSelected ? 'text-indigo-600' : 'text-slate-400'} />
                  <span>{allFilteredSelected ? 'ដកការជ្រើសរើស' : `ជ្រើសទាំងអស់ (${filteredStudents.length})`}</span>
                </button>
              )}

              {/* Primary Batch Transfer Button */}
              <button
                type="button"
                disabled={selectedStudentIds.length === 0 || isSaving}
                onClick={() => handleOpenTransferModal(selectedObjects)}
                className={`flex items-center justify-center gap-2 py-2.5 px-4.5 rounded-xl font-bold text-[13px] transition-all w-full sm:w-auto ${
                  selectedStudentIds.length === 0 || isSaving
                    ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                    : 'bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white shadow-sm hover:shadow-md hover:-translate-y-0.5 cursor-pointer'
                }`}
              >
                <ArrowRightLeft size={15} strokeWidth={2.5} />
                <span>ប្តូរថ្នាក់ ({selectedStudentIds.length})</span>
              </button>
            </div>
          </div>

          {/* Filters Row */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 w-full max-w-[540px]">
            <SearchableDropdown
              options={classOptions}
              value={filterClass}
              onChange={(val) => { setFilterClass(val); setCurrentPage(1) }}
              placeholder="ជ្រើសរើសថ្នាក់"
            />
            <SearchableDropdown
              options={genderOptions}
              value={filterGender}
              onChange={(val) => { setFilterGender(val); setCurrentPage(1) }}
              placeholder="ជ្រើសរើសភេទ"
            />
            <SearchableDropdown
              options={historyFilterOptions}
              value={filterHistory}
              onChange={(val) => { setFilterHistory(val); setCurrentPage(1) }}
              placeholder="ប្រវត្តិប្តូរថ្នាក់"
            />
          </div>
        </div>

        {/* ── Table Area ── */}
        <div className="w-full overflow-x-auto custom-scrollbar relative min-h-[400px]">
          <table className="w-full text-left border-collapse min-w-[980px]">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/60">
                <th className="py-3.5 px-4 w-12 text-center">
                  <input
                    type="checkbox"
                    checked={paginatedData.length > 0 && paginatedData.every(s => selectedStudentIds.includes(s.id))}
                    onChange={handleToggleSelectAll}
                    className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer accent-indigo-600"
                    title="ជ្រើសរើសទាំងអស់លើទំព័រនេះ"
                  />
                </th>
                <th className="py-3.5 px-4 text-[11px] font-bold text-slate-400 tracking-wider min-w-[95px] whitespace-nowrap">លេខកូដ</th>
                <th className="py-3.5 px-4 text-[11px] font-bold text-slate-400 tracking-wider min-w-[175px]">ឈ្មោះសិស្ស</th>
                <th className="py-3.5 px-3 text-[11px] font-bold text-slate-400 tracking-wider w-16 text-center">ភេទ</th>
                <th className="py-3.5 px-4 text-[11px] font-bold text-slate-400 tracking-wider text-center min-w-[100px]">ថ្នាក់បច្ចុប្បន្ន</th>
                <th className="py-3.5 px-4 text-[11px] font-bold text-slate-400 tracking-wider min-w-[170px]">ប្រវត្តិប្តូរថ្នាក់ចុងក្រោយ</th>
                <th className="py-3.5 px-4 text-[11px] font-bold text-slate-400 tracking-wider min-w-[115px]">កាលបរិច្ឆេទដូរ</th>
                <th className="py-3.5 px-4 text-[11px] font-bold text-slate-400 tracking-wider text-center min-w-[115px]">ស្ថានភាព</th>
                <th className="py-3.5 px-4 text-[11px] font-bold text-slate-400 tracking-wider text-center min-w-[130px]">សកម្មភាព</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {paginatedData.map((student) => {
                const isSelected = selectedStudentIds.includes(student.id)
                const history = Array.isArray(student.classHistory) ? student.classHistory : []
                const latestMove = history[0] || null
                return (
                  <tr
                    key={student.id}
                    className={`transition-colors group ${isSelected ? 'bg-indigo-50/50' : 'hover:bg-slate-50/80'}`}
                  >
                    {/* Checkbox */}
                    <td className="py-3.5 px-4 text-center">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleSelectStudent(student.id)}
                        className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer accent-indigo-600"
                      />
                    </td>

                    {/* ID */}
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center justify-center font-mono font-bold text-[12px] bg-slate-100 text-slate-700 px-3 py-1 rounded-lg border border-slate-200/60 whitespace-nowrap tracking-wider shadow-xs">
                        {student.id}
                      </span>
                    </td>

                    {/* Name */}
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-gradient-to-br from-indigo-500 to-blue-600 text-white flex items-center justify-center font-bold text-[13px] shadow-sm flex-shrink-0">
                          {student.name?.charAt(0) || '?'}
                        </div>
                        <span className="text-[13px] font-bold text-slate-800 group-hover:text-indigo-600 transition-colors">
                          {student.name}
                        </span>
                      </div>
                    </td>

                    {/* Gender */}
                    <td className="py-3.5 px-3 text-center">
                      <span className={`inline-flex items-center justify-center px-2 py-0.5 rounded-full text-[11px] font-bold ${
                        student.gender === 'F' ? 'bg-pink-50 text-pink-600 border border-pink-100' : 'bg-blue-50 text-blue-600 border border-blue-100'
                      }`}>
                        {student.gender === 'F' ? 'ស្រី' : 'ប្រុស'}
                      </span>
                    </td>

                    {/* Current Class */}
                    <td className="py-3.5 px-4 text-center">
                      <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-100 font-bold text-[12px]">
                        {student.class}
                      </span>
                    </td>

                    {/* Latest Class Transfer */}
                    <td className="py-3.5 px-4 text-[12px]">
                      {latestMove ? (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200/70">
                          <span className="font-bold text-slate-500">{latestMove.from}</span>
                          <ArrowRight size={12} className="text-indigo-500" />
                          <span className="font-bold text-indigo-700">{latestMove.to}</span>
                          {history.length > 1 && (
                            <span className="text-[10px] font-bold bg-indigo-100 text-indigo-700 px-1.5 rounded-full">
                              +{history.length - 1}
                            </span>
                          )}
                        </div>
                      ) : student.previousClass ? (
                        <span className="text-slate-500 font-medium">ពី {student.previousClass}</span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    {/* Last Changed Date */}
                    <td className="py-3.5 px-4 text-[12px] font-medium text-slate-500 whitespace-nowrap">
                      {latestMove?.changedAt ? (
                        <div className="flex items-center gap-1.5">
                          <Calendar size={13} className="text-slate-400" />
                          <span>{latestMove.changedAt}</span>
                        </div>
                      ) : '—'}
                    </td>

                    {/* Status */}
                    <td className="py-3.5 px-4 text-center">
                      {getStatusBadge(student.status)}
                    </td>

                    {/* Actions */}
                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenTransferModal([student])}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-100 text-[11.5px] font-bold transition-all cursor-pointer"
                          title="ប្តូរថ្នាក់សិស្សនេះ"
                        >
                          <ArrowRightLeft size={12} />
                          <span>ប្តូរថ្នាក់</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setHistoryModal({ open: true, student })}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 border border-transparent hover:border-indigo-100 transition-all cursor-pointer"
                          title="មើលប្រវត្តិប្តូរថ្នាក់"
                        >
                          <Eye size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {filteredStudents.length === 0 && (
                <tr>
                  <td colSpan="9" className="py-24 text-center">
                    <div className="flex flex-col items-center justify-center text-slate-400">
                      <div className="w-16 h-16 rounded-full bg-slate-50 flex items-center justify-center mb-4">
                        <Search size={28} className="text-slate-300" />
                      </div>
                      <span className="font-bold text-slate-700 text-[15px]">មិនមានសិស្សត្រូវគ្នានឹងការស្វែងរកទេ</span>
                      <span className="text-[13px] font-medium text-slate-500 mt-1">សូមសាកល្បង Filters ផ្សេងទៀត</span>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* ── Pagination Footer (Matching AdminStudents) ── */}
        <div className="p-4 sm:p-5 border-t border-slate-100 bg-white flex flex-col md:flex-row items-center justify-between gap-4 rounded-b-2xl">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 sm:gap-4 w-full md:w-auto">
            <span className="text-[12px] font-medium text-slate-500 px-2.5 py-1">
              បង្ហាញ <strong className="text-slate-800">{filteredStudents.length === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1}–{Math.min(currentPage * itemsPerPage, filteredStudents.length)}</strong> នៃ <strong className="text-indigo-600">{filteredStudents.length}</strong> សិស្ស
            </span>

            <div className="flex items-center gap-1.5 text-[12px] font-medium text-slate-500">
              <span>បង្ហាញ:</span>
              <select
                value={itemsPerPage}
                onChange={(e) => {
                  setItemsPerPage(Number(e.target.value))
                  setCurrentPage(1)
                }}
                className="bg-slate-50 border border-slate-200 text-slate-700 text-[12px] font-bold rounded-lg px-2.5 py-1 focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 cursor-pointer shadow-2xs"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
              <span>/ទំព័រ</span>
            </div>

            {totalPages > 1 && (
              <div className="hidden lg:flex items-center gap-1.5 text-[12px] text-slate-500 border-l border-slate-200 pl-3">
                <span>ទៅទំព័រ:</span>
                <input
                  type="number"
                  min={1}
                  max={totalPages}
                  defaultValue={currentPage}
                  key={currentPage}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      const val = parseInt(e.target.value, 10)
                      if (!isNaN(val) && val >= 1 && val <= totalPages) setCurrentPage(val)
                    }
                  }}
                  onBlur={(e) => {
                    const val = parseInt(e.target.value, 10)
                    if (!isNaN(val) && val >= 1 && val <= totalPages) setCurrentPage(val)
                  }}
                  className="w-12 text-center bg-slate-50 border border-slate-200 text-slate-800 font-bold rounded-lg py-0.5 text-[12px] focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 shadow-2xs"
                />
                <span className="text-slate-400 font-medium">/ {totalPages}</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5">
            <button
              onClick={() => setCurrentPage(1)}
              disabled={currentPage === 1}
              className={`w-8 h-8 flex items-center justify-center rounded-lg border transition-all ${
                currentPage === 1
                  ? 'border-slate-100 text-slate-300 cursor-not-allowed bg-slate-50/50'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-800 bg-white shadow-2xs cursor-pointer'
              }`}
              title="ទំព័រដំបូង"
            >
              <ChevronsLeft size={16} strokeWidth={2.2} />
            </button>

            <button
              onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
              disabled={currentPage === 1}
              className={`w-8 h-8 flex items-center justify-center rounded-lg border transition-all ${
                currentPage === 1
                  ? 'border-slate-100 text-slate-300 cursor-not-allowed bg-slate-50/50'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-800 bg-white shadow-2xs cursor-pointer'
              }`}
              title="ទំព័រមុន"
            >
              <ChevronLeft size={16} strokeWidth={2.2} />
            </button>

            <div className="flex items-center gap-1 mx-0.5">
              {getPaginationRange(currentPage, totalPages).map((pageItem, idx) => (
                pageItem === '...' ? (
                  <span key={`ellipsis-${idx}`} className="w-7 text-center text-slate-400 text-[12px] font-bold select-none">
                    •••
                  </span>
                ) : (
                  <button
                    key={pageItem}
                    onClick={() => setCurrentPage(pageItem)}
                    className={`min-w-[32px] h-8 px-2 rounded-lg text-[12.5px] font-bold transition-all cursor-pointer ${
                      currentPage === pageItem
                        ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-200 ring-1 ring-indigo-600'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent hover:border-slate-200'
                    }`}
                  >
                    {pageItem}
                  </button>
                )
              ))}
            </div>

            <button
              onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
              disabled={currentPage === totalPages}
              className={`w-8 h-8 flex items-center justify-center rounded-lg border transition-all ${
                currentPage === totalPages
                  ? 'border-slate-100 text-slate-300 cursor-not-allowed bg-slate-50/50'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-800 bg-white shadow-2xs cursor-pointer'
              }`}
              title="ទំព័របន្ទាប់"
            >
              <ChevronRight size={16} strokeWidth={2.2} />
            </button>

            <button
              onClick={() => setCurrentPage(totalPages)}
              disabled={currentPage === totalPages}
              className={`w-8 h-8 flex items-center justify-center rounded-lg border transition-all ${
                currentPage === totalPages
                  ? 'border-slate-100 text-slate-300 cursor-not-allowed bg-slate-50/50'
                  : 'border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-800 bg-white shadow-2xs cursor-pointer'
              }`}
              title="ទំព័រចុងក្រោយ"
            >
              <ChevronsRight size={16} strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </div>

      {/* ── Floating Batch Action Bar (Matching AdminStudents) ── */}
      {selectedStudentIds.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-slate-900/95 backdrop-blur-md text-white px-5 py-3 rounded-2xl shadow-2xl border border-slate-700/80 flex flex-wrap items-center gap-3 animate-in slide-in-from-bottom-5 duration-200">
          <div className="flex items-center gap-2 pr-3 border-r border-slate-700/80">
            <span className="w-6 h-6 rounded-full bg-indigo-600 text-[11px] font-bold flex items-center justify-center">
              {selectedStudentIds.length}
            </span>
            <span className="text-[13px] font-bold text-slate-200">
              បានជ្រើសរើស {selectedStudentIds.length} នាក់
            </span>
          </div>

          <button
            type="button"
            onClick={() => handleOpenTransferModal(selectedObjects)}
            className="flex items-center gap-2 px-4 py-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-blue-500 hover:from-indigo-600 hover:to-blue-600 text-white text-[12.5px] font-bold shadow-sm transition-all cursor-pointer"
          >
            <ArrowRightLeft size={14} />
            <span>ប្តូរថ្នាក់ / ឡើងថ្នាក់</span>
          </button>

          <button
            type="button"
            onClick={() => setSelectedStudentIds([])}
            className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-[12px] font-bold border border-slate-700 transition-all cursor-pointer"
          >
            <X size={13} />
            <span>បោះបង់</span>
          </button>
        </div>
      )}

      {/* ── Modal: Transfer / Promote Class ── */}
      {transferModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <ArrowRightLeft size={18} />
                </div>
                <div>
                  <h3 className="text-[15px] font-black text-slate-800">
                    ប្តូរថ្នាក់ / ឡើងថ្នាក់សិស្ស
                  </h3>
                  <p className="text-[11px] font-medium text-slate-400">
                    {transferModal.targets.length === 1
                      ? `${transferModal.targets[0].name} (${transferModal.targets[0].id}) • ថ្នាក់បច្ចុប្បន្ន ${transferModal.targets[0].class}`
                      : `សិស្សចំនួន ${transferModal.targets.length} នាក់`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !isSaving && setTransferModal({ open: false, targets: [] })}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleConfirmTransfer} className="p-6 flex flex-col gap-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
              {/* Info banner: ID stays preserved */}
              <div className="bg-indigo-50/70 border border-indigo-100 rounded-xl p-3 flex items-start gap-2.5 text-[12px] text-indigo-800">
                <AlertTriangle size={15} className="text-indigo-600 shrink-0 mt-0.5" />
                <span>
                  ប្រព័ន្ធនឹងរក្សា <strong>អត្តលេខដើម</strong> និងប្រវត្តិវត្តមាន/វិន័យចាស់របស់សិស្សដដែល ដោយមិនឱ្យស្ទួនឈ្មោះ ហើយបន្ថែមកំណត់ត្រាទៅក្នុងប្រវត្តិប្តូរថ្នាក់។
                </span>
              </div>

              {/* Transfer Type */}
              <div>
                <label className="block text-[12px] font-bold text-slate-700 mb-1.5">ប្រភេទការផ្លាស់ប្តូរ</label>
                <div className="grid grid-cols-3 gap-2">
                  {TRANSFER_TYPES.map(t => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setTransferType(t.id)}
                      className={`py-2 px-2.5 rounded-xl text-[12px] font-bold border transition-all cursor-pointer ${
                        transferType === t.id
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                          : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Target Class & Effective Date */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12px] font-bold text-slate-700 mb-1">ថ្នាក់ថ្មី *</label>
                  <SearchableDropdown
                    options={targetClassOptions}
                    value={targetClass}
                    onChange={setTargetClass}
                    placeholder="ជ្រើសរើសថ្នាក់ថ្មី..."
                  />
                </div>
                <div>
                  <label className="block text-[12px] font-bold text-slate-700 mb-1">ថ្ងៃខែអនុវត្ត</label>
                  <input
                    type="date"
                    value={effectiveDate}
                    onChange={(e) => setEffectiveDate(e.target.value)}
                    className="w-full bg-white border border-slate-200 text-slate-800 py-2 px-3 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-sm"
                  />
                </div>
              </div>

              {/* Reason / Note */}
              <div>
                <label className="block text-[12px] font-bold text-slate-700 mb-1">មូលហេតុ / កំណត់ចំណាំ</label>
                <input
                  type="text"
                  value={transferReason}
                  onChange={(e) => setTransferReason(e.target.value)}
                  placeholder="ឧ. សុំដូរវេនរៀន, ឡើងថ្នាក់ឆ្នាំសិក្សាថ្មី..."
                  className="w-full bg-white border border-slate-200 text-slate-800 py-2 px-3 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-sm"
                />
              </div>

              {/* Footer */}
              <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-100">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => setTransferModal({ open: false, targets: [] })}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-[13px] font-bold transition-all cursor-pointer"
                >
                  បោះបង់
                </button>
                <button
                  type="submit"
                  disabled={!targetClass || isSaving}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white text-[13px] font-bold shadow-md transition-all flex items-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {isSaving ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />}
                  <span>បញ្ជាក់ការប្តូរថ្នាក់</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal: Student Class Transfer History ── */}
      {historyModal.open && historyModal.student && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-xs p-4 animate-in fade-in duration-200">
          <div className="bg-white w-full max-w-lg rounded-3xl shadow-2xl border border-slate-100 overflow-hidden flex flex-col">
            <div className="p-6 bg-gradient-to-r from-indigo-600 to-blue-700 text-white relative">
              <button
                type="button"
                onClick={() => setHistoryModal({ open: false, student: null })}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center absolute top-4 right-4 transition-all cursor-pointer"
              >
                <X size={16} />
              </button>
              <div className="flex items-center gap-3.5 pr-8">
                <div className="w-12 h-12 rounded-2xl bg-white/20 text-white flex items-center justify-center font-black text-[18px] border border-white/25 shrink-0">
                  {historyModal.student.name?.charAt(0) || '?'}
                </div>
                <div>
                  <h3 className="text-[17px] font-black">{historyModal.student.name}</h3>
                  <div className="flex items-center gap-2 mt-1 text-[12px] text-indigo-100 font-bold">
                    <span className="font-mono bg-white/20 px-2 py-0.5 rounded">{historyModal.student.id}</span>
                    <span>• ថ្នាក់បច្ចុប្បន្ន៖ {historyModal.student.class}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="p-6 max-h-[60vh] overflow-y-auto custom-scrollbar">
              <h4 className="text-[12px] font-black text-slate-600 uppercase tracking-wider mb-3 flex items-center gap-1.5">
                <Clock size={14} className="text-indigo-500" />
                <span>ប្រវត្តិការប្តូរថ្នាក់ / ឡើងថ្នាក់</span>
              </h4>

              {Array.isArray(historyModal.student.classHistory) && historyModal.student.classHistory.length > 0 ? (
                <div className="flex flex-col gap-2.5">
                  {historyModal.student.classHistory.map((item, idx) => (
                    <div key={idx} className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="px-2.5 py-0.5 rounded-lg bg-white border border-slate-200 text-slate-600 font-bold text-[12px]">
                            {item.from || '-'}
                          </span>
                          <ArrowRight size={14} className="text-indigo-500" />
                          <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-700 font-bold text-[12px]">
                            {item.to || '-'}
                          </span>
                        </div>
                        <span className="text-[11.5px] font-bold text-slate-400 flex items-center gap-1">
                          <Calendar size={12} />
                          {item.changedAt || '-'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[12px] text-slate-500 pt-1">
                        <span>មូលហេតុ៖ <strong className="text-slate-700">{item.reason || 'ប្តូរថ្នាក់'}</strong></span>
                        {item.by && <span className="text-[11px] text-slate-400">ដោយ៖ {item.by}</span>}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-10 text-center text-slate-400 bg-slate-50 rounded-2xl border border-slate-100">
                  <ArrowRightLeft size={26} className="mx-auto mb-2 text-slate-300" />
                  <p className="text-[13px] font-bold text-slate-600">មិនទាន់មានប្រវត្តិប្តូរថ្នាក់នៅឡើយទេ</p>
                  <p className="text-[11.5px] mt-0.5">សិស្សនេះកំពុងរៀននៅថ្នាក់ {historyModal.student.class}</p>
                </div>
              )}
            </div>

            <div className="px-6 py-3.5 border-t border-slate-100 bg-slate-50/50 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  const s = historyModal.student
                  setHistoryModal({ open: false, student: null })
                  handleOpenTransferModal([s])
                }}
                className="px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[12.5px] font-bold transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowRightLeft size={13} />
                <span>ប្តូរថ្នាក់ឥឡូវនេះ</span>
              </button>
              <button
                type="button"
                onClick={() => setHistoryModal({ open: false, student: null })}
                className="px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 text-[12.5px] font-bold transition-all cursor-pointer"
              >
                បិទ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
