import { useMemo } from 'react'
import { parseISO, format, addDays, isToday, isTomorrow, isYesterday } from 'date-fns'
import TaskCard from './TaskCard.jsx'
import { taskDateTime, todayISO } from '../utils/dateUtils.js'

const PRIORITY_ORDER = { High: 0, Medium: 1, Low: 2 }

function groupByDate(tasks) {
  const map = {}
  tasks.forEach(t => {
    if (!map[t.date]) map[t.date] = []
    map[t.date].push(t)
  })
  // sort within each day: time-first then priority
  Object.values(map).forEach(group => {
    group.sort((a, b) => {
      const tA = taskDateTime(a).getTime()
      const tB = taskDateTime(b).getTime()
      if (a.time && b.time) return tA - tB
      if (a.time) return -1
      if (b.time) return 1
      return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]
    })
  })
  return map
}

function dayLabel(dateStr) {
  try {
    const d = parseISO(dateStr)
    if (isToday(d)) return 'Today'
    if (isTomorrow(d)) return 'Tomorrow'
    if (isYesterday(d)) return 'Yesterday'
    return format(d, 'EEEE, d MMMM yyyy')
  } catch {
    return dateStr
  }
}

function daySubLabel(dateStr) {
  try {
    const d = parseISO(dateStr)
    if (isToday(d)) return format(d, 'EEEE, d MMMM')
    return null
  } catch {
    return null
  }
}

export default function AgendaView({
  tasks,
  categories,
  showCompleted,
  getCategoryById,
  onComplete,
  onUncomplete,
  onEdit,
  onDelete,
  onAddForDate,
}) {
  const visibleTasks = useMemo(() => (
    showCompleted ? tasks : tasks.filter(t => !t.completed)
  ), [tasks, showCompleted])

  const grouped = useMemo(() => groupByDate(visibleTasks), [visibleTasks])

  // Build sorted date list: overdue first, then ascending
  const today = todayISO()
  const sortedDates = useMemo(() => {
    return Object.keys(grouped).sort((a, b) => {
      const pastA = a < today
      const pastB = b < today
      if (pastA && !pastB) return -1
      if (!pastA && pastB) return 1
      return a.localeCompare(b)
    })
  }, [grouped, today])

  if (sortedDates.length === 0) {
    return (
      <div className="text-center py-16 text-gray-400">
        <p className="text-sm">No tasks yet. Use the quick-add bar above to create one.</p>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      {sortedDates.map(dateStr => {
        const isOverdueSection = dateStr < today
        const group = grouped[dateStr]

        return (
          <section key={dateStr}>
            {/* Day header */}
            <div className="flex items-baseline justify-between mb-3">
              <div className="flex items-baseline gap-2">
                <h3 className={`text-sm font-semibold uppercase tracking-wide ${
                  isOverdueSection ? 'text-red-500' : isToday(parseISO(dateStr)) ? 'text-indigo-600' : 'text-gray-500'
                }`}>
                  {dayLabel(dateStr)}
                </h3>
                {daySubLabel(dateStr) && (
                  <span className="text-xs text-gray-400">{daySubLabel(dateStr)}</span>
                )}
                {isOverdueSection && (
                  <span className="text-xs text-red-400 font-medium">Overdue</span>
                )}
              </div>
              <button
                onClick={() => onAddForDate(dateStr)}
                className="text-xs text-indigo-500 hover:text-indigo-700 transition-colors"
              >
                + Add
              </button>
            </div>

            <div className="space-y-2">
              {group.map(task => (
                <TaskCard
                  key={task.id}
                  task={task}
                  category={getCategoryById(task.categoryId)}
                  onComplete={onComplete}
                  onUncomplete={onUncomplete}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
              ))}
            </div>
          </section>
        )
      })}
    </div>
  )
}
