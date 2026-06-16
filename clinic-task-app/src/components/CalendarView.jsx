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
    <div className="flex gap-6">
      {/* Calendar grid */}
      <div className="flex-1 min-w-0">
        {/* Controls */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <button onClick={() => nav(-1)} className="p-1.5 text-gray-500 hover:bg-gray-100 rounded-lg transition-colors">
              <ChevronLeft size={18} />
            </button>
            <span className="text-sm font-semibold text-gray-700 min-w-[160px] text-center">{headerLabel()}</span>
            <button onClick={() => nav(1)} className="p-1.5 text-gray-500 hover:bg-gray-100 rounded-lg transition-colors">
              <ChevronRight size={18} />
            </button>
          </div>
          <div className="flex gap-1 bg-gray-100 rounded-lg p-1">
            {['month','week'].map(m => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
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
          {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(d => (
            <div key={d} className="text-center text-xs font-medium text-gray-400 py-1">{d}</div>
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
                className={`min-h-[80px] p-1.5 rounded-lg text-left transition-all border ${
                  isSelected
                    ? 'border-indigo-300 bg-indigo-50'
                    : todayFlag
                    ? 'border-indigo-200 bg-white'
                    : 'border-transparent bg-white hover:bg-gray-50'
                } ${!isCurrentMonth && mode === 'month' ? 'opacity-40' : ''}`}
              >
                <div className={`text-xs font-medium mb-1 w-6 h-6 rounded-full flex items-center justify-center ${
                  todayFlag ? 'bg-indigo-600 text-white' : 'text-gray-600'
                }`}>
                  {format(day, 'd')}
                </div>
                <div className="space-y-0.5">
                  {dayTasks.slice(0, 3).map(t => {
                    const pc = PRIORITY_COLOURS[t.priority] ?? PRIORITY_COLOURS.Low
                    return (
                      <div
                        key={t.id}
                        className={`text-xs px-1 py-0.5 rounded truncate ${pc.bg} ${pc.text} ${t.completed ? 'line-through opacity-60' : ''}`}
                      >
                        {t.title}
                      </div>
                    )
                  })}
                  {dayTasks.length > 3 && (
                    <div className="text-xs text-gray-400 px-1">+{dayTasks.length - 3} more</div>
                  )}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Day panel */}
      {selectedDay && (
        <div className="w-80 flex-shrink-0">
          <div className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-4 pt-4 pb-3 border-b border-gray-100">
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wide font-medium">{format(selectedDay, 'EEEE')}</p>
                <p className="text-lg font-semibold text-gray-800">{format(selectedDay, 'd MMMM yyyy')}</p>
              </div>
              <button onClick={() => setSelectedDay(null)} className="text-gray-400 hover:text-gray-600 transition-colors">
                <X size={16} />
              </button>
            </div>

            <div className="p-4 space-y-2 max-h-[500px] overflow-y-auto scrollbar-thin">
              {selectedTasks.length === 0 ? (
                <p className="text-sm text-gray-400 py-4 text-center">No tasks this day.</p>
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

            <div className="px-4 pb-4">
              <button
                onClick={() => onAddForDate(format(selectedDay, 'yyyy-MM-dd'))}
                className="w-full py-2 text-sm text-indigo-600 hover:bg-indigo-50 rounded-lg border border-indigo-200 transition-colors font-medium"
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
