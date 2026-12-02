import { useState, useRef, useEffect } from 'react'
import {
  Search, Plus, User, Edit, Trash2, GraduationCap, ChevronLeft, ChevronRight,
  ChevronsLeft, ChevronsRight, CheckCircle2, FileSpreadsheet, Upload, Download, X, Save,
  AlertTriangle, Phone, Calendar, Users, Eye, CheckCircle, ArrowRight, Sparkles, Lock, Check,
  RefreshCw, ChevronDown, FileText, FileCode, FileImage, Loader2, MapPin
} from 'lucide-react'
import SearchableDropdown from '../../common/SearchableDropdown'
import { api, getCachedSchoolName } from '../../../utils/api'
import { exportStudentsPdf } from './exports/exportStudentsPdf'
import { exportStudentsWord } from './exports/exportStudentsWord'
import { exportStudentsExcel, exportStudentsUpdateTemplateExcel } from './exports/exportStudentsExcel'

// Function to generate the next unique student ID based on existing students
function getNextStudentId(studentList) {
  let maxNum = 0
  studentList.forEach(s => {
    const match = (s.id || s.studentId || '')?.match(/(\d+)/)
    if (match) {
      const num = parseInt(match[1], 10)
      if (num > maxNum) maxNum = num
    }
  })
  const nextNum = maxNum + 1
  return `S-${String(nextNum).padStart(3, '0')}`
}

// Function to generate batch unique student IDs sequentially to prevent duplicates
function generateBatchStudentIds(existingList, count) {
  let maxNum = 0
  existingList.forEach(s => {
    const match = (s.id || s.studentId || '')?.match(/(\d+)/)
    if (match) {
      const num = parseInt(match[1], 10)
      if (num > maxNum) maxNum = num
    }
  })

  const ids = []
  for (let i = 1; i <= count; i++) {
    ids.push(`S-${String(maxNum + i).padStart(3, '0')}`)
  }
  return ids
}

// Smart pagination range generator with ellipsis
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

// Clean cell value helper (ignores placeholder dashes and Excel CSV formula wrappers)
function cleanCellValue(val) {
  let s = String(val ?? '').trim()
  const formulaMatch = s.match(/^="(.*)"$/)
  if (formulaMatch) s = formulaMatch[1].trim()
  if (s === '-' || s === '—') return ''
  return s
}

// Parse 2D array of rows (from XLSX sheet_to_json or CSV) into normalized student records
// Supports both 2-row merged Father/Mother headers and single-row headers
function parseStudentRows(rowsArray = [], defaultClassName = '12A') {
  if (!Array.isArray(rowsArray) || rowsArray.length < 2) return []

  // Find the true multi-column table header row (ignoring single-cell merged title banners like "បញ្ជីឈ្មោះសិស្ស...")
  let headerLineIdx = 0
  let bestScore = -1
  const scanLimit = Math.min(rowsArray.length, 25)
  for (let r = 0; r < scanLimit; r++) {
    const row = rowsArray[r] || []
    const nonEmpty = row.map(c => String(c ?? '').trim().toLowerCase()).filter(Boolean)
    if (nonEmpty.length < 2) continue
    let score = 0
    for (const cell of nonEmpty) {
      if (
        cell.includes('អត្តលេខ') || cell.includes('លេខកូដ') || cell === 'id' || cell.includes('studentid') || cell.includes('student_id') ||
        cell.includes('គោត្តនាម') || cell === 'ឈ្មោះ' || cell === 'name' ||
        cell.includes('ភេទ') || cell.includes('gender') || cell === 'sex' ||
        cell.includes('ថ្នាក់') || cell.includes('class') || cell.includes('grade') ||
        cell.includes('កំណើត') || cell.includes('dob') ||
        cell.includes('ទូរស័ព្ទ') || cell.includes('phone') ||
        cell.includes('ឪពុក') || cell.includes('father') ||
        cell.includes('ម្តាយ') || cell.includes('mother') ||
        cell.includes('ស្ថានភាព') || cell.includes('status')
      ) {
        score++
      }
    }
    if (score > bestScore) {
      bestScore = score
      headerLineIdx = r
    }
  }
  if (bestScore < 2) {
    const fallbackIdx = rowsArray.findIndex(row => {
      const nonEmpty = (row || []).filter(c => String(c ?? '').trim() !== '')
      if (nonEmpty.length < 2) return false
      const joined = nonEmpty.map(c => String(c ?? '').toLowerCase()).join(' ')
      return joined.includes('ឈ្មោះ') || joined.includes('name') || joined.includes('គោត្តនាម') || joined.includes('អត្តលេខ') || joined.includes('ឪពុក')
    })
    headerLineIdx = fallbackIdx === -1 ? 0 : fallbackIdx
  }

  const row0 = (rowsArray[headerLineIdx] || []).map(c => cleanCellValue(c))
  const nextRow = (rowsArray[headerLineIdx + 1] || []).map(c => cleanCellValue(c))
  const nextJoined = nextRow.join(' ').toLowerCase()
  const hasSubHeader = nextRow.length > 0 && (
    nextJoined.includes('មុខរបរ') ||
    (nextJoined.includes('ភូមិ') && nextJoined.includes('ឃុំ')) ||
    (nextJoined.includes('គោត្តនាម') && !/\b[sS]-?\d+\b/.test(nextJoined) && !nextJoined.includes('active'))
  )

  const colCount = Math.max(row0.length, hasSubHeader ? nextRow.length : 0)
  const combinedHeaders = []
  if (hasSubHeader) {
    let activeGroup = ''
    for (let c = 0; c < colCount; c++) {
      const top = (row0[c] || '').trim()
      const sub = (nextRow[c] || '').trim()
      if (top) {
        activeGroup = top
      }
      // Forward-fill merged group labels ("ឪពុក", "ម្តាយ", "ទីកន្លែងកំណើត", "ទីលំនៅបច្ចុប្បន្ន") across sub-columns
      const activeLower = activeGroup.toLowerCase()
      const isGroup = activeGroup.includes('ឪពុក') || activeGroup.includes('ម្តាយ') ||
        activeGroup.includes('ទីកន្លែងកំណើត') || activeGroup.includes('ទីលំនៅ') ||
        activeLower.includes('father') || activeLower.includes('mother') ||
        activeLower.includes('pob') || activeLower.includes('address')
      const groupPrefix = (!top && sub && isGroup) ? activeGroup : ''
      const label = [top || groupPrefix, sub].filter(Boolean).join(' ').trim()
      combinedHeaders.push(label.toLowerCase())
    }
  } else {
    for (let c = 0; c < colCount; c++) {
      combinedHeaders.push((row0[c] || '').trim().toLowerCase())
    }
  }

  let idIdx = combinedHeaders.findIndex(h => h.includes('អត្តលេខ') || h.includes('លេខកូដ') || h === 'id' || h.includes('studentid') || h.includes('student_id'))
  let nameIdx = combinedHeaders.findIndex(h =>
    (h.includes('ឈ្មោះ') && !h.includes('ឪពុក') && !h.includes('ម្តាយ') && !h.includes('អាណាព្យាបាល')) ||
    (h.includes('name') && !h.includes('father') && !h.includes('mother') && !h.includes('parent') && !h.includes('class')) ||
    (h.includes('គោត្តនាម') && !h.includes('ឪពុក') && !h.includes('ម្តាយ'))
  )
  let genderIdx = combinedHeaders.findIndex(h => h.includes('ភេទ') || h.includes('gender') || h.includes('sex'))
  let classIdx = combinedHeaders.findIndex(h => (h.includes('ថ្នាក់') && !h.includes('បន្ទុក')) || h.includes('class') || h.includes('grade'))
  let dobIdx = combinedHeaders.findIndex(h =>
    (h.includes('កំណើត') && !h.includes('ទីកន្លែង') && !h.includes('ភូមិ') && !h.includes('ឃុំ') && !h.includes('ស្រុក') && !h.includes('ខេត្ត')) ||
    h.includes('dob') ||
    (h.includes('birth') && !h.includes('place'))
  )

  const fatherGroupIdx = combinedHeaders.findIndex(h => h.includes('ឪពុក') || h.includes('father'))
  const motherGroupIdx = combinedHeaders.findIndex(h => h.includes('ម្តាយ') || h.includes('mother'))

  let fatherNameIdx = combinedHeaders.findIndex(h => (h.includes('ឪពុក') || h.includes('father')) && (h.includes('គោត្តនាម') || h.includes('ឈ្មោះ') || h.includes('នាម') || h.includes('name') || (!h.includes('មុខរបរ') && !h.includes('ទូរស័ព្ទ') && !h.includes('phone') && !h.includes('job'))))
  let fatherJobIdx = combinedHeaders.findIndex(h => (h.includes('ឪពុក') || h.includes('father')) && (h.includes('មុខរបរ') || h.includes('job') || h.includes('occupation')))
  let motherNameIdx = combinedHeaders.findIndex(h => (h.includes('ម្តាយ') || h.includes('mother')) && (h.includes('គោត្តនាម') || h.includes('ឈ្មោះ') || h.includes('នាម') || h.includes('name') || (!h.includes('មុខរបរ') && !h.includes('ទូរស័ព្ទ') && !h.includes('phone') && !h.includes('job'))))
  let motherJobIdx = combinedHeaders.findIndex(h => (h.includes('ម្តាយ') || h.includes('mother')) && (h.includes('មុខរបរ') || h.includes('job') || h.includes('occupation')))

  // Phone columns: explicit matches first, then positional between/after ឪពុក & ម្តាយ
  let phoneIdx = combinedHeaders.findIndex(h => (h.includes('ទូរស័ព្ទសិស្ស') || (h.includes('student') && h.includes('phone'))))
  let fatherPhoneIdx = combinedHeaders.findIndex(h => (h.includes('ឪពុក') || h.includes('father')) && (h.includes('ទូរស័ព្ទ') || h.includes('phone')))
  let motherPhoneIdx = combinedHeaders.findIndex(h => (h.includes('ម្តាយ') || h.includes('mother')) && (h.includes('ទូរស័ព្ទ') || h.includes('phone')))

  const allPhoneIndices = combinedHeaders
    .map((h, idx) => ((h.includes('ទូរស័ព្ទ') || h.includes('phone')) && !h.includes('អាណាព្យាបាល') ? idx : -1))
    .filter(idx => idx >= 0)

  if (phoneIdx === -1) {
    phoneIdx = allPhoneIndices.find(idx => fatherGroupIdx === -1 || idx < fatherGroupIdx) ?? -1
  }
  if (fatherPhoneIdx === -1 && fatherGroupIdx >= 0) {
    fatherPhoneIdx = allPhoneIndices.find(idx => idx > fatherGroupIdx && (motherGroupIdx === -1 || idx < motherGroupIdx)) ?? -1
  }
  if (motherPhoneIdx === -1 && motherGroupIdx >= 0) {
    motherPhoneIdx = allPhoneIndices.find(idx => idx > motherGroupIdx) ?? -1
  }

  const isPobCol = (h) => h.includes('ទីកន្លែងកំណើត') || h.includes('កំណើត') || h.includes('pob') || h.includes('birth')
  let pobVillageIdx = combinedHeaders.findIndex(h => isPobCol(h) && (h.includes('ភូមិ') || h.includes('village')))
  let pobCommuneIdx = combinedHeaders.findIndex(h => isPobCol(h) && (h.includes('ឃុំ') || h.includes('សង្កាត់') || h.includes('commune')))
  let pobDistrictIdx = combinedHeaders.findIndex(h => isPobCol(h) && (h.includes('ស្រុក') || h.includes('ខណ្ឌ') || h.includes('district')))
  let pobProvinceIdx = combinedHeaders.findIndex(h => isPobCol(h) && (h.includes('ខេត្ត') || h.includes('រាជធានី') || h.includes('province')))

  let villageIdx = combinedHeaders.findIndex(h => !isPobCol(h) && (h.includes('ភូមិ') || h.includes('village')))
  let communeIdx = combinedHeaders.findIndex(h => !isPobCol(h) && (h.includes('ឃុំ') || h.includes('សង្កាត់') || h.includes('commune')))
  let districtIdx = combinedHeaders.findIndex(h => !isPobCol(h) && (h.includes('ស្រុក') || h.includes('ខណ្ឌ') || h.includes('district')))
  let provinceIdx = combinedHeaders.findIndex(h => !isPobCol(h) && (h.includes('ខេត្ត') || h.includes('រាជធានី') || h.includes('province')))
  let statusIdx = combinedHeaders.findIndex(h => h.includes('ស្ថានភាព') || h.includes('status'))

  // Fallback defaults for legacy sheets if headers didn't match keywords
  if (nameIdx === -1 && row0.length >= 2) nameIdx = 1
  if (genderIdx === -1 && row0.length >= 3) genderIdx = 2
  if (classIdx === -1 && row0.length >= 4) classIdx = 3
  if (dobIdx === -1 && row0.length >= 5) dobIdx = 4
  if (phoneIdx === -1 && row0.length >= 6 && fatherGroupIdx === -1) phoneIdx = 5

  const dataStartIdx = headerLineIdx + (hasSubHeader ? 2 : 1)
  const parsed = []
  for (let i = dataStartIdx; i < rowsArray.length; i++) {
    const cols = (rowsArray[i] || []).map(cleanCellValue)
    if (cols.length === 0 || cols.every(c => !c)) continue

    const rawId = (idIdx >= 0 && cols[idIdx]) ? cols[idIdx] : ''
    const name = (nameIdx >= 0 && cols[nameIdx]) ? cols[nameIdx] : ''
    // Skip empty names or summary/footer lines common in Cambodian school sheets
    if (!name || name.includes('សរុប') || name.includes('បានឃើញ') || name.includes('នាយក') || name.includes('ប្រធាន') || name.includes('អ្នករៀបចំបញ្ជី')) continue

    const rawGender = (genderIdx >= 0 && cols[genderIdx]) ? cols[genderIdx].trim() : ''
    const isFemale = rawGender === 'ស្រី' || rawGender === 'ស' || rawGender.toLowerCase() === 'f' || rawGender.toLowerCase() === 'female'
    const gender = rawGender ? (isFemale ? 'F' : 'M') : ''

    const className = (classIdx >= 0 && cols[classIdx]) ? cols[classIdx].trim() : (defaultClassName || '')
    const dob = (dobIdx >= 0 && cols[dobIdx]) ? cols[dobIdx] : ''
    const pobVillage = (pobVillageIdx >= 0 && cols[pobVillageIdx]) ? cols[pobVillageIdx] : ''
    const pobCommune = (pobCommuneIdx >= 0 && cols[pobCommuneIdx]) ? cols[pobCommuneIdx] : ''
    const pobDistrict = (pobDistrictIdx >= 0 && cols[pobDistrictIdx]) ? cols[pobDistrictIdx] : ''
    const pobProvince = (pobProvinceIdx >= 0 && cols[pobProvinceIdx]) ? cols[pobProvinceIdx] : ''
    const phone = (phoneIdx >= 0 && cols[phoneIdx]) ? cols[phoneIdx] : ''
    const fatherName = (fatherNameIdx >= 0 && cols[fatherNameIdx]) ? cols[fatherNameIdx] : ''
    const fatherJob = (fatherJobIdx >= 0 && cols[fatherJobIdx]) ? cols[fatherJobIdx] : ''
    const fatherPhone = (fatherPhoneIdx >= 0 && cols[fatherPhoneIdx]) ? cols[fatherPhoneIdx] : ''
    const motherName = (motherNameIdx >= 0 && cols[motherNameIdx]) ? cols[motherNameIdx] : ''
    const motherJob = (motherJobIdx >= 0 && cols[motherJobIdx]) ? cols[motherJobIdx] : ''
    const motherPhone = (motherPhoneIdx >= 0 && cols[motherPhoneIdx]) ? cols[motherPhoneIdx] : ''
    const village = (villageIdx >= 0 && cols[villageIdx]) ? cols[villageIdx] : ''
    const commune = (communeIdx >= 0 && cols[communeIdx]) ? cols[communeIdx] : ''
    const district = (districtIdx >= 0 && cols[districtIdx]) ? cols[districtIdx] : ''
    const province = (provinceIdx >= 0 && cols[provinceIdx]) ? cols[provinceIdx] : ''

    const rawStatus = (statusIdx >= 0 && cols[statusIdx]) ? cols[statusIdx].toLowerCase() : ''
    const status = !rawStatus
      ? ''
      : (rawStatus.includes('ផ្អាក') || rawStatus === 'suspended')
        ? 'suspended'
        : (rawStatus.includes('ប្តូរ') || rawStatus === 'transferred')
          ? 'transferred'
          : (rawStatus.includes('ឈប់') || rawStatus === 'dropped' || rawStatus === 'dropout')
            ? 'dropped'
            : 'active'

    parsed.push({
      rawId,
      name,
      gender,
      class: className,
      className,
      dob,
      pobVillage,
      pobCommune,
      pobDistrict,
      pobProvince,
      phone,
      fatherName,
      fatherJob,
      fatherPhone,
      motherName,
      motherJob,
      motherPhone,
      village,
      commune,
      district,
      province,
      status
    })
  }

  return parsed
}

