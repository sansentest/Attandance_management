import { useEffect, useMemo, useState } from 'react'
import { Ban, CheckCircle2, CloudDownload, Globe, KeyRound, Loader2, Lock, LogIn, LogOut, Monitor, Network, RefreshCw, Route, Search, ShieldAlert, ShieldX, Smartphone, Tablet, Trash2, X } from 'lucide-react'
import SearchableDropdown from '../../common/SearchableDropdown'
import TablePagination from '../../common/TablePagination'
import { ACTIVITY, deleteActivity, fetchActivity } from '../../../services/activityLog'

const EVENTS = {
  [ACTIVITY.SUCCESS]: { label: 'ចូលប្រព័ន្ធជោគជ័យ', icon: LogIn, badge: 'bg-emerald-50 text-emerald-700 border-emerald-200/60' },
  [ACTIVITY.FAILED]: { label: 'ពាក្យសម្ងាត់មិនត្រឹមត្រូវ', icon: KeyRound, badge: 'bg-rose-50 text-rose-700 border-rose-200/60', refused: true },
  [ACTIVITY.LOCKED]: { label: 'ត្រូវបានផ្អាក (ខុសច្រើនដង)', icon: Lock, badge: 'bg-rose-50 text-rose-700 border-rose-200/60', refused: true },
  [ACTIVITY.DENIED]: { label: 'គណនីគ្មានសិទ្ធិ Admin', icon: Ban, badge: 'bg-amber-50 text-amber-700 border-amber-200/70', refused: true },
  [ACTIVITY.WRONG_ROUTE]: { label: 'Admin ចូលតាមទំព័រធម្មតា', icon: Route, badge: 'bg-amber-50 text-amber-700 border-amber-200/70', refused: true },
  [ACTIVITY.IP_CHANGED]: { label: 'បន្តប្រើពី IP ថ្មី', icon: Network, badge: 'bg-indigo-50 text-indigo-700 border-indigo-100/50' },
  [ACTIVITY.LOGOUT]: { label: 'ចាកចេញ', icon: LogOut, badge: 'bg-slate-100 text-slate-700 border-slate-200/60' },
  [ACTIVITY.CLEARED]: { label: 'លុបកំណត់ត្រា', icon: Trash2, badge: 'bg-slate-100 text-slate-700 border-slate-200/60' }
}
const UNKNOWN_EVENT = { label: 'មិនស្គាល់', icon: ShieldAlert, badge: EVENTS[ACTIVITY.LOGOUT].badge }
const getEvent = (type) => EVENTS[type] || UNKNOWN_EVENT
const isDeletable = (entry) => entry.type !== ACTIVITY.CLEARED // these say who deleted what, so they stay

const TYPE_OPTIONS = [
  { id: 'ALL', label: 'គ្រប់ប្រភេទ' },
  { id: 'REFUSED', label: 'ការព្យាយាមដែលបានទប់ស្កាត់' },
  ...Object.entries(EVENTS).map(([id, { label }]) => ({ id, label }))
]

const PERIOD_OPTIONS = [
  { id: 'today', label: 'ថ្ងៃនេះ' },
  { id: '7', label: '៧ ថ្ងៃចុងក្រោយ' },
  { id: '30', label: '៣០ ថ្ងៃចុងក្រោយ' },
  { id: 'ALL', label: 'គ្រប់ពេល' }
]

const VIEWS = [
  { id: 'events', label: 'ព្រឹត្តិការណ៍' },
  { id: 'ips', label: 'តាម IP' }
]

const DAY_MS = 24 * 60 * 60 * 1000
const CAMBODIA_OFFSET_MS = 7 * 60 * 60 * 1000
const ITEMS_PER_PAGE = 10
const SUSPICIOUS_FAILURES = 3

function getPeriodStart(period) {
  if (period === 'ALL') return 0
  const today = Math.floor((Date.now() + CAMBODIA_OFFSET_MS) / DAY_MS) * DAY_MS - CAMBODIA_OFFSET_MS
  return period === 'today' ? today : today - (Number(period) - 1) * DAY_MS
}

const dateFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Phnom_Penh', day: '2-digit', month: '2-digit', year: 'numeric' })
const timeFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Phnom_Penh', hour: '2-digit', minute: '2-digit', second: '2-digit' })

function describeError(error, summary) {
  return error.code === 'permission-denied'
    ? `${summary} Firestore rules ថ្មីមិនទាន់បាន Publish ទេ។ សូម Publish rules ក្នុង Firebase Console រួចព្យាយាមម្តងទៀត។`
    : `${summary} សូមពិនិត្យអ៊ីនធឺណិត រួចព្យាយាមម្តងទៀត។`
}

