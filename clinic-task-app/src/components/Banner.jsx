import { AlertTriangle, Clock } from 'lucide-react'
import { isOverdue, isDueToday } from '../utils/dateUtils.js'

export default function Banner({ tasks, onTaskClick }) {
  const overdue = tasks.filter(isOverdue)
  const dueToday = tasks.filter(t => isDueToday(t) && !isOverdue(t))

  if (overdue.length === 0 && dueToday.length === 0) return null

  return (
    <div className="space-y-2 mb-4">
      {overdue.length > 0 && (
        <div className="flex items-center gap-3 bg-red-50 border border-red-200 rounded-xl px-4 py-3">
          <AlertTriangle size={16} className="text-red-500 flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <span className="text-sm font-medium text-red-700">
              {overdue.length} overdue {overdue.length === 1 ? 'task' : 'tasks'}
            </span>
            <span className="text-sm text-red-500 ml-2">
              {overdue.slice(0, 3).map(t => t.title).join(', ')}
              {overdue.length > 3 ? ` +${overdue.length - 3} more` : ''}
            </span>
          </div>
        </div>
      )}

      {dueToday.length > 0 && (
        <div className="flex items-center gap-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
          <Clock size={16} className="text-amber-500 flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <span className="text-sm font-medium text-amber-700">
              {dueToday.length} due today
            </span>
            <span className="text-sm text-amber-500 ml-2">
              {dueToday.slice(0, 3).map(t => t.title).join(', ')}
              {dueToday.length > 3 ? ` +${dueToday.length - 3} more` : ''}
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
