import { useState } from 'react'
import { X, Plus, Pencil, Trash2, Check } from 'lucide-react'

const PRESET_COLOURS = [
  '#6366f1','#0ea5e9','#10b981','#f59e0b','#ef4444',
  '#8b5cf6','#ec4899','#14b8a6','#f97316','#64748b',
]

export default function CategoryManager({ categories, onAdd, onUpdate, onDelete, onClose }) {
  const [newName, setNewName] = useState('')
  const [newColour, setNewColour] = useState(PRESET_COLOURS[0])
  const [editingId, setEditingId] = useState(null)
  const [editName, setEditName] = useState('')
  const [editColour, setEditColour] = useState('')

  function handleAdd(e) {
    e.preventDefault()
    if (!newName.trim()) return
    onAdd(newName.trim(), newColour)
    setNewName('')
    setNewColour(PRESET_COLOURS[0])
  }

  function startEdit(cat) {
    setEditingId(cat.id)
    setEditName(cat.name)
    setEditColour(cat.colour)
  }

  function saveEdit(id) {
    if (!editName.trim()) return
    onUpdate(id, { name: editName.trim(), colour: editColour })
    setEditingId(null)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.35)' }}
      onClick={e => { if (e.target === e.currentTarget) onClose() }}
    >
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-gray-100">
          <h2 className="text-base font-semibold text-gray-800">Manage categories</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="px-6 py-5 space-y-3 max-h-96 overflow-y-auto scrollbar-thin">
          {categories.map(cat => (
            <div key={cat.id} className="flex items-center gap-2">
              {editingId === cat.id ? (
                <>
                  <ColourPicker value={editColour} onChange={setEditColour} />
                  <input
                    autoFocus
                    value={editName}
                    onChange={e => setEditName(e.target.value)}
                    onKeyDown={e => { if (e.key === 'Enter') saveEdit(cat.id); if (e.key === 'Escape') setEditingId(null) }}
                    className="flex-1 border border-gray-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
                  />
                  <button onClick={() => saveEdit(cat.id)} className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors">
                    <Check size={14} />
                  </button>
                  <button onClick={() => setEditingId(null)} className="p-1.5 text-gray-400 hover:bg-gray-100 rounded-lg transition-colors">
                    <X size={14} />
                  </button>
                </>
              ) : (
                <>
                  <span className="w-3 h-3 rounded-full flex-shrink-0" style={{ backgroundColor: cat.colour }} />
                  <span className="flex-1 text-sm text-gray-700">{cat.name}</span>
                  <button onClick={() => startEdit(cat)} className="p-1.5 text-gray-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors">
                    <Pencil size={13} />
                  </button>
                  <button onClick={() => onDelete(cat.id)} className="p-1.5 text-gray-400 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors">
                    <Trash2 size={13} />
                  </button>
                </>
              )}
            </div>
          ))}
        </div>

        {/* Add new */}
        <form onSubmit={handleAdd} className="px-6 pb-5 pt-2 border-t border-gray-100 flex items-center gap-2">
          <ColourPicker value={newColour} onChange={setNewColour} />
          <input
            value={newName}
            onChange={e => setNewName(e.target.value)}
            placeholder="New category name"
            className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300"
          />
          <button
            type="submit"
            className="p-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition-colors"
          >
            <Plus size={16} />
          </button>
        </form>
      </div>
    </div>
  )
}

function ColourPicker({ value, onChange }) {
  return (
    <div className="relative flex-shrink-0">
      <span className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer border-2 border-white shadow-sm" style={{ backgroundColor: value }}>
        <input
          type="color"
          value={value}
          onChange={e => onChange(e.target.value)}
          className="absolute inset-0 opacity-0 w-full h-full cursor-pointer rounded-full"
        />
      </span>
    </div>
  )
}