const getPlace = (item) => [item.city, item.country].filter(Boolean).join(', ')
const getDevice = (item) => [item.browser, item.os].filter(Boolean).join(' • ') || 'មិនស្គាល់ឧបករណ៍'

/** One row per IP address, the most recently seen first (entries arrive newest first). */
function groupByIp(entries) {
  const groups = new Map()
  for (const entry of entries) {
    const key = entry.ip || ''
    if (!groups.has(key)) {
      groups.set(key, { ip: key, city: entry.city, country: entry.country, isp: entry.isp, lastSeen: entry.createdAt, usernames: new Set(), success: 0, refused: 0, failures: 0 })
    }
    const group = groups.get(key)
    if (entry.username) group.usernames.add(entry.username)
    if (entry.type === ACTIVITY.SUCCESS) group.success++
    if (getEvent(entry.type).refused) group.refused++
    if (entry.type === ACTIVITY.FAILED || entry.type === ACTIVITY.LOCKED) group.failures++
  }
  return [...groups.values()].map((group) => ({ ...group, suspicious: Boolean(group.ip) && group.failures >= SUSPICIOUS_FAILURES }))
}

function StatCard({ label, value, icon: Icon, border, glow, iconStyle, valueStyle }) {
  return (
    <div className={`bg-white rounded-[24px] p-4 sm:p-6 shadow-[0_8px_30px_rgb(0,0,0,0.04)] border ${border} flex flex-col justify-center relative overflow-hidden group hover:-translate-y-1 transition-transform`}>
      <div className={`absolute -right-4 -top-4 w-24 h-24 ${glow} rounded-full transition-transform group-hover:scale-150 duration-500`}></div>
      <div className="flex items-center gap-2.5 sm:gap-3 mb-3 sm:mb-4 relative z-10">
        <div className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center shrink-0 ${iconStyle}`}>
          <Icon size={20} strokeWidth={2.5} />
        </div>
        <div className="text-[12px] sm:text-[14px] font-bold text-slate-500 leading-snug">{label}</div>
      </div>
      <div className={`text-3xl font-black relative z-10 ${valueStyle}`}>{value}</div>
    </div>
  )
}

function EventBadge({ type, count }) {
  const { label, icon: Icon, badge } = getEvent(type)
  return (
    <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md font-bold text-[12px] border leading-snug ${badge}`}>
      <Icon size={13} strokeWidth={2.5} className="shrink-0" /> {label}{count ? ` (${count})` : ''}
    </span>
  )
}

function Tag({ children, title, className }) {
  return (
    <span title={title} className={`inline-flex items-center px-1.5 py-0.5 rounded font-bold text-[10px] border whitespace-nowrap ${className}`}>
      {children}
    </span>
  )
}

function SuspiciousTag() {
  return (
    <Tag title={`IP នេះបញ្ចូលពាក្យសម្ងាត់ខុសចាប់ពី ${SUSPICIOUS_FAILURES} ដងឡើងទៅ`} className="bg-rose-50 text-rose-700 border-rose-200/70">
      គួរសង្ស័យ
    </Tag>
  )
}