// Robust CSV parser supporting Khmer text, quotes, commas, tabs, semicolons, and UTF-8
function parseCSV(text, defaultClassName = '12A') {
  const cleaned = text.replace(/^\uFEFF/, '').trim()
  if (!cleaned) return []

  const lines = cleaned.split(/\r\n|\n|\r/).filter(line => line.trim().length > 0)
  if (lines.length < 2) return []

  const parseLine = (line) => {
    let delimiter = ','
    if (line.includes('\t') && !line.includes(',')) delimiter = '\t'
    else if (line.includes(';') && !line.includes(',')) delimiter = ';'

    const result = []
    let current = ''
    let inQuotes = false

    for (let i = 0; i < line.length; i++) {
      const char = line[i]
      if (char === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"'
          i++
        } else {
          inQuotes = !inQuotes
        }
      } else if (char === delimiter && !inQuotes) {
        result.push(current.trim())
        current = ''
      } else {
        current += char
      }
    }
    result.push(current.trim())
    return result.map(col => col.replace(/^["']|["']$/g, '').trim())
  }

  return parseStudentRows(lines.map(parseLine), defaultClassName)
}

export default function AdminStudents({ onNavigate }) {
  const [students, setStudents] = useState(() => {
    try {
      const cached = localStorage.getItem('school_students_cache')
      if (cached !== null) {
        return JSON.parse(cached)
      }
    } catch (e) {}
    return []
  })
  const [loading, setLoading] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [itemsPerPage, setItemsPerPage] = useState(10)

  // Load students from localStorage cache first, only fetch Cloud Firebase on manual refresh or missing cache
  const fetchStudents = async (showLoading = false, force = false) => {
    if (showLoading) setLoading(true)
    const shouldSpin = force || !localStorage.getItem('school_students_cache')
    if (shouldSpin) setIsRefreshing(true)
    try {
      const res = await api('students.getAll', { force })
      if (res && res.success && Array.isArray(res.data)) {
        setStudents(res.data)
      }
      if (force) {
        showToast('បានទាញយកទិន្នន័យបញ្ជីសិស្សថ្មីពី Cloud រួចរាល់!')
      }
    } catch (err) {
      console.error('Failed to load students:', err)
      if (force) {
        showToast('មិនអាចទាញយកទិន្នន័យថ្មីបានទេ')
      }
    } finally {
      setLoading(false)
      if (shouldSpin) setIsRefreshing(false)
    }
  }

  useEffect(() => {
    fetchStudents(false, false)
  }, [])

  // Live attendance records for dynamic student stats
  const [attendanceRecords, setAttendanceRecords] = useState(() => {
    try {
      const raw = localStorage.getItem('school_attendance_records') || localStorage.getItem('school_attendance_cache')
      if (raw) {
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) return parsed
      }
    } catch (e) {}
    return []
  })

  useEffect(() => {
    try {
      const cachedAtt = localStorage.getItem('school_attendance_records')
      if (cachedAtt !== null) {
        const parsed = JSON.parse(cachedAtt)
        if (Array.isArray(parsed)) {
          setAttendanceRecords(parsed)
          return
        }
      }
    } catch (e) {}

    api('attendance.getAll').then(res => {
      if (res && res.success && Array.isArray(res.data)) {
        setAttendanceRecords(res.data)
      }
    }).catch(() => {})
  }, [])

  const getStudentAttendanceStats = (student) => {
    if (!student) {
      return { absentHours: 0, leaveHours: 0, totalHours: 0, rate: 100, label: 'គ្មានអវត្តមាន (100%)', badgeColor: 'emerald' }
    }
    const sId = String(student.id || student.studentId || '').toLowerCase().trim()
    const sName = String(student.name || '').toLowerCase().trim()

    const recs = attendanceRecords.filter(r => {
      const rId = String(r.studentId || r.id || '').toLowerCase().trim()
      const rName = String(r.name || '').toLowerCase().trim()
      return (sId && rId === sId) || (sName && rName === sName)
    })

    let absentHours = 0
    let leaveHours = 0

    recs.forEach(r => {
      const hrs = Number(r.hours) || 1
      if (r.status === 'LEAVE') {
        leaveHours += hrs
      } else {
        absentHours += hrs
      }
    })

    const totalAbsent = absentHours + leaveHours
    let rate = 100
    if (absentHours > 0) {
      rate = Math.max(0, 100 - Math.round(absentHours * 1.5))
    }

    let label = 'វត្តមានល្អ ១០០%'
    let badgeColor = 'emerald'

    if (totalAbsent === 0) {
      label = 'វត្តមានល្អ ១០០%'
      badgeColor = 'emerald'
    } else if (absentHours >= 20) {
      label = `កម្រិតគ្រោះថ្នាក់ (${rate}%)`
      badgeColor = 'rose'
    } else if (absentHours >= 10) {
      label = `ប្រុងប្រយ័ត្ន (${rate}%)`
      badgeColor = 'amber'
    } else {
      label = `វត្តមានធម្មតា (${rate}%)`
      badgeColor = 'emerald'
    }

    return {
      absentHours,
      leaveHours,
      totalHours: absentHours + leaveHours,
      totalDays: recs.length,
      rate,
      label,
      badgeColor
    }
  }

  // Filters
  const [filterClass, setFilterClass]   = useState('ALL')
  const [filterGender, setFilterGender] = useState('ALL')
  const [filterStatus, setFilterStatus] = useState('ALL')

  // Export Dropdown State
  const [exportOpen, setExportOpen] = useState(false)
  const exportRef = useRef(null)

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (exportRef.current && !exportRef.current.contains(e.target)) {
        setExportOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Batch Selection
  const [selectedStudentIds, setSelectedStudentIds] = useState([])
  const [batchDeleteModal, setBatchDeleteModal] = useState(false)

  // Modals
  const [addEditModal, setAddEditModal] = useState({ open: false, mode: 'add', studentId: null })
  const [deleteModal, setDeleteModal]   = useState({ open: false, student: null })
  const [profileModal, setProfileModal] = useState({ open: false, student: null })
  const [importModal, setImportModal]   = useState({ open: false, parsedData: [], isUploaded: false, fileName: '' })
  const [isImportSaving, setIsImportSaving] = useState(false)
  const [isImportReading, setIsImportReading] = useState(false)

  // Form State
  const [formData, setFormData] = useState({
    id: '',
    docId: '',
    name: '',
    gender: 'M',
    class: '12A',
    dob: '',
    pobVillage: '',
    pobCommune: '',
    pobDistrict: '',
    pobProvince: '',
    phone: '',
    fatherName: '',
    fatherJob: '',
    fatherPhone: '',
    motherName: '',
    motherJob: '',
    motherPhone: '',
    village: '',
    commune: '',
    district: '',
    province: '',
    status: 'active'
  })

  // Toast
  const [toast, setToast] = useState(null)
  const showToast = (message) => {
    setToast(message)
    setTimeout(() => setToast(null), 3000)
  }

  const fileInputRef = useRef(null)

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

  useEffect(() => {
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

  const statusOptions = [
    { id: 'ALL', label: 'គ្រប់ស្ថានភាព' },
    { id: 'active', label: 'កំពុងសិក្សា' },
    { id: 'suspended', label: 'ផ្អាកការសិក្សា' },
    { id: 'transferred', label: 'ប្តូរសាលា' },
    { id: 'dropped', label: 'ឈប់រៀន' },
  ]

  // Filter Data
  let filteredStudents = students
  if (filterClass !== 'ALL')   filteredStudents = filteredStudents.filter(s => s.class === filterClass)
  if (filterGender !== 'ALL')  filteredStudents = filteredStudents.filter(s => s.gender === filterGender)
  if (filterStatus !== 'ALL')  filteredStudents = filteredStudents.filter(s => s.status === filterStatus)

  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase()
    filteredStudents = filteredStudents.filter(s =>
      s.name.toLowerCase().includes(q) ||
      s.id.toLowerCase().includes(q) ||
      (s.phone && s.phone.includes(q)) ||
      (s.fatherName && s.fatherName.toLowerCase().includes(q)) ||
      (s.fatherJob && s.fatherJob.toLowerCase().includes(q)) ||
      (s.fatherPhone && s.fatherPhone.includes(q)) ||
      (s.motherName && s.motherName.toLowerCase().includes(q)) ||
      (s.motherJob && s.motherJob.toLowerCase().includes(q)) ||
      (s.motherPhone && s.motherPhone.includes(q)) ||
      (s.pobVillage && s.pobVillage.toLowerCase().includes(q)) ||
      (s.pobCommune && s.pobCommune.toLowerCase().includes(q)) ||
      (s.pobDistrict && s.pobDistrict.toLowerCase().includes(q)) ||
      (s.pobProvince && s.pobProvince.toLowerCase().includes(q)) ||
      (s.village && s.village.toLowerCase().includes(q)) ||
      (s.commune && s.commune.toLowerCase().includes(q)) ||
      (s.district && s.district.toLowerCase().includes(q)) ||
      (s.province && s.province.toLowerCase().includes(q))
    )
  }

  // Pagination (Dynamic rows per page)
  const totalPages = Math.max(1, Math.ceil(filteredStudents.length / itemsPerPage))
  if (currentPage > totalPages && totalPages > 0) setCurrentPage(totalPages)
  const paginatedData = filteredStudents.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)

  // Dynamic counts for top cards
  const totalStudents   = students.length
  const activeStudents  = students.filter(s => s.status === 'active').length
  const inactiveStudents = students.filter(s => s.status === 'suspended' || s.status === 'transferred').length
  const femaleStudents  = students.filter(s => s.gender === 'F').length

  const getStatusBadge = (status) => {
    switch(status) {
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
        return <span className="px-2.5 py-1 rounded-full text-[12px] font-bold bg-slate-50 text-slate-600 border border-slate-200">{status}</span>
    }
  }

  // Check if entered ID already exists in system (excluding current student being edited)
  const isIdDuplicate = students.some(
    s => s.id?.toLowerCase().trim() === formData.id?.toLowerCase().trim() &&
         (addEditModal.mode === 'add' || s.id !== addEditModal.studentId)
  )

  // ── Open Add Modal ──
  const handleOpenAdd = () => {
    const autoId = getNextStudentId(students)
    const available = classOptions.filter(c => c.id !== 'ALL')
    setFormData({
      id: autoId,
      docId: '',
      name: '',
      gender: 'M',
      class: available.length > 0 ? available[0].id : '',
      dob: '2006-01-01',
      pobVillage: '',
      pobCommune: '',
      pobDistrict: '',
      pobProvince: '',
      phone: '',
      fatherName: '',
      fatherJob: '',
      fatherPhone: '',
      motherName: '',
      motherJob: '',
      motherPhone: '',
      village: '',
      commune: '',
      district: '',
      province: '',
      status: 'active'
    })
    setAddEditModal({ open: true, mode: 'add', studentId: null })
  }

  // ── Open Edit Modal ──
  const handleOpenEdit = (student) => {
    const available = classOptions.filter(c => c.id !== 'ALL')
    setFormData({
      id: student.id,
      docId: student.docId || '',
      name: student.name,
      gender: student.gender || 'M',
      class: student.class || (available.length > 0 ? available[0].id : ''),
      dob: student.dob || '',
      pobVillage: student.pobVillage || '',
      pobCommune: student.pobCommune || '',
      pobDistrict: student.pobDistrict || '',
      pobProvince: student.pobProvince || '',
      phone: student.phone || '',
      fatherName: student.fatherName || '',
      fatherJob: student.fatherJob || '',
      fatherPhone: student.fatherPhone || '',
      motherName: student.motherName || '',
      motherJob: student.motherJob || '',
      motherPhone: student.motherPhone || '',
      village: student.village || '',
      commune: student.commune || '',
      district: student.district || '',
      province: student.province || '',
      status: student.status || 'active'
    })
    setAddEditModal({ open: true, mode: 'edit', studentId: student.id })
  }

  // ── Save Add/Edit ──
  const handleSaveStudent = async (e) => {
    e.preventDefault()
    if (!formData.name.trim() || !formData.id.trim()) return

    if (isIdDuplicate) {
      showToast(`លេខកូដសិស្ស "${formData.id}" នេះមានក្នុងប្រព័ន្ធរួចហើយ! សូមប្តូរលេខកូដថ្មី`)
      return
    }

    let payload = {
      ...formData,
      studentId: formData.id,
      className: formData.class
    }

    if (addEditModal.mode === 'add') {
      setStudents([payload, ...students])
      showToast(`បានបន្ថែមសិស្ស "${formData.name}" (ID: ${formData.id}) ដោយជោគជ័យ`)
    } else {
      const existingStudent = students.find(s => s.id === addEditModal.studentId)
      const prevClass = String(existingStudent?.class || '').trim()
      const nextClass = String(formData.class || '').trim()
      const existingHistory = Array.isArray(existingStudent?.classHistory) ? existingStudent.classHistory : []
      if (prevClass && nextClass && prevClass !== nextClass) {
        const todayStr = new Date().toISOString().split('T')[0]
        payload = {
          ...existingStudent,
          ...payload,
          previousClass: prevClass,
          classHistory: [
            {
              from: prevClass,
              to: nextClass,
              type: 'transfer',
              changedAt: todayStr,
              reason: 'កែប្រែក្នុងបញ្ជីសិស្ស'
            },
            ...existingHistory
          ]
        }
      } else if (existingStudent) {
        payload = {
          ...existingStudent,
          ...payload
        }
      }
      setStudents(students.map(s => s.id === addEditModal.studentId ? payload : s))
      showToast(`បានកែសម្រួលព័ត៌មានសិស្ស "${formData.name}" ដោយជោគជ័យ`)
    }
    setAddEditModal({ open: false, mode: 'add', studentId: null })

    // Sync to Cloud Firebase & cache
    try {
      const saveRes = await api('students.save', { student: payload })
      if (saveRes?.data?.docId && !payload.docId) {
        setStudents(prev => prev.map(s => s.id === payload.id ? { ...s, docId: saveRes.data.docId } : s))
      }
    } catch (err) {
      console.error('Firebase save error:', err)
    }
  }

  // ── Confirm Delete ──
  const handleExecuteDelete = async () => {
    if (!deleteModal.student) return
    const target = deleteModal.student
    setStudents(students.filter(s => s.id !== target.id))
    showToast(`បានលុបសិស្ស "${target.name}" ដោយជោគជ័យ`)
    setDeleteModal({ open: false, student: null })

    // Sync to Cloud Firebase & cache
    try {
      await api('students.delete', { studentId: target.id, className: target.class })
    } catch (err) {
      console.error('Firebase delete error:', err)
    }
  }

  // ── Excel Import Handlers ──
  const handleSelectExcelFile = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    setIsImportReading(true)
    setImportModal(prev => ({ ...prev, fileName: file.name, isUploaded: false }))

    try {
      let rows = []
      const fileNameLower = file.name.toLowerCase()
      const isExcel = fileNameLower.endsWith('.xlsx') || fileNameLower.endsWith('.xls')

      if (isExcel) {
        showToast('កំពុងដំណើរការអានទិន្នន័យពីគ្រប់ Sheet នៃ Excel...')

        // Dynamically load SheetJS if not already available in browser window
        await new Promise((resolve, reject) => {
          if (typeof window !== 'undefined' && window.XLSX) return resolve()
          const script = document.createElement('script')
          script.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js'
          script.onload = () => resolve()
          script.onerror = () => {
            const fb = document.createElement('script')
            fb.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'
            fb.onload = () => resolve()
            fb.onerror = () => reject(new Error('Cannot load XLSX library'))
            document.head.appendChild(fb)
          }
          document.head.appendChild(script)
        })

        const XLSX = window.XLSX
        const buffer = await file.arrayBuffer()
        const workbook = XLSX.read(buffer, { type: 'array' })

        for (const sheetName of workbook.SheetNames) {
          const worksheet = workbook.Sheets[sheetName]
          // Use sheet_to_json with header: 1 to preserve commas in addresses and exact cell formatting
          const sheetArray = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '', raw: false })
          const rawClassFromSheet = sheetName.toLowerCase().includes('students') ? '' : sheetName.replace(/^(ថ្នាក់|ថ្នាក់ទី|\s)+/i, '').trim()
          const sheetRows = parseStudentRows(sheetArray, rawClassFromSheet || '12A')
          if (sheetRows.length > 0) {
            rows.push(...sheetRows)
          }
        }
      } else {
        const text = await file.text()
        rows = parseCSV(text)
      }

      if (rows.length === 0) {
        showToast('ឯកសារមិនមានទិន្នន័យ ឬខុសទម្រង់! សូមទាញយកឯកសារគំរូ។')
        return
      }

      // Smart match against existing students by ID (អត្តលេខ) so updates never duplicate old students!
      const toLatinDigits = (s) => String(s || '')
        .replace(/០/g, '0').replace(/១/g, '1').replace(/២/g, '2')
        .replace(/៣/g, '3').replace(/៤/g, '4').replace(/៥/g, '5')
        .replace(/៦/g, '6').replace(/៧/g, '7').replace(/៨/g, '8')
        .replace(/៩/g, '9')

      const existingById = new Map()
      students.forEach(s => {
        if (s.id) existingById.set(toLatinDigits(s.id).trim().toLowerCase(), s)
        if (s.studentId) existingById.set(toLatinDigits(s.studentId).trim().toLowerCase(), s)
      })

      const unmatchedCount = rows.filter(r => {
        const key = toLatinDigits(r.rawId).trim().toLowerCase()
        return !key || !existingById.has(key)
      }).length
      const generatedIds = generateBatchStudentIds(students, unmatchedCount)
      let newIdx = 0

      const finalRows = rows.map((r) => {
        const lookupKey = toLatinDigits(r.rawId).trim().toLowerCase()
        const existing = lookupKey ? existingById.get(lookupKey) : null

        if (existing) {
          const clsLatin = r.class ? toLatinDigits(r.class).trim() : ''
          const finalClass = (clsLatin && clsLatin === existing.class) ? existing.class : (r.class || existing.class || '12A')
          const existingHistory = Array.isArray(existing.classHistory) ? existing.classHistory : []
          const classChanged = existing.class && finalClass && existing.class !== finalClass
          const todayStr = new Date().toISOString().split('T')[0]
          return {
            id: existing.id,
            studentId: existing.id,
            docId: existing.docId || '',
            _isUpdate: true,
            _existingDocId: existing.docId || '',
            name: r.name || existing.name,
            gender: r.gender || existing.gender || 'M',
            class: finalClass,
            className: finalClass,
            previousClass: classChanged ? existing.class : (existing.previousClass || ''),
            classHistory: classChanged
              ? [{ from: existing.class, to: finalClass, type: 'transfer', changedAt: todayStr, reason: 'នាំចូលពី Excel' }, ...existingHistory]
              : existingHistory,
            dob: r.dob || existing.dob || '',
            pobVillage: r.pobVillage || existing.pobVillage || '',
            pobCommune: r.pobCommune || existing.pobCommune || '',
            pobDistrict: r.pobDistrict || existing.pobDistrict || '',
            pobProvince: r.pobProvince || existing.pobProvince || '',
            phone: r.phone || existing.phone || '',
            fatherName: r.fatherName || existing.fatherName || '',
            fatherJob: r.fatherJob || existing.fatherJob || '',
            fatherPhone: r.fatherPhone || existing.fatherPhone || '',
            motherName: r.motherName || existing.motherName || '',
            motherJob: r.motherJob || existing.motherJob || '',
            motherPhone: r.motherPhone || existing.motherPhone || '',
            village: r.village || existing.village || '',
            commune: r.commune || existing.commune || '',
            district: r.district || existing.district || '',
            province: r.province || existing.province || '',
            status: r.status || existing.status || 'active'
          }
        }

        const newId = generatedIds[newIdx++]
        const cls = r.class || '12A'
        return {
          ...r,
          id: newId,
          studentId: newId,
          _isUpdate: false,
          gender: r.gender || 'M',
          class: cls,
          className: cls,
          status: r.status || 'active'
        }
      })

      setImportModal({
        open: true,
        fileName: file.name,
        parsedData: finalRows,
        isUploaded: true
      })
    } catch (err) {
      console.error('File parsing error:', err)
      showToast('មានបញ្ហាក្នុងការអានឯកសារ Excel!')
    } finally {
      setIsImportReading(false)
      if (e.target) e.target.value = ''
    }
  }

  const handleLoadDemoExcel = () => {
    const demoRows = [
      { name: 'សិស្សគំរូ ក', gender: 'F', class: '12A', dob: '2005-06-18', pobVillage: 'ភូមិកំណើត ក', pobCommune: 'ឃុំកំណើត ក', pobDistrict: 'ស្រុកកំណើត ក', pobProvince: 'តាកែវ', phone: '012 000 001', fatherName: 'ឈ្មោះឪពុក ក', fatherJob: 'កសិករ', fatherPhone: '012 000 002', motherName: 'ឈ្មោះម្តាយ ក', motherJob: 'មេផ្ទះ', motherPhone: '012 000 003', village: 'ភូមិក', commune: 'ឃុំក', district: 'ស្រុកក', province: 'តាកែវ', status: 'active' },
      { name: 'សិស្សគំរូ ខ', gender: 'M', class: '11B', dob: '2006-09-22', pobVillage: 'ភូមិកំណើត ខ', pobCommune: 'ឃុំកំណើត ខ', pobDistrict: 'ស្រុកកំណើត ខ', pobProvince: 'តាកែវ', phone: '097 000 001', fatherName: 'ឈ្មោះឪពុក ខ', fatherJob: 'លក់ដូរ', fatherPhone: '097 000 002', motherName: 'ឈ្មោះម្តាយ ខ', motherJob: 'លក់ដូរ', motherPhone: '097 000 003', village: 'ភូមិខ', commune: 'ឃុំខ', district: 'ស្រុកខ', province: 'តាកែវ', status: 'active' },
      { name: 'សិស្សគំរូ គ', gender: 'F', class: '10A', dob: '2007-04-12', pobVillage: 'ភូមិកំណើត គ', pobCommune: 'ឃុំកំណើត គ', pobDistrict: 'ស្រុកកំណើត គ', pobProvince: 'តាកែវ', phone: '088 000 001', fatherName: 'ឈ្មោះឪពុក គ', fatherJob: 'មន្ត្រីរាជការ', fatherPhone: '088 000 002', motherName: 'ឈ្មោះម្តាយ គ', motherJob: 'គ្រូបង្រៀន', motherPhone: '088 000 003', village: 'ភូមិគ', commune: 'ឃុំគ', district: 'ស្រុកគ', province: 'តាកែវ', status: 'active' },
    ]
    const generatedIds = generateBatchStudentIds(students, demoRows.length)
    const finalDemo = demoRows.map((r, idx) => ({
      ...r,
      id: generatedIds[idx],
      studentId: generatedIds[idx],
      _isUpdate: false,
      className: r.class
    }))

    setImportModal({
      open: true,
      fileName: 'បញ្ជីសិស្ស_គំរូសាកល្បង.xlsx',
      parsedData: finalDemo,
      isUploaded: true
    })
  }

  const handleConfirmImport = async () => {
    if (importModal.parsedData.length === 0 || isImportSaving) return

    setIsImportSaving(true)
    try {
      const newCount = importModal.parsedData.filter(item => !item._isUpdate).length
      const generatedIds = generateBatchStudentIds(students, newCount)
      let newIdx = 0

      const payloadStudents = importModal.parsedData.map((item) => {
        const cls = item.class || item.className || '12A'
        if (item._isUpdate) {
          return {
            ...item,
            id: item.id,
            studentId: item.studentId || item.id,
            class: cls,
            className: cls
          }
        }
        const finalId = generatedIds[newIdx++]
        return {
          ...item,
          id: finalId,
          studentId: finalId,
          class: cls,
          className: cls
        }
      })

      // Sync to Cloud Firebase & cache
      await api('students.import', { students: payloadStudents })

      const updateMap = new Map()
      const brandNew = []
      payloadStudents.forEach(item => {
        const clean = { ...item }
        const wasUpdate = Boolean(clean._isUpdate)
        delete clean._isUpdate
        delete clean._existingDocId
        delete clean.rawId
        if (wasUpdate) {
          updateMap.set(String(clean.id).toLowerCase().trim(), clean)
        } else {
          brandNew.push(clean)
        }
      })

      const mergedExisting = students.map(s => {
        const key = String(s.id || '').toLowerCase().trim()
        return updateMap.has(key) ? { ...s, ...updateMap.get(key) } : s
      })
      setStudents([...mergedExisting, ...brandNew])

      if (updateMap.size > 0 && brandNew.length > 0) {
        showToast(`បាន Update សិស្សចាស់ ${updateMap.size} នាក់ និងបន្ថែមសិស្សថ្មី ${brandNew.length} នាក់ដោយជោគជ័យ!`)
      } else if (updateMap.size > 0) {
        showToast(`បាន Update ទិន្នន័យសិស្សចាស់ចំនួន ${updateMap.size} នាក់ដោយជោគជ័យ (រក្សាទុក Data ចាស់ដដែល)!`)
      } else {
        showToast(`បាននាំចូលសិស្សថ្មីចំនួន ${brandNew.length} នាក់ដោយជោគជ័យ!`)
      }
      setImportModal({ open: false, parsedData: [], isUploaded: false, fileName: '' })
    } catch (err) {
      console.error('Firebase import error:', err)
      showToast('មានបញ្ហាក្នុងការរក្សាទុកទិន្នន័យសិស្ស')
    } finally {
      setIsImportSaving(false)
    }
  }

  // ── 1. Export (Excel, Word, PDF) ──
  const handleExport = async (type, selectedOnly = false) => {
    setExportOpen(false)
    const dataToExport = selectedOnly && selectedStudentIds.length > 0
      ? students.filter(s => selectedStudentIds.includes(s.id))
      : filteredStudents

    if (!dataToExport || dataToExport.length === 0) {
      showToast('មិនមានទិន្នន័យសម្រាប់ទាញយកទេ')
      return
    }

    const exportParams = {
      students: dataToExport,
      filterClass: filterClass,
      schoolName: getCachedSchoolName()
    }

    try {
      if (type === 'Excel') {
        await exportStudentsExcel(exportParams)
        showToast(`បានទាញយកបញ្ជីសិស្ស (${dataToExport.length} នាក់) ជាឯកសារ Excel ដោយជោគជ័យ`)
      } else if (type === 'Word') {
        exportStudentsWord(exportParams)
        showToast(`បានទាញយកបញ្ជីសិស្ស (${dataToExport.length} នាក់) ជាឯកសារ Word (.doc) ដោយជោគជ័យ`)
      } else {
        exportStudentsPdf(exportParams)
        showToast(`បានបើកផ្ទាំងបោះពុម្ពបញ្ជីសិស្ស (${dataToExport.length} នាក់) សម្រាប់ Save as PDF`)
      }
    } catch (err) {
      console.error('Export error:', err)
      showToast('មានបញ្ហាក្នុងការទាញយកឯកសារ')
    }
  }

  const handleExportExcel = (selectedOnly = false) => {
    handleExport('Excel', selectedOnly)
  }

  // ── 2. Download Excel Templates (Current Students for Update OR Blank Template) ──
  const handleDownloadUpdateTemplate = async () => {
    setExportOpen(false)
    const list = filteredStudents.length > 0 ? filteredStudents : students
    if (!list || list.length === 0) {
      showToast('មិនមានទិន្នន័យសិស្សសម្រាប់ទាញយកទេ')
      return
    }
    try {
      await exportStudentsUpdateTemplateExcel({
        students: list,
        filterClass,
        blankTemplate: false
      })
      showToast(`បានទាញយកបញ្ជីសិស្ស (${list.length} នាក់) សម្រាប់បំពេញ Update រួចរាល់`)
    } catch (err) {
      console.error('Template export error:', err)
      showToast('មានបញ្ហាក្នុងការទាញយកឯកសារ Excel')
    }
  }

  const handleDownloadTemplate = async () => {
    try {
      await exportStudentsUpdateTemplateExcel({ blankTemplate: true })
      showToast('បានទាញយកឯកសារគំរូ (.xlsx) ដោយជោគជ័យ (អត្តលេខទុកទទេ)')
    } catch (err) {
      console.error('Blank template export error:', err)
      showToast('មានបញ្ហាក្នុងការទាញយកឯកសារគំរូ')
    }
  }

  // ── 4. Batch Selection Handlers ──
  const handleToggleSelectAll = () => {
    const pageIds = paginatedData.map(s => s.id)
    const allSelected = pageIds.every(id => selectedStudentIds.includes(id))
    if (allSelected) {
      setSelectedStudentIds(selectedStudentIds.filter(id => !pageIds.includes(id)))
    } else {
      const merged = Array.from(new Set([...selectedStudentIds, ...pageIds]))
      setSelectedStudentIds(merged)
    }
  }

  const handleToggleSelectStudent = (id) => {
    if (selectedStudentIds.includes(id)) {
      setSelectedStudentIds(selectedStudentIds.filter(item => item !== id))
    } else {
      setSelectedStudentIds([...selectedStudentIds, id])
    }
  }

  const handleBatchChangeStatus = async (newStatus) => {
    if (selectedStudentIds.length === 0) return
    const updated = students.map(s => selectedStudentIds.includes(s.id) ? { ...s, status: newStatus } : s)
    setStudents(updated)
    const statusLabel = newStatus === 'active' ? 'កំពុងសិក្សា' : newStatus === 'suspended' ? 'ផ្អាកការសិក្សា' : 'ប្តូរសាលា'
    showToast(`បានប្តូរស្ថានភាពសិស្ស ${selectedStudentIds.length} នាក់ ទៅ "${statusLabel}"`)

    // Sync to Cloud Firebase & cache
    try {
      const changed = updated.filter(s => selectedStudentIds.includes(s.id))
      await api('students.import', { students: changed })
    } catch (err) {
      console.error('Batch status update error:', err)
    }
  }

  const handleConfirmBatchDelete = async () => {
    const idsToDelete = [...selectedStudentIds]
    setStudents(students.filter(s => !idsToDelete.includes(s.id)))
    showToast(`បានលុបសិស្សចំនួន ${idsToDelete.length} នាក់ចេញពីប្រព័ន្ធ`)
    setSelectedStudentIds([])
    setBatchDeleteModal(false)

    // Sync to Cloud Firebase & cache
    try {
      await api('students.deleteMultiple', { studentIds: idsToDelete })
    } catch (err) {
      console.error('Firebase batch delete error:', err)
    }
  }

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

      {/* ── Top Stats Cards (4 Cards) ── */}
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

        {/* Active Students */}
        <div className="bg-white rounded-[24px] p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-emerald-100 flex flex-col justify-center relative overflow-hidden group hover:-translate-y-1 transition-transform">
          <div className="absolute -right-4 -top-4 w-24 h-24 bg-emerald-500/5 rounded-full transition-transform group-hover:scale-150 duration-500" />
          <div className="flex items-center gap-3 mb-4 relative z-10">
            <div className="w-10 h-10 rounded-full bg-emerald-50 text-emerald-500 flex items-center justify-center">
              <CheckCircle2 size={20} strokeWidth={2.5} />
            </div>
            <div className="text-[14px] font-bold text-slate-500">កំពុងសិក្សា</div>
          </div>
          <div className="text-3xl font-black text-emerald-500 relative z-10">{activeStudents}</div>
          <div className="text-[12px] font-medium text-slate-400 mt-1 relative z-10">នាក់</div>
        </div>

        {/* Inactive / Suspended / Transferred */}
        <div className="bg-white rounded-[24px] p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-amber-100 flex flex-col justify-center relative overflow-hidden group hover:-translate-y-1 transition-transform">
          <div className="absolute -right-4 -top-4 w-24 h-24 bg-amber-500/5 rounded-full transition-transform group-hover:scale-150 duration-500" />
          <div className="flex items-center gap-3 mb-4 relative z-10">
            <div className="w-10 h-10 rounded-full bg-amber-50 text-amber-500 flex items-center justify-center">
              <AlertTriangle size={20} strokeWidth={2.5} />
            </div>
            <div className="text-[14px] font-bold text-slate-500">ផ្អាក / ប្តូរសាលា</div>
          </div>
          <div className="text-3xl font-black text-amber-500 relative z-10">{inactiveStudents}</div>
          <div className="text-[12px] font-medium text-slate-400 mt-1 relative z-10">នាក់</div>
        </div>

        {/* Female Students */}
        <div className="bg-white rounded-[24px] p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-indigo-100 flex flex-col justify-center relative overflow-hidden group hover:-translate-y-1 transition-transform">
          <div className="absolute -right-4 -top-4 w-24 h-24 bg-indigo-500/5 rounded-full transition-transform group-hover:scale-150 duration-500" />
          <div className="flex items-center gap-3 mb-4 relative z-10">
            <div className="w-10 h-10 rounded-full bg-indigo-50 text-indigo-500 flex items-center justify-center">
              <Users size={20} strokeWidth={2.5} />
            </div>
            <div className="text-[14px] font-bold text-slate-500">សិស្សស្រី</div>
          </div>
          <div className="text-3xl font-black text-indigo-600 relative z-10">{femaleStudents}</div>
          <div className="text-[12px] font-medium text-slate-400 mt-1 relative z-10">
            ស្មើ {totalStudents > 0 ? Math.round((femaleStudents / totalStudents) * 100) : 0}% នៃសរុប
          </div>
        </div>
      </div>

      {/* ── Main Container ── */}
      <div className="bg-white rounded-2xl border border-slate-200/60 shadow-sm overflow-hidden flex flex-col relative">

        {/* ── Premium Toolbar & Filters ── */}
        <div className="p-5 border-b border-slate-100 bg-slate-50/30 flex flex-col gap-4">
          <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 w-full">

            {/* Search Input */}
            <div className="relative w-full sm:w-[280px] xl:w-[320px] group">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
              <input
                type="text"
                placeholder="ស្វែងរកលេខកូដ, ឈ្មោះ, ឬលេខទូរស័ព្ទ..."
                className="w-full bg-white border border-slate-200 text-slate-800 py-2.5 pl-9 pr-4 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-100 transition-all placeholder:text-slate-400 shadow-sm"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value)
                  setCurrentPage(1)
                }}
              />
            </div>

            {/* Action Buttons: Export, Import Excel & Add Student */}
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full lg:w-auto">
              {/* Live Sync / Refresh from Firebase */}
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

              {/* Export Dropdown */}
              <div className="relative w-full sm:w-auto" ref={exportRef}>
                <button
                  type="button"
                  onClick={() => setExportOpen(!exportOpen)}
                  className="flex items-center justify-center gap-2 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white py-2.5 px-5 rounded-xl font-bold text-[13px] transition-all shadow-sm hover:shadow-md hover:-translate-y-0.5 w-full sm:w-auto cursor-pointer"
                  title="នាំចេញបញ្ជីសិស្សជា PDF, Excel ឬ Word"
                >
                  <Download size={15} strokeWidth={2.5} />
                  <span>នាំចេញ (Export)</span>
                  <ChevronDown size={15} strokeWidth={2.5} className={`transition-transform duration-300 ml-0.5 ${exportOpen ? 'rotate-180' : ''}`} />
                </button>
                {exportOpen && (
                  <div className="absolute right-0 mt-2 w-64 bg-white border border-slate-100 rounded-xl shadow-[0_10px_40px_-10px_rgba(0,0,0,0.15)] z-50 overflow-hidden py-2">
                    <button
                      type="button"
                      onClick={() => handleExport('PDF', false)}
                      className="flex items-center gap-3 w-full px-5 py-3 text-left text-[13px] font-bold text-slate-700 hover:bg-slate-50 transition-colors hover:text-indigo-600 group cursor-pointer"
                    >
                      <FileText size={16} className="text-rose-500 group-hover:scale-110 transition-transform" />
                      <span>Export as PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport('Excel', false)}
                      className="flex items-center gap-3 w-full px-5 py-3 text-left text-[13px] font-bold text-slate-700 hover:bg-slate-50 transition-colors hover:text-indigo-600 group cursor-pointer"
                    >
                      <FileCode size={16} className="text-emerald-500 group-hover:scale-110 transition-transform" />
                      <span>Export as Excel</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDownloadUpdateTemplate}
                      className="flex items-center gap-3 w-full px-5 py-3 text-left text-[13px] font-bold text-emerald-700 bg-emerald-50/50 hover:bg-emerald-50 transition-colors group cursor-pointer border-y border-emerald-100/60"
                    >
                      <FileSpreadsheet size={16} className="text-emerald-600 group-hover:scale-110 transition-transform shrink-0" />
                      <span>Excel សម្រាប់ Update ទិន្នន័យ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport('Word', false)}
                      className="flex items-center gap-3 w-full px-5 py-3 text-left text-[13px] font-bold text-slate-700 hover:bg-slate-50 transition-colors hover:text-indigo-600 group cursor-pointer"
                    >
                      <FileImage size={16} className="text-blue-500 group-hover:scale-110 transition-transform" />
                      <span>Export as Word</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Import Excel Button */}
              <button
                type="button"
                onClick={() => setImportModal({ open: true, parsedData: [], isUploaded: false, fileName: '' })}
                className="flex items-center justify-center gap-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/80 py-2.5 px-3.5 rounded-xl font-bold text-[13px] transition-all shadow-xs hover:shadow hover:-translate-y-0.5 w-full sm:w-auto"
              >
                <FileSpreadsheet size={15} strokeWidth={2.2} className="text-emerald-600" />
                <span>នាំចូលពី Excel</span>
              </button>

              {/* Add Student Button */}
              <button
                type="button"
                onClick={handleOpenAdd}
                className="flex items-center justify-center gap-2 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white py-2.5 px-4.5 rounded-xl font-bold text-[13px] transition-all shadow-sm hover:shadow-md hover:-translate-y-0.5 w-full sm:w-auto"
              >
                <Plus size={16} strokeWidth={2.5} />
                <span>បន្ថែមសិស្សថ្មី</span>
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
              options={statusOptions}
              value={filterStatus}
              onChange={(val) => { setFilterStatus(val); setCurrentPage(1) }}
              placeholder="ជ្រើសរើសស្ថានភាព"
            />
          </div>
        </div>

        {/* ── Table Area ── */}
        <div className="w-full overflow-x-auto custom-scrollbar relative min-h-[400px]">
          <table className="w-full text-left border-collapse min-w-[1000px]">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/60">
                {/* Batch Master Checkbox */}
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
                <th className="py-3.5 px-4 text-[11px] font-bold text-slate-400 tracking-wider min-w-[165px]">ឈ្មោះសិស្ស</th>
                <th className="py-3.5 px-3 text-[11px] font-bold text-slate-400 tracking-wider w-16 text-center">ភេទ</th>
                <th className="py-3.5 px-3 text-[11px] font-bold text-slate-400 tracking-wider w-18 text-center">ថ្នាក់</th>
                <th className="py-3.5 px-4 text-[11px] font-bold text-slate-400 tracking-wider min-w-[115px]">ថ្ងៃខែឆ្នាំកំណើត</th>
                <th className="py-3.5 px-4 text-[11px] font-bold text-slate-400 tracking-wider min-w-[130px]">ឪពុក</th>
                <th className="py-3.5 px-4 text-[11px] font-bold text-slate-400 tracking-wider min-w-[130px]">ម្តាយ</th>
                <th className="py-3.5 px-4 text-[11px] font-bold text-slate-400 tracking-wider min-w-[125px]">លេខទូរស័ព្ទ</th>
                <th className="py-3.5 px-4 text-[11px] font-bold text-slate-400 tracking-wider text-center min-w-[115px]">ស្ថានភាព</th>
                <th className="py-3.5 px-4 text-[11px] font-bold text-slate-400 tracking-wider text-center min-w-[110px]">សកម្មភាព</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-50">
              {paginatedData.map((student) => {
                const isSelected = selectedStudentIds.includes(student.id)
                const displayPhone = student.phone || student.fatherPhone || student.motherPhone
                const phoneOwner = !student.phone
                  ? (student.fatherPhone ? 'ឪពុក' : student.motherPhone ? 'ម្តាយ' : '')
                  : ''
                return (
                  <tr
                    key={student.id}
                    className={`transition-colors group ${isSelected ? 'bg-indigo-50/50' : 'hover:bg-slate-50/80'}`}
                  >
                    {/* Row Checkbox */}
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
                          {student.name.charAt(0)}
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

                    {/* Class */}
                    <td className="py-3.5 px-3 text-center">
                      <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-bold text-[12px]">
                        {student.class}
                      </span>
                    </td>

                    {/* DOB */}
                    <td className="py-3.5 px-4 text-[12px] font-medium text-slate-500 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <Calendar size={13} className="text-slate-400" />
                        <span>{student.dob || '—'}</span>
                      </div>
                    </td>

                    {/* Father Name */}
                    <td className="py-3.5 px-4 text-[12.5px] font-semibold text-slate-700">
                      {student.fatherName || '—'}
                    </td>

                    {/* Mother Name */}
                    <td className="py-3.5 px-4 text-[12.5px] font-semibold text-slate-700">
                      {student.motherName || '—'}
                    </td>

                    {/* Phone */}
                    <td className="py-3.5 px-4 text-[12px] font-medium text-slate-600 whitespace-nowrap">
                      {displayPhone ? (
                        <a href={`tel:${displayPhone}`} className="inline-flex items-center gap-1.5 hover:text-indigo-600">
                          <Phone size={12} className="text-slate-400 shrink-0" />
                          <span>{displayPhone}</span>
                          {phoneOwner && (
                            <span className="text-[10px] font-bold text-slate-400">({phoneOwner})</span>
                          )}
                        </a>
                      ) : '—'}
                    </td>

                    {/* Status */}
                    <td className="py-3.5 px-4 text-center">
                      {getStatusBadge(student.status)}
                    </td>

                    {/* Actions */}
                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {/* View Student Profile Modal */}
                        <button
                          type="button"
                          onClick={() => setProfileModal({ open: true, student })}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 border border-transparent hover:border-indigo-100 transition-all"
                          title="មើលព័ត៌មានលម្អិតសិស្ស"
                        >
                          <Eye size={14} />
                        </button>

                        {/* Edit */}
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(student)}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 border border-transparent hover:border-indigo-100 transition-all"
                          title="កែប្រែ"
                        >
                          <Edit size={14} />
                        </button>

                        {/* Delete */}
                        <button
                          type="button"
                          onClick={() => setDeleteModal({ open: true, student })}
                          className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-100 transition-all"
                          title="លុប"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
              {filteredStudents.length === 0 && (
                <tr>
                  <td colSpan="11" className="py-24 text-center">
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

        {/* ── 5. Smart Modern Pagination & Rows Per Page ── */}
        <div className="p-4 sm:p-5 border-t border-slate-100 bg-white flex flex-col md:flex-row items-center justify-between gap-4 rounded-b-2xl">
          {/* Left stats & items per page */}
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 sm:gap-4 w-full md:w-auto">
            <span className="text-[12px] font-medium text-slate-500  px-2.5 py-1 ">
              បង្ហាញ <strong className="text-slate-800">{filteredStudents.length === 0 ? 0 : (currentPage - 1) * itemsPerPage + 1}–{Math.min(currentPage * itemsPerPage, filteredStudents.length)}</strong> នៃ <strong className="text-indigo-600">{filteredStudents.length}</strong> សិស្ស
            </span>

            {/* Rows Per Page Selector */}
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

            {/* Quick jump to page */}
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

          {/* Right: Page Buttons */}
          <div className="flex items-center gap-1 sm:gap-1.5">
            {/* First Page */}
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

            {/* Prev Page */}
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

            {/* Mobile compact indicator */}
            <div className="flex sm:hidden items-center px-3 py-1 bg-slate-50 border border-slate-200 rounded-lg text-[12px] font-bold text-slate-700">
              {currentPage} / {totalPages}
            </div>

            {/* Desktop Smart Numbers with Ellipsis */}
            <div className="hidden sm:flex items-center gap-1">
              {getPaginationRange(currentPage, totalPages).map((item, idx) => {
                if (item === '...') {
                  return (
                    <span
                      key={`dots-${idx}`}
                      className="w-8 h-8 flex items-center justify-center text-slate-400 font-bold select-none text-[13px]"
                    >
                      ...
                    </span>
                  )
                }
                const pageNum = Number(item)
                const isActive = currentPage === pageNum
                return (
                  <button
                    key={pageNum}
                    onClick={() => setCurrentPage(pageNum)}
                    className={`min-w-8 h-8 px-2 rounded-lg font-bold text-[13px] flex items-center justify-center transition-all cursor-pointer ${
                      isActive
                        ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-200 border border-indigo-600'
                        : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 shadow-2xs'
                    }`}
                  >
                    {pageNum}
                  </button>
                )
              })}
            </div>

            {/* Next Page */}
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

            {/* Last Page */}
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

      {/* ── Modal 1: Add / Edit Student Modal ── */}
      {addEditModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-slate-100 overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  {addEditModal.mode === 'add' ? <Plus size={18} /> : <Edit size={16} />}
                </div>
                <div>
                  <h3 className="text-[15px] font-black text-slate-800">
                    {addEditModal.mode === 'add' ? 'បន្ថែមសិស្សថ្មី' : 'កែសម្រួលព័ត៌មានសិស្ស'}
                  </h3>
                  <p className="text-[11px] font-medium text-slate-400">
                    {addEditModal.mode === 'add' ? 'បំពេញព័ត៌មានលម្អិតដើម្បីបង្កើតសិស្សថ្មី' : `កែសម្រួលសិស្ស #${addEditModal.studentId}`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAddEditModal({ open: false, mode: 'add', studentId: null })}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X size={16} />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleSaveStudent} className="p-6 flex flex-col gap-4 max-h-[75vh] overflow-y-auto custom-scrollbar">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* ID (Auto Generated by System) */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-[12px] font-bold text-slate-700">លេខកូដសិស្ស (ID)</label>
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200/60 px-2 py-0.5 rounded-md">
                      <Sparkles size={11} className="text-emerald-600" />
                      <span>ស្វ័យប្រវត្តិ (Auto)</span>
                    </span>
                  </div>
                  <div className="relative">
                    <input
                      type="text"
                      readOnly
                      tabIndex={-1}
                      value={formData.id}
                      className="w-full bg-slate-100/80 border border-slate-200 text-slate-800 font-mono font-black py-2 px-3 pl-8 rounded-xl text-[13px] cursor-not-allowed select-none shadow-xs tracking-wider"
                      placeholder="S-001"
                    />
                    <Lock size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 flex items-center gap-1">
                    <CheckCircle2 size={11} className="text-emerald-500 flex-shrink-0" />
                    <span>ប្រព័ន្ធបង្កើតកូដស្វ័យប្រវត្តិ ធានាថាមិនជាន់គ្នាឡើយ</span>
                  </p>
                </div>

                {/* Name */}
                <div>
                  <label className="block text-[12px] font-bold text-slate-700 mb-1">ឈ្មោះសិស្ស *</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    className="w-full bg-white border border-slate-200 text-slate-800 py-2 px-3 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-sm"
                    placeholder="ឧ. ឈ្មោះសិស្ស"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Gender */}
                <div>
                  <label className="block text-[12px] font-bold text-slate-700 mb-1">ភេទ</label>
                  <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, gender: 'M' })}
                      className={`py-1.5 px-3 rounded-lg text-[12px] font-bold transition-all text-center ${
                        formData.gender === 'M' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      ប្រុស (M)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, gender: 'F' })}
                      className={`py-1.5 px-3 rounded-lg text-[12px] font-bold transition-all text-center ${
                        formData.gender === 'F' ? 'bg-white text-pink-600 shadow-sm' : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      ស្រី (F)
                    </button>
                  </div>
                </div>

                {/* Class */}
                <div>
                  <label className="block text-[12px] font-bold text-slate-700 mb-1">ថ្នាក់</label>
                  <select
                    value={formData.class}
                    onChange={e => setFormData({ ...formData, class: e.target.value })}
                    className="w-full bg-white border border-slate-200 text-slate-800 py-2 px-3 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-sm"
                  >
                    {classOptions.filter(c => c.id !== 'ALL').length === 0 ? (
                      <option value="">-- សូមបញ្ចូលថ្នាក់ជាមុនសិន --</option>
                    ) : (
                      classOptions.filter(c => c.id !== 'ALL').map(c => (
                        <option key={c.id} value={c.id}>{c.label}</option>
                      ))
                    )}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* DOB */}
                <div>
                  <label className="block text-[12px] font-bold text-slate-700 mb-1">ថ្ងៃខែឆ្នាំកំណើត</label>
                  <input
                    type="date"
                    value={formData.dob}
                    onChange={e => setFormData({ ...formData, dob: e.target.value })}
                    className="w-full bg-white border border-slate-200 text-slate-800 py-2 px-3 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-sm"
                  />
                </div>

                {/* Phone */}
                <div>
                  <label className="block text-[12px] font-bold text-slate-700 mb-1">លេខទូរស័ព្ទសិស្ស</label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={e => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full bg-white border border-slate-200 text-slate-800 py-2 px-3 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-sm"
                    placeholder="012 345 678"
                  />
                </div>
              </div>

              {/* Place of Birth */}
              <div className="p-3.5 rounded-2xl bg-slate-50/90 border border-slate-200/80 space-y-2.5">
                <p className="text-[12px] font-black text-slate-700 flex items-center gap-1.5">
                  <MapPin size={13} className="text-slate-500" />
                  <span>ទីកន្លែងកំណើត (POB)</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">ភូមិ</label>
                    <input
                      type="text"
                      value={formData.pobVillage}
                      onChange={e => setFormData({ ...formData, pobVillage: e.target.value })}
                      className="w-full bg-white border border-slate-200 text-slate-800 py-1.5 px-3 rounded-xl font-medium text-[12.5px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-sm"
                      placeholder="ភូមិ..."
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">ឃុំ/ សង្កាត់</label>
                    <input
                      type="text"
                      value={formData.pobCommune}
                      onChange={e => setFormData({ ...formData, pobCommune: e.target.value })}
                      className="w-full bg-white border border-slate-200 text-slate-800 py-1.5 px-3 rounded-xl font-medium text-[12.5px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-sm"
                      placeholder="ឃុំ/ សង្កាត់..."
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">ស្រុក</label>
                    <input
                      type="text"
                      value={formData.pobDistrict}
                      onChange={e => setFormData({ ...formData, pobDistrict: e.target.value })}
                      className="w-full bg-white border border-slate-200 text-slate-800 py-1.5 px-3 rounded-xl font-medium text-[12.5px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-sm"
                      placeholder="ស្រុក..."
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">ខេត្ត</label>
                    <input
                      type="text"
                      value={formData.pobProvince}
                      onChange={e => setFormData({ ...formData, pobProvince: e.target.value })}
                      className="w-full bg-white border border-slate-200 text-slate-800 py-1.5 px-3 rounded-xl font-medium text-[12.5px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-sm"
                      placeholder="ខេត្ត..."
                    />
                  </div>
                </div>
              </div>

              {/* Father Info: គោត្តនាម និងនាម | មុខរបរ | លេខទូរស័ព្ទ */}
              <div className="p-3.5 rounded-2xl bg-orange-50/50 border border-orange-200/70 space-y-2.5">
                <div className="flex items-center gap-1.5 text-[12px] font-black text-slate-700">
                  <User size={14} className="text-orange-600" />
                  <span>ព័ត៌មានឪពុក</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">គោត្តនាម និងនាម</label>
                    <input
                      type="text"
                      value={formData.fatherName}
                      onChange={e => setFormData({ ...formData, fatherName: e.target.value })}
                      className="w-full bg-white border border-slate-200 text-slate-800 py-1.5 px-3 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-2xs"
                      placeholder="ឈ្មោះឪពុក"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">មុខរបរ</label>
                    <input
                      type="text"
                      value={formData.fatherJob}
                      onChange={e => setFormData({ ...formData, fatherJob: e.target.value })}
                      className="w-full bg-white border border-slate-200 text-slate-800 py-1.5 px-3 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-2xs"
                      placeholder="មុខរបរឪពុក"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">លេខទូរស័ព្ទ</label>
                    <input
                      type="text"
                      value={formData.fatherPhone}
                      onChange={e => setFormData({ ...formData, fatherPhone: e.target.value })}
                      className="w-full bg-white border border-slate-200 text-slate-800 py-1.5 px-3 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-2xs"
                      placeholder="012 345 678"
                    />
                  </div>
                </div>
              </div>

              {/* Mother Info: គោត្តនាម និងនាម | មុខរបរ | លេខទូរស័ព្ទ */}
              <div className="p-3.5 rounded-2xl bg-pink-50/40 border border-pink-200/70 space-y-2.5">
                <div className="flex items-center gap-1.5 text-[12px] font-black text-slate-700">
                  <User size={14} className="text-pink-600" />
                  <span>ព័ត៌មានម្តាយ</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">គោត្តនាម និងនាម</label>
                    <input
                      type="text"
                      value={formData.motherName}
                      onChange={e => setFormData({ ...formData, motherName: e.target.value })}
                      className="w-full bg-white border border-slate-200 text-slate-800 py-1.5 px-3 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-2xs"
                      placeholder="ឈ្មោះម្តាយ"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">មុខរបរ</label>
                    <input
                      type="text"
                      value={formData.motherJob}
                      onChange={e => setFormData({ ...formData, motherJob: e.target.value })}
                      className="w-full bg-white border border-slate-200 text-slate-800 py-1.5 px-3 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-2xs"
                      placeholder="មុខរបរម្តាយ"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">លេខទូរស័ព្ទ</label>
                    <input
                      type="text"
                      value={formData.motherPhone}
                      onChange={e => setFormData({ ...formData, motherPhone: e.target.value })}
                      className="w-full bg-white border border-slate-200 text-slate-800 py-1.5 px-3 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-2xs"
                      placeholder="012 345 678"
                    />
                  </div>
                </div>
              </div>

              {/* Current Address: Village, Commune, District, Province */}
              <div className="p-3.5 rounded-2xl bg-slate-50/90 border border-slate-200/70 space-y-2.5">
                <div className="flex items-center gap-1.5 text-[12px] font-bold text-slate-700">
                  <MapPin size={14} className="text-indigo-500" />
                  <span>ទីលំនៅបច្ចុប្បន្ន</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ភូមិ</label>
                    <input
                      type="text"
                      value={formData.village}
                      onChange={e => setFormData({ ...formData, village: e.target.value })}
                      className="w-full bg-white border border-slate-200 text-slate-800 py-1.5 px-3 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-2xs"
                      placeholder="ឈ្មោះភូមិ"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ឃុំ / សង្កាត់</label>
                    <input
                      type="text"
                      value={formData.commune}
                      onChange={e => setFormData({ ...formData, commune: e.target.value })}
                      className="w-full bg-white border border-slate-200 text-slate-800 py-1.5 px-3 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-2xs"
                      placeholder="ឈ្មោះឃុំ/សង្កាត់"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ស្រុក / ខណ្ឌ</label>
                    <input
                      type="text"
                      value={formData.district}
                      onChange={e => setFormData({ ...formData, district: e.target.value })}
                      className="w-full bg-white border border-slate-200 text-slate-800 py-1.5 px-3 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-2xs"
                      placeholder="ឈ្មោះស្រុក/ខណ្ឌ"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-500 mb-1">ខេត្ត / រាជធានី</label>
                    <input
                      type="text"
                      value={formData.province}
                      onChange={e => setFormData({ ...formData, province: e.target.value })}
                      className="w-full bg-white border border-slate-200 text-slate-800 py-1.5 px-3 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-2xs"
                      placeholder="ឈ្មោះខេត្ត/រាជធានី"
                    />
                  </div>
                </div>
              </div>

              {/* Status */}
              <div>
                <label className="block text-[12px] font-bold text-slate-700 mb-1">ស្ថានភាពសិក្សា</label>
                <select
                  value={formData.status}
                  onChange={e => setFormData({ ...formData, status: e.target.value })}
                  className="w-full bg-white border border-slate-200 text-slate-800 py-2 px-3 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100 transition-all shadow-sm"
                >
                  <option value="active">កំពុងសិក្សា (Active)</option>
                  <option value="suspended">ផ្អាកការសិក្សា (Suspended)</option>
                  <option value="transferred">ប្តូរសាលា (Transferred)</option>
                  <option value="dropped">ឈប់រៀន (Dropped)</option>
                </select>
              </div>

              {/* Footer */}
              <div className="flex items-center justify-end gap-3 mt-4 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setAddEditModal({ open: false, mode: 'add', studentId: null })}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-[13px] font-bold transition-all"
                >
                  បោះបង់
                </button>
                <button
                  type="submit"
                  disabled={!formData.name.trim() || !formData.id.trim()}
                  className={`px-5 py-2.5 rounded-xl text-white text-[13px] font-bold shadow-md transition-all flex items-center gap-2 ${
                    !formData.name.trim() || !formData.id.trim()
                      ? 'bg-slate-300 text-slate-500 cursor-not-allowed shadow-none'
                      : 'bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 hover:shadow-lg'
                  }`}
                >
                  <Save size={15} />
                  <span>រក្សាទុក</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Modal 2: Delete Student Modal ── */}
      {deleteModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-100 overflow-hidden p-6 animate-in zoom-in-95 duration-200">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
              <Trash2 size={24} />
            </div>
            <h3 className="text-[16px] font-black text-slate-800">
              បញ្ជាក់ការលុបសិស្ស
            </h3>
            <p className="text-[13px] text-slate-500 mt-2 leading-relaxed">
              តើអ្នកពិតជាចង់លុបសិស្ស <span className="font-bold text-slate-800">"{deleteModal.student?.name}"</span> (ID: <span className="font-mono text-slate-700 font-bold">{deleteModal.student?.id}</span>) ចេញពីប្រព័ន្ធមែនទេ? សកម្មភាពនេះមិនអាចត្រឡប់វិញបានទេ។
            </p>

            <div className="flex items-center justify-end gap-3 mt-6">
              <button
                type="button"
                onClick={() => setDeleteModal({ open: false, student: null })}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-[13px] font-bold transition-all"
              >
                បោះបង់
              </button>
              <button
                type="button"
                onClick={handleExecuteDelete}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[13px] font-bold shadow-md hover:shadow-lg transition-all flex items-center gap-2"
              >
                <Trash2 size={15} />
                <span>យល់ព្រមលុប</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal 3: Excel Import Modal ── */}
      {importModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-2xl w-full shadow-2xl border border-slate-100 overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100">
                  <FileSpreadsheet size={18} />
                </div>
                <div>
                  <h3 className="text-[15px] font-black text-slate-800">នាំចូលទិន្នន័យសិស្សពី Excel</h3>
                  <p className="text-[11px] font-medium text-slate-400">គាំទ្រឯកសារប្រភេទ .xlsx, .xls ឬ .csv</p>
                </div>
              </div>
              <button
                type="button"
                disabled={isImportSaving}
                onClick={() => !isImportSaving && setImportModal({ open: false, parsedData: [], isUploaded: false, fileName: '' })}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 flex flex-col gap-5 max-h-[75vh] overflow-y-auto custom-scrollbar">

              {/* Step 1: Download Sample Template or Current Data Card */}
              <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 flex flex-col gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-indigo-600 flex-shrink-0 shadow-xs">
                    <Download size={15} />
                  </div>
                  <div className="flex-1">
                    <p className="text-[13px] font-bold text-slate-700">ជំហានទី ១៖ ទាញយកឯកសារ Excel (.xlsx)</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      សម្រាប់ Update សិស្សចាស់ សូមទាញយក <strong>បញ្ជីសិស្សបច្ចុប្បន្ន</strong> (រក្សាអត្តលេខដដែល) រួចបំពេញ ទីកន្លែងកំណើត, ឪពុក (ឈ្មោះ/មុខរបរ/លេខទូរស័ព្ទ), ម្តាយ (ឈ្មោះ/មុខរបរ/លេខទូរស័ព្ទ), ទីលំនៅបច្ចុប្បន្ន ហើយ Upload ចូលវិញ។
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 pl-11">
                  <button
                    type="button"
                    onClick={handleDownloadUpdateTemplate}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-bold shadow-xs transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5"
                  >
                    <Download size={13} />
                    <span>ទាញយកបញ្ជីសិស្សបច្ចុប្បន្ន (.xlsx)</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    className="px-3.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 hover:text-indigo-600 hover:border-indigo-200 text-[12px] font-bold shadow-xs transition-all whitespace-nowrap cursor-pointer"
                  >
                    គំរូទទេសម្រាប់សិស្សថ្មី (.xlsx)
                  </button>
                </div>
              </div>

              {/* Step 2: Upload Dropzone */}
              <div>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleSelectExcelFile}
                  accept=".xlsx, .xls, .csv, text/csv, application/vnd.ms-excel"
                  className="hidden"
                />

                <div
                  onClick={() => !isImportReading && !isImportSaving && fileInputRef.current?.click()}
                  className={`border-2 border-dashed ${
                    isImportReading
                      ? 'border-indigo-300 bg-indigo-50/40 cursor-wait'
                      : 'border-slate-200 hover:border-indigo-400 bg-slate-50/50 hover:bg-indigo-50/30 cursor-pointer'
                  } rounded-2xl p-6 flex flex-col items-center justify-center text-center transition-all group`}
                >
                  <div className="w-12 h-12 rounded-2xl bg-indigo-50 group-hover:bg-indigo-100 text-indigo-600 flex items-center justify-center mb-3 transition-colors">
                    {isImportReading ? (
                      <Loader2 size={24} className="animate-spin text-indigo-600" />
                    ) : (
                      <Upload size={22} />
                    )}
                  </div>
                  <p className="text-[14px] font-bold text-slate-700 group-hover:text-indigo-600 transition-colors">
                    {isImportReading
                      ? 'កំពុងដំណើរការអានទិន្នន័យពី Excel... សូមរង់ចាំ'
                      : importModal.fileName
                      ? importModal.fileName
                      : 'ចុចដើម្បីជ្រើសរើសឯកសារ ឬអូសទម្លាក់ទីនេះ'}
                  </p>
                  <p className="text-[12px] text-slate-400 mt-1">
                    ឯកសារ CSV ឬ Excel (.csv, .xlsx, .xls)
                  </p>
                </div>

                {/* Quick Demo Button */}
                <div className="mt-2 flex items-center justify-end">
                  <button
                    type="button"
                    onClick={handleLoadDemoExcel}
                    className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 underline underline-offset-2 flex items-center gap-1 cursor-pointer"
                  >
                    <span>ចុចទីនេះដើម្បីសាកល្បងផ្ទុកទិន្នន័យគំរូ 3 នាក់ភ្លាមៗ</span>
                    <ArrowRight size={11} />
                  </button>
                </div>
              </div>

              {/* Step 3: Preview Parsed Data */}
              {importModal.isUploaded && importModal.parsedData.length > 0 && (() => {
                const updateCount = importModal.parsedData.filter(r => r._isUpdate).length
                const newCount = importModal.parsedData.length - updateCount
                return (
                <div className="flex flex-col gap-3 animate-in fade-in duration-200">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                      <span className="text-[13px] font-bold text-slate-700">
                        ទិន្នន័យដែលបានផ្ទៀងផ្ទាត់ ({importModal.parsedData.length} សិស្ស)
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {updateCount > 0 && (
                        <span className="text-[11px] font-bold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-full border border-amber-200">
                          Update ចាស់៖ {updateCount} នាក់
                        </span>
                      )}
                      {newCount > 0 && (
                        <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                          សិស្សថ្មី៖ {newCount} នាក់
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Smart Merge / Auto-ID Banner */}
                  <div className="bg-indigo-50/80 border border-indigo-100 rounded-xl px-3.5 py-2 text-[12px] text-indigo-800 flex items-center gap-2 shadow-2xs">
                    <Sparkles size={14} className="text-indigo-600 shrink-0" />
                    <span>
                      {updateCount > 0
                        ? <>សិស្សដែលមាន <strong>អត្តលេខ</strong> ដូចក្នុងប្រព័ន្ធ នឹងត្រូវបាន <strong>Update បន្ថែមព័ត៌មានថ្មី</strong> ដោយមិនស្ទួន និងមិនប៉ះពាល់ទិន្នន័យវត្តមានចាស់ឡើយ។</>
                        : <>ប្រព័ន្ធបាន <strong>Auto-Generate លេខកូដសិស្ស</strong> ដោយស្វ័យប្រវត្តិតាមលំដាប់ ដើម្បីធានាថាមិនមានការស្ទួនលេខកូដគ្នាឡើយ។</>
                      }
                    </span>
                  </div>

                  <div className="border border-slate-200/80 rounded-xl overflow-hidden max-h-56 overflow-y-auto custom-scrollbar">
                    <table className="w-full text-left border-collapse text-[12px]">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200/80 text-slate-500 font-bold">
                          <th className="py-2.5 px-3">អត្តលេខ</th>
                          <th className="py-2.5 px-3">ប្រភេទ</th>
                          <th className="py-2.5 px-3">ឈ្មោះ</th>
                          <th className="py-2.5 px-3">ថ្នាក់</th>
                          <th className="py-2.5 px-3">ទីកន្លែងកំណើត</th>
                          <th className="py-2.5 px-3">ឪពុក (ឈ្មោះ / មុខរបរ / ទូរស័ព្ទ)</th>
                          <th className="py-2.5 px-3">ម្តាយ (ឈ្មោះ / មុខរបរ / ទូរស័ព្ទ)</th>
                          <th className="py-2.5 px-3">ទីលំនៅបច្ចុប្បន្ន</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-700">
                        {importModal.parsedData.slice(0, 100).map((row, i) => {
                          const pobParts = [
                            row.pobVillage ? `ភូមិ${row.pobVillage}` : '',
                            row.pobCommune ? `ឃុំ${row.pobCommune}` : '',
                            row.pobDistrict ? `ស្រុក${row.pobDistrict}` : '',
                            row.pobProvince ? `ខេត្ត${row.pobProvince}` : ''
                          ].filter(Boolean)
                          const addrParts = [
                            row.village ? `ភូមិ${row.village}` : '',
                            row.commune ? `ឃុំ${row.commune}` : '',
                            row.district ? `ស្រុក${row.district}` : '',
                            row.province ? `ខេត្ត${row.province}` : ''
                          ].filter(Boolean)
                          const fatherStr = [row.fatherName, row.fatherJob, row.fatherPhone].filter(Boolean).join(' • ')
                          const motherStr = [row.motherName, row.motherJob, row.motherPhone].filter(Boolean).join(' • ')
                          return (
                            <tr key={i} className="hover:bg-slate-50/50">
                              <td className="py-2 px-3 font-mono font-bold whitespace-nowrap">
                                <span className={`px-2 py-0.5 rounded-md text-[11px] border ${
                                  row._isUpdate
                                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                                    : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                                }`}>
                                  {row.id}
                                </span>
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                <span className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full ${
                                  row._isUpdate ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700'
                                }`}>
                                  {row._isUpdate ? 'Update' : 'ថ្មី'}
                                </span>
                              </td>
                              <td className="py-2 px-3 font-bold whitespace-nowrap">{row.name}</td>
                              <td className="py-2 px-3 whitespace-nowrap">{row.class}</td>
                              <td className="py-2 px-3 text-slate-500 text-[11px]">{pobParts.join(' ') || '-'}</td>
                              <td className="py-2 px-3 text-slate-600 text-[11px]">{fatherStr || '-'}</td>
                              <td className="py-2 px-3 text-slate-600 text-[11px]">{motherStr || '-'}</td>
                              <td className="py-2 px-3 text-slate-500 text-[11px]">{addrParts.join(' ') || '-'}</td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
                )
              })()}

            </div>

            {/* Footer */}
            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={isImportSaving}
                onClick={() => !isImportSaving && setImportModal({ open: false, parsedData: [], isUploaded: false, fileName: '' })}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-[13px] font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                បោះបង់
              </button>
              <button
                type="button"
                disabled={!importModal.isUploaded || importModal.parsedData.length === 0 || isImportSaving}
                onClick={handleConfirmImport}
                className={`px-5 py-2.5 rounded-xl text-[13px] font-bold shadow-md transition-all flex items-center gap-2 ${
                  !importModal.isUploaded || importModal.parsedData.length === 0 || isImportSaving
                    ? 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white hover:shadow-lg cursor-pointer'
                }`}
              >
                {isImportSaving ? (
                  <>
                    <Loader2 size={16} className="animate-spin" />
                    <span>កំពុងនាំចូល...</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={16} />
                    <span>បញ្ជាក់ការនាំចូល ({importModal.parsedData.length})</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 4. Batch Actions Floating Bar ── */}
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

          {/* Quick status change */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11.5px] text-slate-400 font-medium">ប្តូរស្ថានភាព:</span>
            <button
              type="button"
              onClick={() => handleBatchChangeStatus('active')}
              className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 text-[11px] font-bold border border-emerald-500/30 transition-all"
            >
              កំពុងសិក្សា
            </button>
            <button
              type="button"
              onClick={() => handleBatchChangeStatus('suspended')}
              className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-[11px] font-bold border border-rose-500/30 transition-all"
            >
              ផ្អាក
            </button>
            <button
              type="button"
              onClick={() => handleBatchChangeStatus('transferred')}
              className="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 text-[11px] font-bold border border-amber-500/30 transition-all"
            >
              ប្តូរសាលា
            </button>
            <button
              type="button"
              onClick={() => handleBatchChangeStatus('dropped')}
              className="px-2.5 py-1 rounded-lg bg-slate-500/20 hover:bg-slate-500/30 text-slate-300 text-[11px] font-bold border border-slate-500/30 transition-all"
            >
              ឈប់រៀន
            </button>
          </div>

          {/* Export Selected */}
          <button
            type="button"
            onClick={() => handleExportExcel(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[12px] font-bold border border-slate-600 transition-all"
          >
            <Download size={13} />
            <span>ទាញយក Excel</span>
          </button>

          {/* Batch Delete */}
          <button
            type="button"
            onClick={() => setBatchDeleteModal(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[12px] font-bold transition-all shadow-sm"
          >
            <Trash2 size={13} />
            <span>លុប</span>
          </button>

          {/* Clear selection */}
          <button
            type="button"
            onClick={() => setSelectedStudentIds([])}
            className="p-1 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-white transition-colors ml-1"
            title="បោះបង់ការជ្រើសរើស"
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* ── Modal 4: Batch Delete Confirmation Modal ── */}
      {batchDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-100 overflow-hidden p-6 animate-in zoom-in-95 duration-200">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
              <Trash2 size={24} />
            </div>
            <h3 className="text-[16px] font-black text-slate-800">
              បញ្ជាក់ការលុបសិស្សជាក្រុម
            </h3>
            <p className="text-[13px] text-slate-500 mt-2 leading-relaxed">
              តើអ្នកពិតជាចង់លុបសិស្សដែលបានជ្រើសរើសចំនួន <span className="font-bold text-rose-600 font-mono text-[14px]">{selectedStudentIds.length} នាក់</span> ចេញពីប្រព័ន្ធមែនទេ? សកម្មភាពនេះមិនអាចត្រឡប់វិញបានទេ។
            </p>

            <div className="flex items-center justify-end gap-3 mt-6">
              <button
                type="button"
                onClick={() => setBatchDeleteModal(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-[13px] font-bold transition-all"
              >
                បោះបង់
              </button>
              <button
                type="button"
                onClick={handleConfirmBatchDelete}
                className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[13px] font-bold shadow-md hover:shadow-lg transition-all"
              >
                លុបទាំងអស់ ({selectedStudentIds.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── 3. Modal 5: Student Profile Detail Modal ── */}
      {profileModal.open && profileModal.student && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-lg w-full shadow-2xl border border-slate-100 overflow-hidden animate-in zoom-in-95 duration-200 flex flex-col max-h-[90vh]">
            {/* Header banner */}
            <div className="relative bg-gradient-to-r from-indigo-600 via-indigo-700 to-blue-600 p-6 text-white overflow-hidden">
              <div className="absolute -right-6 -top-6 w-32 h-32 bg-white/10 rounded-full blur-xl" />
              <button
                type="button"
                onClick={() => setProfileModal({ open: false, student: null })}
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors"
              >
                <X size={16} />
              </button>

              <div className="flex items-center gap-4 relative z-10">
                <div className="w-16 h-16 rounded-2xl bg-white/20 backdrop-blur-sm border-2 border-white/40 flex items-center justify-center text-2xl font-black text-white shadow-lg">
                  {profileModal.student.name.charAt(0)}
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-[18px] font-black text-white">
                      {profileModal.student.name}
                    </h3>
                    <span className="font-mono text-[11px] font-bold bg-white/20 text-white px-2 py-0.5 rounded-md border border-white/30">
                      {profileModal.student.id}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 mt-2 flex-wrap">
                    <span className="text-[11.5px] font-bold bg-white/15 px-2.5 py-0.5 rounded-full text-indigo-100">
                      {profileModal.student.gender === 'F' ? 'ស្រី' : 'ប្រុស'} • ថ្នាក់ {profileModal.student.class}
                    </span>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                      profileModal.student.status === 'active'
                        ? 'bg-emerald-400/25 text-emerald-200 border border-emerald-400/30'
                        : profileModal.student.status === 'suspended'
                        ? 'bg-rose-400/25 text-rose-200 border border-rose-400/30'
                        : profileModal.student.status === 'dropped' || profileModal.student.status === 'dropout'
                        ? 'bg-slate-400/25 text-slate-200 border border-slate-400/30'
                        : 'bg-amber-400/25 text-amber-200 border border-amber-400/30'
                    }`}>
                      {profileModal.student.status === 'active' ? 'កំពុងសិក្សា' : profileModal.student.status === 'suspended' ? 'ផ្អាកការសិក្សា' : (profileModal.student.status === 'dropped' || profileModal.student.status === 'dropout') ? 'ឈប់រៀន' : 'ប្តូរសាលា'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="p-6 overflow-y-auto custom-scrollbar flex flex-col gap-4">
              {/* Personal & Parent Info Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 flex flex-col gap-1">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">ថ្ងៃខែឆ្នាំកំណើត</span>
                  <div className="flex items-center gap-2 text-[13px] font-bold text-slate-700 mt-0.5">
                    <Calendar size={14} className="text-indigo-500" />
                    <span>{profileModal.student.dob || 'មិនទាន់កំណត់'}</span>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100 flex flex-col gap-1">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">លេខទូរស័ព្ទសិស្ស</span>
                  <div className="flex items-center gap-2 text-[13px] font-bold text-slate-700 mt-0.5">
                    <Phone size={14} className="text-emerald-500" />
                    {profileModal.student.phone ? (
                      <a href={`tel:${profileModal.student.phone}`} className="hover:text-indigo-600 hover:underline">
                        {profileModal.student.phone}
                      </a>
                    ) : (
                      <span className="text-slate-400 font-normal">គ្មាន</span>
                    )}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-orange-50/60 border border-orange-100 flex flex-col gap-1.5">
                  <span className="text-[11px] font-bold text-orange-700 uppercase tracking-wider">ព័ត៌មានឪពុក</span>
                  <div className="flex items-center gap-2 text-[13px] font-bold text-slate-700">
                    <User size={14} className="text-orange-500 shrink-0" />
                    <span>{profileModal.student.fatherName || 'មិនទាន់កំណត់'}</span>
                  </div>
                  <div className="text-[11.5px] text-slate-500">
                    មុខរបរ៖ <strong className="text-slate-700">{profileModal.student.fatherJob || 'មិនទាន់កំណត់'}</strong>
                  </div>
                  <div className="flex items-center gap-1.5 text-[12px] font-bold text-slate-700">
                    <Phone size={12} className="text-emerald-500 shrink-0" />
                    {profileModal.student.fatherPhone ? (
                      <a href={`tel:${profileModal.student.fatherPhone}`} className="hover:text-indigo-600 hover:underline">
                        {profileModal.student.fatherPhone}
                      </a>
                    ) : (
                      <span className="text-slate-400 font-normal">គ្មាន</span>
                    )}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-pink-50/50 border border-pink-100 flex flex-col gap-1.5">
                  <span className="text-[11px] font-bold text-pink-700 uppercase tracking-wider">ព័ត៌មានម្តាយ</span>
                  <div className="flex items-center gap-2 text-[13px] font-bold text-slate-700">
                    <User size={14} className="text-pink-500 shrink-0" />
                    <span>{profileModal.student.motherName || 'មិនទាន់កំណត់'}</span>
                  </div>
                  <div className="text-[11.5px] text-slate-500">
                    មុខរបរ៖ <strong className="text-slate-700">{profileModal.student.motherJob || 'មិនទាន់កំណត់'}</strong>
                  </div>
                  <div className="flex items-center gap-1.5 text-[12px] font-bold text-slate-700">
                    <Phone size={12} className="text-emerald-500 shrink-0" />
                    {profileModal.student.motherPhone ? (
                      <a href={`tel:${profileModal.student.motherPhone}`} className="hover:text-indigo-600 hover:underline">
                        {profileModal.student.motherPhone}
                      </a>
                    ) : (
                      <span className="text-slate-400 font-normal">គ្មាន</span>
                    )}
                  </div>
                </div>

                <div className="sm:col-span-2 p-3.5 rounded-2xl bg-slate-50 border border-slate-100 flex flex-col gap-1">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">ទីកន្លែងកំណើត</span>
                  <div className="flex items-start gap-2 text-[13px] font-bold text-slate-700 mt-0.5">
                    <MapPin size={14} className="text-slate-500 mt-0.5 shrink-0" />
                    <span>
                      {(profileModal.student.pobVillage || profileModal.student.pobCommune || profileModal.student.pobDistrict || profileModal.student.pobProvince)
                        ? [
                            profileModal.student.pobVillage ? `ភូមិ ${profileModal.student.pobVillage}` : '',
                            profileModal.student.pobCommune ? `ឃុំ/សង្កាត់ ${profileModal.student.pobCommune}` : '',
                            profileModal.student.pobDistrict ? `ស្រុក ${profileModal.student.pobDistrict}` : '',
                            profileModal.student.pobProvince ? `ខេត្ត ${profileModal.student.pobProvince}` : ''
                          ].filter(Boolean).join(' ')
                        : 'មិនទាន់កំណត់'}
                    </span>
                  </div>
                </div>

                <div className="sm:col-span-2 p-3.5 rounded-2xl bg-slate-50 border border-slate-100 flex flex-col gap-1">
                  <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">ទីលំនៅបច្ចុប្បន្ន</span>
                  <div className="flex items-start gap-2 text-[13px] font-bold text-slate-700 mt-0.5">
                    <MapPin size={14} className="text-indigo-500 mt-0.5 shrink-0" />
                    <span>
                      {(profileModal.student.village || profileModal.student.commune || profileModal.student.district || profileModal.student.province)
                        ? [
                            profileModal.student.village ? `ភូមិ ${profileModal.student.village}` : '',
                            profileModal.student.commune ? `ឃុំ ${profileModal.student.commune}` : '',
                            profileModal.student.district ? `ស្រុក ${profileModal.student.district}` : '',
                            profileModal.student.province ? `ខេត្ត ${profileModal.student.province}` : ''
                          ].filter(Boolean).join(' ')
                        : 'មិនទាន់កំណត់'}
                    </span>
                  </div>
                </div>

                {Array.isArray(profileModal.student.classHistory) && profileModal.student.classHistory.length > 0 && (
                  <div className="sm:col-span-2 p-3.5 rounded-2xl bg-indigo-50/50 border border-indigo-100 flex flex-col gap-2">
                    <span className="text-[11px] font-bold text-indigo-700 uppercase tracking-wider flex items-center gap-1.5">
                      <ArrowRight size={13} className="text-indigo-600" />
                      <span>ប្រវត្តិប្តូរថ្នាក់ / ឡើងថ្នាក់ ({profileModal.student.classHistory.length})</span>
                    </span>
                    <div className="flex flex-col gap-1.5 max-h-36 overflow-y-auto custom-scrollbar pr-1">
                      {profileModal.student.classHistory.map((h, i) => (
                        <div key={i} className="bg-white rounded-xl px-3 py-2 border border-indigo-100/80 flex flex-wrap items-center justify-between gap-2 text-[12px]">
                          <div className="flex items-center gap-1.5 font-bold text-slate-700">
                            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600">{h.from || '-'}</span>
                            <ArrowRight size={12} className="text-indigo-500" />
                            <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">{h.to || '-'}</span>
                            {h.reason && <span className="text-[11px] font-medium text-slate-500">({h.reason})</span>}
                          </div>
                          <span className="text-[11px] font-medium text-slate-400">{h.changedAt || ''}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Attendance & Discipline Highlights */}
              {(() => {
                const stats = getStudentAttendanceStats(profileModal.student)
                return (
                  <div className="p-4 rounded-2xl bg-gradient-to-br from-slate-50 to-indigo-50/30 border border-indigo-100/60">
                    <div className="flex items-center justify-between mb-3">
                      <span className="text-[12px] font-black text-slate-700 flex items-center gap-1.5">
                        <GraduationCap size={15} className="text-indigo-600" />
                        <span>ស្ថានភាពវត្តមាន & វិន័យ</span>
                      </span>
                      <span className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                        stats.badgeColor === 'rose'
                          ? 'text-rose-600 bg-rose-50 border-rose-200'
                          : stats.badgeColor === 'amber'
                          ? 'text-amber-600 bg-amber-50 border-amber-200'
                          : 'text-emerald-600 bg-emerald-50 border-emerald-100'
                      }`}>
                        {stats.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="bg-white p-2.5 rounded-xl border border-slate-100 shadow-xs">
                        <span className="block text-[11px] text-slate-400 font-bold">វត្តមានទូទៅ</span>
                        <span className="text-[14px] font-black text-emerald-600">{stats.rate}%</span>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-slate-100 shadow-xs">
                        <span className="block text-[11px] text-slate-400 font-bold">ច្បាប់សរុប</span>
                        <span className={`text-[14px] font-black ${stats.leaveHours > 0 ? 'text-amber-500' : 'text-slate-600'}`}>
                          {stats.leaveHours} ម៉ោង
                        </span>
                      </div>
                      <div className="bg-white p-2.5 rounded-xl border border-slate-100 shadow-xs">
                        <span className="block text-[11px] text-slate-400 font-bold">អវត្តមានសរុប</span>
                        <span className={`text-[14px] font-black ${stats.absentHours > 0 ? 'text-rose-500' : 'text-slate-600'}`}>
                          {stats.absentHours} ម៉ោង
                        </span>
                      </div>
                    </div>
                  </div>
                )
              })()}
            </div>

            {/* Footer */}
            <div className="p-4 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  const s = profileModal.student
                  setProfileModal({ open: false, student: null })
                  handleOpenEdit(s)
                }}
                className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-indigo-600 border border-indigo-200/80 text-[12.5px] font-bold transition-all flex items-center gap-1.5 shadow-xs"
              >
                <Edit size={14} />
                <span>កែសម្រួល</span>
              </button>

              <div className="flex items-center gap-2">
                {onNavigate && (
                  <button
                    type="button"
                    onClick={() => {
                      setProfileModal({ open: false, student: null })
                      onNavigate('student_attendance')
                    }}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-[12.5px] font-bold transition-all shadow-sm flex items-center gap-1.5"
                  >
                    <span>មើលវត្តមានលម្អិត</span>
                    <ArrowRight size={14} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setProfileModal({ open: false, student: null })}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 text-[12.5px] font-bold transition-all"
                >
                  បិទ
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  )
}
