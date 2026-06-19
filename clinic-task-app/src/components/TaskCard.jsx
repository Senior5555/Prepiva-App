import { useState } from 'react'
import { Pencil, Trash2, RotateCcw } from 'lucide-react'
import { PRIORITY_COLOURS, RECUR_LABELS } from '../data/defaults.js'

export default function TaskCard({ task, category, onComplete, onUncomplete, onEdit, onDelete }) {
  const [confirming, setConfirming] = useState(false)
  const pc = PRIORITY_COLOURS[task.priority] ?? PRIORITY_COLOURS.Low

  function handleDelete() {
    if (confirming) {
      onDelete(task.id)
    } else {
      setConfirming(true)
      setTimeout(() => setConfirming(false), 2500)
    }
  }

  return (
    <div className={`flex gap-3 p-3 rounded-xl border transition-all ${
      task.completed
        ? 'border-gray-100 bg-gray-50 opacity-60'
        : 'border-gray-200 bg-white shadow-sm'
    }`}>
      {/* Checkbox — large tap target on mobile */}
      <button
        onClick={() => task.completed ? onUncomplete(task.id) : onComplete(task.id)}
        className={`mt-0.5 flex-shrink-0 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${
          task.completed
            ? 'bg-indigo-500 border-indigo-500'
            : 'border-gray-300 hover:border-indigo-400'
        }`}
        title={task.completed ? 'Mark incomplete' : 'Mark complete'}
      >
        {task.completed && (
          <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 12 12">
            <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
          </svg>
        )}
      </button>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-start gap-1.5 mb-0.5">
          <span className={`text-sm font-medium leading-snug ${task.completed ? 'line-through text-gray-400' : 'text-gray-800'}`}>
            {task.title}
          </span>

          {/* Priority badge */}
          <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium ${pc.bg} ${pc.text}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${pc.dot}`} />
            {task.priority}
          </span>

          {/* Category tag */}
          {category && (
            <span
              className="inline-block px-1.5 py-0.5 rounded text-xs font-medium text-white"
              style={{ backgroundColor: category.colour }}
            >
              {category.name}
            </span>
          )}

          {/* Recurrence badge */}
          {task.recurType && task.recurType !== 'none' && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs text-indigo-600 bg-indigo-50">
              <RotateCcw size={10} />
              {RECUR_LABELS[task.recurType]}
            </span>
          )}
        </div>

        {task.time && (
          <p className="text-xs text-gray-400 mt-0.5">{formatTime(task.time)}</p>
        )}

        {task.notes && (
          <p className="text-xs text-gray-500 mt-1 leading-relaxed">{task.notes}</p>
        )}
      </div>

      {/* Actions — always visible on mobile, no hover required */}
      <div className="flex items-start gap-1 flex-shrink-0">
        <button
          onClick={() => onEdit(task)}
          className="p-2 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 active:bg-indigo-100 rounded-lg transition-colors"
          title="Edit"
        >
          <Pencil size={15} />
        </button>
        <button
          onClick={handleDelete}
          className={`p-2 rounded-lg transition-colors ${
            confirming
              ? 'text-red-600 bg-red-50'
              : 'text-gray-400 hover:text-red-500 hover:bg-red-50 active:bg-red-100'
          }`}
          title={confirming ? 'Tap again to confirm delete' : 'Delete'}
        >
          <Trash2 size={15} />
        </button>
      </div>
    </div>
  )
}

function formatTime(timeStr) {
  if (!timeStr) return ''
  const [h, m] = timeStr.split(':').map(Number)
  const period = h >= 12 ? 'pm' : 'am'
  const hour = h % 12 || 12
  return `${hour}:${String(m).padStart(2, '0')} ${period}`
}