function UserCell({ entry }) {
  const refused = getEvent(entry.type).refused
  const username = entry.username || '-'
  return (
    <div className="flex items-center gap-3 min-w-0">
      <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-[14px] shadow-sm border shrink-0 ${
        refused ? 'bg-slate-50 text-slate-500 border-slate-200/50' : 'bg-indigo-50 text-indigo-600 border-indigo-100/50'
      }`}>
        {(entry.name || username).charAt(0).toUpperCase()}
      </div>
      <div className="flex flex-col min-w-0">
        {entry.name && <span className="text-[14px] font-bold text-slate-800 truncate">{entry.name}</span>}
        <span className={`truncate ${entry.name ? 'text-[12px] font-medium text-slate-400' : 'text-[14px] font-bold text-slate-600'}`}>@{username}</span>
      </div>
    </div>
  )
}

function IpText({ ip }) {
  return ip
    ? <span className="tabular-nums text-[13px] font-bold text-slate-700 break-all">{ip}</span>
    : <span className="text-[13px] font-medium text-slate-400">រកមិនឃើញ IP</span>
}

function PlaceText({ item }) {
  return (
    <>
      <span className="text-[13px] font-medium text-slate-600">{getPlace(item) || '-'}</span>
      {item.isp && <span className="text-[12px] font-medium text-slate-400">{item.isp}</span>}
    </>
  )
}

function DeviceIcon({ device }) {
  const Icon = device === 'mobile' ? Smartphone : device === 'tablet' ? Tablet : Monitor
  return <Icon size={15} strokeWidth={2.2} className="text-slate-400 shrink-0" />
}

function NewDeviceTag() {
  return (
    <Tag title="Admin នេះចូលតាម browser នេះជាលើកដំបូង" className="bg-amber-50 text-amber-700 border-amber-200/70">
      ឧបករណ៍ថ្មី
    </Tag>
  )
}

const JustNowTag = () => <Tag className="bg-indigo-600 text-white border-indigo-600">ថ្មី</Tag>

const thClass = 'py-4 px-3 first:pl-5 last:pr-5 text-[12px] font-bold text-slate-400 uppercase tracking-wider'

function EventList({ entries, suspiciousIps, newAfter, selected, onToggle, onDelete }) {
  const pageIds = entries.filter(isDeletable).map((entry) => entry.id)
  const selectedOnPage = pageIds.filter((id) => selected.has(id)).length
  const allSelected = pageIds.length > 0 && selectedOnPage === pageIds.length
  const renderCheckbox = (entry) => isDeletable(entry) && (
    <Checkbox label="ជ្រើសរើសកំណត់ត្រានេះ" checked={selected.has(entry.id)} onChange={(e) => onToggle([entry.id], e.target.checked)} />
  )

  return (
    <>
      <table className="hidden xl:table table-fixed w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-slate-100 bg-slate-50/50">
            <th className={`${thClass} w-[5%]`}>
              <Checkbox
                label="ជ្រើសរើសទាំងអស់ក្នុងទំព័រនេះ"
                checked={allSelected}
                disabled={pageIds.length === 0}
                ref={(el) => { if (el) el.indeterminate = selectedOnPage > 0 && !allSelected }}
                onChange={(e) => onToggle(pageIds, e.target.checked)}
              />
            </th>
            <th className={`${thClass} w-[12%]`}>ពេលវេលា</th>
            <th className={`${thClass} w-[18%]`}>អ្នកប្រើប្រាស់</th>
            <th className={`${thClass} w-[20%]`}>ព្រឹត្តិការណ៍</th>
            <th className={`${thClass} w-[14%]`}>អាសយដ្ឋាន IP</th>
            <th className={`${thClass} w-[14%]`}>ទីតាំង / បណ្តាញ</th>
            <th className={`${thClass} w-[14%]`}>ឧបករណ៍</th>
            <th className={`${thClass} w-[7%]`}><span className="sr-only">លុប</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-50">
          {entries.map((entry) => (
            <tr key={entry.id} className={`transition-colors ${selected.has(entry.id) ? 'bg-indigo-50/70' : entry.createdAt > newAfter ? 'bg-indigo-50/40' : 'hover:bg-slate-50/80'}`}>
              <td className="py-3 px-3 first:pl-5 last:pr-5">{renderCheckbox(entry)}</td>
              <td className="py-3 px-3 first:pl-5 last:pr-5">
                <div className="flex flex-wrap items-center gap-x-2 text-[13px] font-bold text-slate-700">
                  {timeFormat.format(entry.createdAt)}
                  {entry.createdAt > newAfter && <JustNowTag />}
                </div>
                <div className="text-[12px] font-medium text-slate-400">{dateFormat.format(entry.createdAt)}</div>
              </td>
              <td className="py-3 px-3 first:pl-5 last:pr-5"><UserCell entry={entry} /></td>
              <td className="py-3 px-3 first:pl-5 last:pr-5"><EventBadge type={entry.type} count={entry.count} /></td>
              <td className="py-3 px-3 first:pl-5 last:pr-5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <IpText ip={entry.ip} />
                  {suspiciousIps.has(entry.ip) && <SuspiciousTag />}
                </div>
              </td>
              <td className="py-3 px-3 first:pl-5 last:pr-5"><div className="flex flex-col"><PlaceText item={entry} /></div></td>
              <td className="py-3 px-3 first:pl-5 last:pr-5">
                <div className="flex items-center gap-2 text-[13px] font-medium text-slate-600">
                  <DeviceIcon device={entry.device} />
                  {getDevice(entry)}
                </div>
                {entry.newDevice && <div className="mt-1"><NewDeviceTag /></div>}
              </td>
              <td className="py-3 px-3 first:pl-5 last:pr-5 text-right">{isDeletable(entry) && <DeleteButton onClick={() => onDelete([entry.id])} />}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="xl:hidden divide-y divide-slate-100">
        {entries.map((entry) => (
          <li key={entry.id} className={`p-4 flex flex-col gap-3 ${selected.has(entry.id) ? 'bg-indigo-50/70' : entry.createdAt > newAfter ? 'bg-indigo-50/40' : ''}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">{renderCheckbox(entry)}<UserCell entry={entry} /></div>
              <div className="text-right shrink-0">
                <div className="text-[13px] font-bold text-slate-700">{timeFormat.format(entry.createdAt)}</div>
                <div className="text-[12px] font-medium text-slate-400">{dateFormat.format(entry.createdAt)}</div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <EventBadge type={entry.type} count={entry.count} />
              {entry.createdAt > newAfter && <JustNowTag />}
              {entry.newDevice && <NewDeviceTag />}
              {suspiciousIps.has(entry.ip) && <SuspiciousTag />}
            </div>
            <div className="flex flex-col gap-1.5 bg-slate-50/80 border border-slate-100 rounded-2xl px-3.5 py-3">
              <div className="flex items-center gap-2"><Globe size={15} strokeWidth={2.2} className="text-slate-400 shrink-0" /><IpText ip={entry.ip} /></div>
              {getPlace(entry) && <div className="pl-[23px] flex flex-col"><PlaceText item={entry} /></div>}
              <div className="flex items-center gap-2 text-[13px] font-medium text-slate-600">
                <DeviceIcon device={entry.device} />
                <span className="flex-1">{getDevice(entry)}</span>
                {isDeletable(entry) && <DeleteButton onClick={() => onDelete([entry.id])} />}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}

function IpList({ groups, onSelect }) {
  return (
    <>
      <table className="hidden xl:table table-fixed w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-slate-100 bg-slate-50/50">
            <th className={`${thClass} w-[20%]`}>អាសយដ្ឋាន IP</th>
            <th className={`${thClass} w-[19%]`}>ទីតាំង / បណ្តាញ</th>
            <th className={`${thClass} w-[18%]`}>ឈ្មោះដែលបានប្រើ</th>
            <th className={`${thClass} text-center`}>ជោគជ័យ</th>
            <th className={`${thClass} text-center`}>ទប់ស្កាត់</th>
            <th className={`${thClass} w-[13%]`}>ឃើញចុងក្រោយ</th>
            <th className={`${thClass} w-[14%]`}><span className="sr-only">មើលលម្អិត</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-50">
          {groups.map((group) => (
            <tr key={group.ip} className="hover:bg-slate-50/80 transition-colors">
              <td className="py-3.5 px-3 first:pl-5 last:pr-5">
                <div className="flex flex-wrap items-center gap-1.5"><IpText ip={group.ip} />{group.suspicious && <SuspiciousTag />}</div>
              </td>
              <td className="py-3.5 px-3 first:pl-5 last:pr-5"><div className="flex flex-col"><PlaceText item={group} /></div></td>
              <td className="py-3.5 px-3 first:pl-5 last:pr-5 text-[13px] font-medium text-slate-600 break-words">{[...group.usernames].map((name) => `@${name}`).join(', ') || '-'}</td>
              <td className="py-3.5 px-3 first:pl-5 last:pr-5 text-center text-[14px] font-black text-emerald-600">{group.success}</td>
              <td className={`py-3.5 px-3 first:pl-5 last:pr-5 text-center text-[14px] font-black ${group.refused ? 'text-rose-600' : 'text-slate-300'}`}>{group.refused}</td>
              <td className="py-3.5 px-3 first:pl-5 last:pr-5 text-[13px] font-medium text-slate-500">{dateFormat.format(group.lastSeen)} {timeFormat.format(group.lastSeen)}</td>
              <td className="py-3.5 px-3 first:pl-5 last:pr-5 text-right">{group.ip && <ViewIpButton onClick={() => onSelect(group.ip)} />}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="xl:hidden divide-y divide-slate-100">
        {groups.map((group) => (
          <li key={group.ip} className="p-4 flex flex-col gap-2.5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0"><IpText ip={group.ip} />{group.suspicious && <SuspiciousTag />}</div>
              {group.ip && <ViewIpButton onClick={() => onSelect(group.ip)} />}
            </div>
            <div className="flex flex-col"><PlaceText item={group} /></div>
            <div className="text-[13px] font-medium text-slate-600">{[...group.usernames].map((name) => `@${name}`).join(', ')}</div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] font-bold">
              <span className="text-emerald-600">ជោគជ័យ {group.success}</span>
              <span className={group.refused ? 'text-rose-600' : 'text-slate-400'}>ទប់ស្កាត់ {group.refused}</span>
              <span className="text-slate-400 font-medium">{dateFormat.format(group.lastSeen)} {timeFormat.format(group.lastSeen)}</span>
            </div>
          </li>
        ))}
      </ul>
    </>
  )
}

function ViewIpButton({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="shrink-0 px-3 py-1.5 bg-indigo-50 border border-indigo-100 text-indigo-600 hover:bg-indigo-100 hover:border-indigo-200 rounded-lg font-bold text-[12px] whitespace-nowrap shadow-sm transition-all cursor-pointer"
    >
      មើលលម្អិត
    </button>
  )
}

function Message({ icon: Icon, title, detail, spin = false, children }) {
  return (
    <div className="py-20 px-6 flex flex-col items-center justify-center text-center">
      <div className="w-16 h-16 rounded-full bg-slate-50 flex items-center justify-center mb-4">
        <Icon size={28} className={spin ? 'text-indigo-500 animate-spin' : 'text-slate-300'} />
      </div>
      <span className="font-bold text-slate-700 text-[15px]">{title}</span>
      {detail && <span className="text-[13px] font-medium text-slate-500 mt-1 max-w-md leading-relaxed">{detail}</span>}
      {children && <div className="mt-5">{children}</div>}
    </div>
  )
}

function Checkbox({ label, ...props }) {
  return (
    <input
      type="checkbox"
      aria-label={label}
      className="w-4 h-4 rounded border-slate-300 cursor-pointer accent-indigo-600 shrink-0 align-middle"
      {...props}
    />
  )
}

function DeleteButton({ onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="លុបកំណត់ត្រានេះ"
      aria-label="លុបកំណត់ត្រានេះ"
      className="inline-flex items-center justify-center w-8 h-8 shrink-0 bg-rose-50 border border-rose-100 text-rose-600 hover:bg-rose-100 hover:border-rose-200 rounded-lg shadow-sm hover:shadow transition-all cursor-pointer"
    >
      <Trash2 size={14} strokeWidth={2.5} />
    </button>
  )
}

function RefreshButton({ busy, onClick, label, primary = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={busy}
      className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-bold text-[13px] whitespace-nowrap transition-all shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-default ${
        primary
          ? 'bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700 text-white shadow-sm hover:shadow-md'
          : 'bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-xs hover:shadow'
      }`}
    >
      <RefreshCw size={15} strokeWidth={2.5} className={`${primary ? '' : 'text-indigo-600'} ${busy ? 'animate-spin' : ''}`} />
      <span>{label}</span>
    </button>
  )
}

function DeleteDialog({ count, busy, onCancel, onConfirm }) {
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm animate-in fade-in duration-200">
      <div role="dialog" aria-modal="true" aria-labelledby="delete-log-title" className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-slate-100 p-6 animate-in zoom-in-95 duration-200">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
          <Trash2 size={24} />
        </div>
        <h3 id="delete-log-title" className="text-[16px] font-black text-slate-800">បញ្ជាក់ការលុបកំណត់ត្រា</h3>
        <p className="text-[13px] text-slate-500 mt-2 leading-relaxed">
          តើអ្នកពិតជាចង់លុបកំណត់ត្រាចំនួន <span className="font-bold text-slate-800">{count}</span> មែនទេ? សកម្មភាពនេះមិនអាចត្រឡប់វិញបានទេ ហើយប្រព័ន្ធនឹងកត់ត្រាថាអ្នកបានលុប។
        </p>
        <div className="flex items-center justify-end gap-3 mt-6">
          <button type="button" onClick={onCancel} disabled={busy} className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 text-[13px] font-bold transition-all cursor-pointer disabled:opacity-60">
            បោះបង់
          </button>
          <button type="button" onClick={onConfirm} disabled={busy} className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[13px] font-bold shadow-md hover:shadow-lg transition-all flex items-center gap-2 cursor-pointer disabled:opacity-60">
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
            <span>យល់ព្រមលុប</span>
          </button>
        </div>
      </div>
    </div>
  )
}

// The last loaded data. Kept while the app is open, so coming back to the page reads nothing from Firestore.
//   since: start of the loaded period; newest: time of the newest event read;
//   newAfter: events after this time arrived with the last refresh
let savedLog = null

const mergeById = (...lists) => [...new Map(lists.flat().map((entry) => [entry.id, entry])).values()]

/** Loads the period from scratch. */
async function loadPeriod(since) {
  const { entries, cursor, hasMore } = await fetchActivity({ since })
  return { since, entries, cursor, hasMore, newest: entries[0]?.createdAt || since, newAfter: Infinity, loadedAt: Date.now() }
}

/** Adds only what happened since the last load, which usually costs a read or two. */
async function loadNewer(log) {
  const latest = await fetchActivity({ since: log.newest })
  const fresh = { newest: latest.entries[0]?.createdAt || log.newest, newAfter: log.newest, loadedAt: Date.now() }
  // More than one page of new events: older ones are missing in between, so start again from the new page.
  if (latest.hasMore) return { ...latest, since: log.since, ...fresh }
  return { ...log, entries: mergeById(latest.entries, log.entries), ...fresh }
}

async function loadOlder(log) {
  const older = await fetchActivity({ since: log.since, cursor: log.cursor })
  return { ...log, entries: mergeById(log.entries, older.entries), cursor: older.cursor, hasMore: older.hasMore }
}

/**
 * Security log for admins: who signed in or tried to, when, and from which IP address and device.
 * Data is only read from Firestore when the admin presses a button, to save the free quota.
 */
export default function AdminActivityLog({ session }) {
  const [log, setLog] = useState(savedLog)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [period, setPeriod] = useState('7')
  const [type, setType] = useState('ALL')
  const [search, setSearch] = useState('')
  const [view, setView] = useState('events')
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState(() => new Set())
  const [toDelete, setToDelete] = useState(null)
  const [toast, setToast] = useState(null)

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 3000)
    return () => clearTimeout(timer)
  }, [toast])

  const since = getPeriodStart(period)
  const isLoaded = Boolean(log) && log.since <= since

  const updateLog = async (load) => {
    setBusy(true)
    setError(null)
    try {
      savedLog = await load()
      setLog(savedLog)
    } catch (err) {
      console.warn('[ActivityLog] Could not read the log:', err)
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  const refresh = () => updateLog(() => (isLoaded ? loadNewer(log) : loadPeriod(since)))
  const showOlder = () => updateLog(() => loadOlder(log))

  const confirmDelete = async () => {
    setBusy(true)
    const { deletedIds, error: deleteError } = await deleteActivity(toDelete, session)
    const removed = new Set(deletedIds)
    savedLog = { ...log, entries: log.entries.filter((entry) => !removed.has(entry.id)) }
    setLog(savedLog)
    setSelected(new Set())
    setToDelete(null)
    if (deletedIds.length > 0) await updateLog(() => loadNewer(savedLog))
    setBusy(false)
    setToast(deleteError
      ? { failed: true, text: deletedIds.length ? `លុបបានតែ ${deletedIds.length} កំណត់ត្រា។ សូមព្យាយាមម្តងទៀត` : describeError(deleteError, 'មិនអាចលុបបានទេ។') }
      : { text: `បានលុប ${deletedIds.length} កំណត់ត្រា` })
  }

  const entries = useMemo(() => (isLoaded ? log.entries.filter((entry) => entry.createdAt >= since) : []), [isLoaded, log, since])
  // Older entries of this period may still be on the server
  const hasMore = isLoaded && log.hasMore && entries.length === log.entries.length

  const groups = useMemo(() => groupByIp(entries), [entries])
  const suspiciousGroups = groups.filter((group) => group.suspicious)
  const suspiciousIps = new Set(suspiciousGroups.map((group) => group.ip))

  const q = search.trim().toLowerCase()
  const filteredEntries = entries.filter((entry) => {
    if (type === 'REFUSED' ? !getEvent(entry.type).refused : type !== 'ALL' && entry.type !== type) return false
    if (!q) return true
    return [entry.name, entry.username, entry.ip, entry.city, entry.country, entry.isp, entry.browser, entry.os]
      .some((value) => String(value || '').toLowerCase().includes(q))
  })

  const items = view === 'ips' ? groupByIp(filteredEntries) : filteredEntries
  const totalPages = Math.max(1, Math.ceil(items.length / ITEMS_PER_PAGE))
  const currentPage = Math.min(page, totalPages)
  const pageItems = items.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE)

  // Every filter starts again from the first page with nothing selected, so hidden entries are never deleted
  const restart = () => { setPage(1); setSelected(new Set()) }
  const withRestart = (setter) => (value) => { setter(value); restart() }
  const showIp = (ip) => { setSearch(ip); setType('ALL'); setView('events'); restart() }

  const deletableIds = filteredEntries.filter(isDeletable).map((entry) => entry.id)
  const toggle = (ids, on) => setSelected((current) => {
    const next = new Set(current)
    ids.forEach((id) => (on ? next.add(id) : next.delete(id)))
    return next
  })

  const count = (value) => (isLoaded ? `${value}${hasMore ? '+' : ''}` : '-')
  const countOf = (test) => count(entries.filter(test).length)

  return (
    <div className="flex flex-col gap-6 max-w-7xl mx-auto w-full pb-10">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 lg:gap-5 w-full">
        <StatCard label="ចូលជោគជ័យ" value={countOf((e) => e.type === ACTIVITY.SUCCESS)} icon={LogIn}
          border="border-emerald-100" glow="bg-emerald-500/5" iconStyle="bg-emerald-50 text-emerald-500" valueStyle="text-emerald-500" />
        <StatCard label="បានទប់ស្កាត់" value={countOf((e) => getEvent(e.type).refused)} icon={ShieldX}
          border="border-rose-100" glow="bg-rose-500/5" iconStyle="bg-rose-50 text-rose-500" valueStyle="text-rose-500" />
        <StatCard label="IP ខុសៗគ្នា" value={count(groups.filter((g) => g.ip).length)} icon={Globe}
          border="border-slate-100" glow="bg-blue-500/5" iconStyle="bg-blue-50 text-blue-500" valueStyle="text-slate-800" />
        <StatCard label="IP គួរសង្ស័យ" value={count(suspiciousGroups.length)} icon={ShieldAlert}
          border="border-amber-100" glow="bg-amber-500/5" iconStyle="bg-amber-50 text-amber-500" valueStyle="text-amber-500" />
      </div>

      {suspiciousGroups.length > 0 && (
        <div role="alert" className="bg-rose-50 border border-rose-100 rounded-2xl p-4 sm:px-5 flex items-start gap-3">
          <ShieldAlert size={20} strokeWidth={2.3} className="text-rose-500 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-[14px] font-bold text-rose-700 leading-relaxed">
              មាន IP {suspiciousGroups.length} ដែលបញ្ចូលពាក្យសម្ងាត់ខុសចាប់ពី {SUSPICIOUS_FAILURES} ដងឡើងទៅ
            </p>
            <div className="flex flex-wrap gap-2 mt-2">
              {suspiciousGroups.slice(0, 6).map((group) => (
                <button
                  key={group.ip}
                  type="button"
                  onClick={() => showIp(group.ip)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-rose-200/70 hover:border-rose-300 text-rose-700 text-[12px] font-bold cursor-pointer transition-colors break-all text-left"
                >
                  <span className="tabular-nums">{group.ip}</span> • {group.failures} ដង
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200/60 flex flex-col relative shadow-sm">
        <div className="p-4 sm:p-5 border-b border-slate-100 bg-slate-50/30 rounded-t-2xl flex flex-col min-[1400px]:flex-row min-[1400px]:items-center justify-between gap-4">
          <div className="flex flex-col md:flex-row md:items-center gap-3 flex-1">
            <div className="relative w-full md:flex-1 min-[1400px]:max-w-[320px] group">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
              <input
                type="text"
                aria-label="ស្វែងរក"
                placeholder="ស្វែងរកឈ្មោះ, IP, ទីតាំង..."
                className="w-full bg-white border border-slate-200 text-slate-800 py-2.5 pl-9 pr-10 rounded-xl font-medium text-[13px] focus:outline-none focus:border-indigo-300 focus:ring-4 focus:ring-indigo-100 transition-all placeholder:text-slate-400 shadow-sm"
                value={search}
                onChange={(e) => withRestart(setSearch)(e.target.value)}
              />
              {search && (
                <button type="button" aria-label="សម្អាតការស្វែងរក" onClick={() => withRestart(setSearch)('')} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-600 cursor-pointer">
                  <X size={15} />
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 md:flex gap-3">
              <div className="md:w-[190px]"><SearchableDropdown options={TYPE_OPTIONS} value={type} onChange={withRestart(setType)} placeholder="ព្រឹត្តិការណ៍" /></div>
              <div className="md:w-[160px]"><SearchableDropdown options={PERIOD_OPTIONS} value={period} onChange={withRestart(setPeriod)} placeholder="រយៈពេល" /></div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between min-[1400px]:justify-end gap-3">
            <div className="inline-flex p-1 bg-slate-100 rounded-[14px]">
              {VIEWS.map(({ id, label }) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={view === id}
                  onClick={() => withRestart(setView)(id)}
                  className={`px-4 py-1.5 rounded-[10px] text-[13px] font-bold transition-all cursor-pointer ${
                    view === id ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <RefreshButton busy={busy} onClick={refresh} label="ទាញទិន្នន័យ" />
          </div>
        </div>

        {selected.size > 0 && (
          <div className="px-4 sm:px-5 py-3 border-b border-indigo-100 bg-indigo-50/60 flex flex-wrap items-center gap-x-4 gap-y-2.5 text-[13px] font-bold">
            <span className="text-indigo-700">បានជ្រើសរើស {selected.size}</span>
            {selected.size < deletableIds.length && (
              <button type="button" onClick={() => toggle(deletableIds, true)} className="text-indigo-600 hover:text-indigo-800 cursor-pointer">ជ្រើសរើសទាំងអស់ ({deletableIds.length})</button>
            )}
            <button type="button" onClick={() => setSelected(new Set())} className="text-slate-500 hover:text-slate-700 cursor-pointer">ឈប់ជ្រើសរើស</button>
            <button type="button" onClick={() => setToDelete([...selected])} disabled={busy} className="ml-auto flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white shadow-sm hover:shadow-md transition-all cursor-pointer disabled:opacity-60">
              <Trash2 size={15} strokeWidth={2.5} /> លុបដែលបានជ្រើសរើស
            </button>
          </div>
        )}

        {isLoaded && error && (
          <p role="alert" className="px-5 py-3 border-b border-rose-100 bg-rose-50 text-[13px] font-medium text-rose-700 leading-relaxed">{describeError(error, 'មិនអាចទាញទិន្នន័យបានទេ។')}</p>
        )}

        {!isLoaded && busy ? (
          <Message icon={Loader2} spin title="កំពុងទាញទិន្នន័យ..." />
        ) : !isLoaded ? (
          <Message
            icon={error ? ShieldX : CloudDownload}
            title={error ? 'មិនអាចទាញទិន្នន័យបានទេ' : 'មិនទាន់បានទាញទិន្នន័យសម្រាប់រយៈពេលនេះទេ'}
            detail={error ? describeError(error, '').trim() : 'ទិន្នន័យត្រូវបានទាញតែពេលអ្នកចុចប៊ូតុងប៉ុណ្ណោះ ដើម្បីសន្សំ quota។'}
          >
            <RefreshButton primary onClick={refresh} label="ទាញទិន្នន័យ" />
          </Message>
        ) : items.length === 0 ? (
          entries.length === 0
            ? <Message icon={ShieldAlert} title="មិនទាន់មានកំណត់ត្រាទេ" detail="ក្នុងរយៈពេលនេះមិនមានការចូលរបស់ Admin ទេ។" />
            : <Message icon={Search} title="មិនមានកំណត់ត្រាត្រូវនឹងការស្វែងរកទេ" detail="សូមសាកល្បងលក្ខខណ្ឌផ្សេងទៀត។" />
        ) : view === 'ips' ? (
          <IpList groups={pageItems} onSelect={showIp} />
        ) : (
          <EventList entries={pageItems} suspiciousIps={suspiciousIps} newAfter={log.newAfter} selected={selected} onToggle={toggle} onDelete={setToDelete} />
        )}

        {hasMore && (
          <div className="px-5 py-3 border-t border-slate-100 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-[13px] font-medium text-slate-500">
            <span>កំពុងបង្ហាញកំណត់ត្រាថ្មីៗបំផុតចំនួន {entries.length}។</span>
            <button type="button" onClick={showOlder} disabled={busy} className="disabled:opacity-60 font-bold text-indigo-600 hover:text-indigo-700 cursor-pointer">ទាញកំណត់ត្រាចាស់ៗបន្ថែម</button>
          </div>
        )}

        {items.length > 0 && (
          <TablePagination
            currentPage={currentPage}
            totalPages={totalPages}
            totalItems={items.length}
            itemsPerPage={ITEMS_PER_PAGE}
            onPageChange={setPage}
            itemLabel={view === 'ips' ? 'IP' : 'កំណត់ត្រា'}
          />
        )}
      </div>

      <p className="text-[12px] font-medium text-slate-400 text-center leading-relaxed">
        {isLoaded && <>ទាញទិន្នន័យចុងក្រោយ៖ {dateFormat.format(log.loadedAt)} {timeFormat.format(log.loadedAt)}។ </>}
        ទីតាំងត្រូវបានប៉ាន់ស្មានពី IP ដូច្នេះអាចខុសពីទីតាំងពិត។
      </p>

      {toDelete && <DeleteDialog count={toDelete.length} busy={busy} onCancel={() => setToDelete(null)} onConfirm={confirmDelete} />}

      {toast && (
        <div role="status" className="fixed bottom-24 lg:bottom-6 left-4 sm:left-auto right-4 sm:right-6 z-[110] max-w-md bg-slate-900/95 backdrop-blur text-white px-5 py-3.5 rounded-2xl shadow-2xl flex items-center gap-3 text-[13px] font-bold border border-slate-700/50 animate-in slide-in-from-bottom-4 duration-300">
          <div className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${toast.failed ? 'bg-rose-500/20 text-rose-400' : 'bg-emerald-500/20 text-emerald-400'}`}>
            {toast.failed ? <X size={15} /> : <CheckCircle2 size={15} />}
          </div>
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  )
}
