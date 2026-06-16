import { useState } from 'react'
import { CalendarDays, List, Settings, Eye, EyeOff } from 'lucide-react'
import { todayISO } from '../utils/dateUtils.js'

export default function Header({
  view,
  onViewChange,
  showCompleted,
  onToggleCompleted,
  onQuickAdd,
  onOpenCategories,
}) {
  const [quickTitle, setQuickTitle] = useState('')

  function handleQuickAdd(e) {
    e.preventDefault()
    const title = quickTitle.trim()
    if (!title) return
    onQuickAdd(title, todayISO())
    setQuickTitle('')
  }

  return (
    <header className="bg-white border-b border-gray-100 sticky top-0 z-30">
      <div className="max-w-6xl mx-auto px-6">
        {/* Top bar */}
        <div className="flex items-center justify-between py-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 bg-indigo-600 rounded-xl flex items-center justify-center">
              <CalendarDays size={16} className="text-white" />
            </div>
            <div>
              <h1 className="text-base font-bold text-gray-900 leading-none">Clinic Planner</h1>
              <p className="text-xs text-gray-400 leading-none mt-0.5">Your private, offline workspace</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Show/hide completed */}
            <button
              onClick={onToggleCompleted}
              title={showCompleted ? 'Hide completed tasks' : 'Show completed tasks'}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
            >
              {showCompleted ? <EyeOff size={14} /> : <Eye size={14} />}
              <span className="hidden sm:inline">{showCompleted ? 'Hide done' : 'Show done'}</span>
            </button>

            {/* Categories */}
            <button
              onClick={onOpenCategories}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs text-gray-500 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors"
              title="Manage categories"
            >
              <Settings size={14} />
              <span className="hidden sm:inline">Categories</span>
            </button>

            {/* View toggle */}
            <div className="flex bg-gray-100 rounded-xl p-1 gap-1">
              <button
                onClick={() => onViewChange('agenda')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                  view === 'agenda'
                    ? 'bg-white text-indigo-600 shadow-sm'
                    : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                <List size={13} />
                Agenda
              </button>
              <button
                onClick={() => onViewChange('calendar')}
                className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-all ${
                  view === 'calendar'
                    ? 'bg-white text-indigo-600 shadow-sm'
                    : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                <CalendarDays size={13} />
                Calendar
              </button>
            </div>
          </div>
        </div>

        {/* Quick add bar */}
        <div className="pb-3">
          <form onSubmit={handleQuickAdd}>
            <div className="flex gap-2 items-center bg-gray-50 border border-gray-200 rounded-xl px-4 py-2.5 focus-within:border-indigo-300 focus-within:ring-2 focus-within:ring-indigo-100 transition-all">
              <span className="text-gray-400 text-sm select-none">+</span>
              <input
                type="text"
                value={quickTitle}
                onChange={e => setQuickTitle(e.target.value)}
                placeholder="Quick add a task and press Enter to save on today..."
                className="flex-1 bg-transparent text-sm text-gray-800 placeholder-gray-400 focus:outline-none"
              />
              {quickTitle && (
                <button
                  type="submit"
                  className="text-xs text-indigo-500 font-medium hover:text-indigo-700 transition-colors"
                >
                  Add
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </header>
  )
}
