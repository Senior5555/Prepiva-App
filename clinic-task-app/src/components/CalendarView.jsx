import { useState, useMemo } from 'react'
import {
  format, startOfMonth, endOfMonth, startOfWeek, endOfWeek,
  addDays, addMonths, addWeeks, subMonths, subWeeks,
  isSameMonth, isSameDay, isToday, parseISO,
} from 'date-fns'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import TaskCard from './TaskCard.jsx'
import { PRIORITY_COLOURS } from '../data/defaults.js'

function buildMonthGrid(referenceDate) {
  const start = startOfWeek(startOfMonth(referenceDate), { weekStartsOn: 1 })
  const end = endOfWeek(endOfMonth(referenceDate), { weekStartsOn: 1 })
  const days = []
  let cursor = start
  while (cursor <= end) {
    days.push(cursor)
    cursor = addDays(cursor, 1)
  }
  return days
}

function buildWeekGrid(referenceDate) {
  const start = startOfWeek(referenceDate, { weekStartsOn: 1 })
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export default function CalendarView({
  tasks,
  showCompleted,
  getCategoryById,
  onComplete,
  onUncomplete,
  onEdit,
  onDelete,
  onAddForDate,
}) {
  const [mode, setMode] = useState('month')
  const [reference, setReference] = useState(new Date())
  const [selectedDay, setSelectedDay] = useState(null)

  const tasksByDate = useMemo(() => {
    const map = {}
    tasks.forEach(t => {
      if (!showCompleted && t.completed) return
      if (!map[t.date]) map[t.date] = []
      map[t.date].push(t)
    })
    return map
  }, [tasks, showCompleted])

  const days = useMemo(() => (
    mode === 'month' ? buildMonthGrid(reference) : buildWeekGrid(reference)
  ), [mode, reference])

  function nav(dir) {
    if (mode === 'month') setReference(r => dir > 0 ? addMonths(r, 1) : subMonths(r, 1))
    else setReference(r => dir > 0 ? addWeeks(r, 1) : subWeeks(r, 1))
  }

  function headerLabel() {
    if (mode === 'month') return format(reference, 'MMMM yyyy')
    const start = startOfWeek(reference, { weekStartsOn: 1 })
    const end = endOfWeek(reference, { weekStartsOn: 1 })
    return `${format(start, 'd MMM')} to ${format(end, 'd MMM yyyy')}`
  }

  const selectedDateStr = selectedDay ? format(selectedDay, 'yyyy-MM-dd') : null
  const selectedTasks = selectedDateStr ? (tasksByDate[selectedDateStr] ?? []) : []

  return (
    <div>
      {/* Controls */}
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-1">
          <button onClick={() => nav(-1)} className="p-2 text-gray-500 hover:bg-gray-100 active:bg-gray-200 rounded-lg transition-colors">
            <ChevronLeft size={20} />
          </button>
          <span className="text-sm font-semibold text-gray-700 min-w-[130px] sm:min-w-[160px] text-center">{headerLabel()}</span>
          <button onClick={() => nav(1)} className="p-2 text-gray-500 hover:bg-gray-100 active:bg-gray-200 rounded-lg transition-colors">
            <ChevronRight size={20} />
          </button>
        </div>
        <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
          {['month','week'].map(m => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                mode === m ? 'bg-white text-gray-800 shadow-sm' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {m.charAt(0).toUpperCase() + m.slice(1)}
            </button>
          ))}
        </div>
      </div>

      {/* Day headers */}
      <div className="grid grid-cols-7 mb-1">
        {['M','T','W','T','F','S','S'].map((d, i) => (
          <div key={i} className="text-center text-xs font-medium text-gray-400 py-1">{d}</div>
        ))}
      </div>

      {/* Day cells */}
      <div className="grid grid-cols-7 gap-0.5">
        {days.map(day => {
          const dateStr = format(day, 'yyyy-MM-dd')
          const dayTasks = tasksByDate[dateStr] ?? []
          const isCurrentMonth = isSameMonth(day, reference)
          const isSelected = selectedDay && isSameDay(day, selectedDay)
          const todayFlag = isToday(day)

          return (
            <button
              key={dateStr}
              onClick={() => setSelectedDay(isSelected ? null : day)}
              className={`min-h-[60px] sm:min-h-[80px] p-1 sm:p-1.5 rounded-lg text-left transition-all border ${
                isSelected
                  ? 'border-indigo-300 bg-indigo-50'
                  : todayFlag
                  ? 'border-indigo-200 bg-white'
                  : 'border-transparent bg-white hover:bg-gray-50 active:bg-gray-100'
              } ${!isCurrentMonth && mode === 'month' ? 'opacity-40' : ''}`}
            >
              <div className={`text-xs font-medium mb-1 w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center mx-auto ${
                todayFlag ? 'bg-indigo-600 text-white' : 'text-gray-600'
              }`}>
                {format(day, 'd')}
              </div>

              {/* Mobile: dots only. Desktop: text chips */}
              <div className="hidden sm:block space-y-0.5">
                {dayTasks.slice(0, 2).map(t => {
                  const pc = PRIORITY_COLOURS[t.priority] ?? PRIORITY_COLOURS.Low
                  return (
                    <div key={t.id} className={`text-xs px-1 py-0.5 rounded truncate ${pc.bg} ${pc.text}`}>
                      {t.title}
                    </div>
                  )
                })}
                {dayTasks.length > 2 && (
                  <div className="text-xs text-gray-400 px-1">+{dayTasks.length - 2}</div>
                )}
              </div>

              {/* Mobile: coloured dots */}
              <div className="flex sm:hidden flex-wrap gap-0.5 justify-center">
                {dayTasks.slice(0, 3).map(t => {
                  const pc = PRIORITY_COLOURS[t.priority] ?? PRIORITY_COLOURS.Low
                  return <span key={t.id} className={`w-1.5 h-1.5 rounded-full ${pc.dot}`} />
                })}
                {dayTasks.length > 3 && <span className="w-1.5 h-1.5 rounded-full bg-gray-300" />}
              </div>
            </button>
          )
        })}
      </div>

      {/* Day panel — full-screen sheet on mobile, overlay on desktop */}
      {selectedDay && (
        <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center sm:p-4" style={{ background: 'rgba(0,0,0,0.35)' }}
          onClick={e => { if (e.target === e.currentTarget) setSelectedDay(null) }}
        >
          <div className="bg-white w-full sm:max-w-md sm:rounded-2xl rounded-t-2xl shadow-xl overflow-hidden max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-gray-100 flex-shrink-0">
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wide font-medium">{format(selectedDay, 'EEEE')}</p>
                <p className="text-lg font-semibold text-gray-800">{format(selectedDay, 'd MMMM yyyy')}</p>
              </div>
              <button onClick={() => setSelectedDay(null)} className="p-1 text-gray-400 hover:text-gray-600 transition-colors">
                <X size={20} />
              </button>
            </div>

            <div className="p-4 space-y-2 overflow-y-auto flex-1">
              {selectedTasks.length === 0 ? (
                <p className="text-sm text-gray-400 py-6 text-center">No tasks this day.</p>
              ) : (
                selectedTasks.map(task => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    category={getCategoryById(task.categoryId)}
                    onComplete={onComplete}
                    onUncomplete={onUncomplete}
                    onEdit={onEdit}
                    onDelete={onDelete}
                  />
                ))
              )}
            </div>

            <div className="px-4 pb-5 pt-2 flex-shrink-0">
              <button
                onClick={() => { onAddForDate(format(selectedDay, 'yyyy-MM-dd')); setSelectedDay(null) }}
                className="w-full py-3 text-sm text-white bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 rounded-xl font-semibold transition-colors"
              >
                + Add task for this day
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
