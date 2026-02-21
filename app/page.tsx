'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { callAIAgent, extractText } from '@/lib/aiAgent'
import {
  FiPlus,
  FiCheck,
  FiTrash2,
  FiEdit2,
  FiMessageSquare,
  FiSearch,
  FiCalendar,
  FiChevronRight,
  FiSend,
  FiX,
  FiFilter,
  FiHome,
  FiList,
  FiFolder,
  FiCheckCircle,
  FiAlertTriangle,
  FiMenu,
  FiMoreVertical,
  FiRefreshCw,
  FiActivity,
  FiTag,
  FiCornerDownRight,
  FiLoader,
} from 'react-icons/fi'

// ─── Constants ───────────────────────────────────────────────────────────────

const AGENT_ID = '69995fe40ab3a50ca2485452'
const STORAGE_KEY = 'taskflow_tasks'
const CHAT_STORAGE_KEY = 'taskflow_chat'
const CATEGORIES_STORAGE_KEY = 'taskflow_categories'

const DEFAULT_CATEGORIES = ['Work', 'Personal', 'Health', 'Learning', 'Finance']

// ─── Types ───────────────────────────────────────────────────────────────────

interface Task {
  id: string
  title: string
  description: string
  dueDate: string
  priority: 'low' | 'medium' | 'high'
  category: string
  completed: boolean
  completedAt?: string
  createdAt: string
}

interface ChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp: string
}

type ViewType = 'dashboard' | 'all' | 'completed' | 'categories'
type FilterType = 'all' | 'today' | 'week'
type PriorityFilter = 'all' | 'high' | 'medium' | 'low'

// ─── Helpers ─────────────────────────────────────────────────────────────────

function generateId(): string {
  return Date.now().toString(36) + Math.random().toString(36).substring(2, 9)
}

function formatDate(dateStr: string): string {
  if (!dateStr) return ''
  const parts = dateStr.split('-')
  if (parts.length !== 3) return dateStr
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  const monthIdx = parseInt(parts[1], 10) - 1
  return `${months[monthIdx] ?? parts[1]} ${parseInt(parts[2], 10)}, ${parts[0]}`
}

function getTodayStr(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function isToday(dateStr: string): boolean {
  if (!dateStr) return false
  return dateStr === getTodayStr()
}

function isThisWeek(dateStr: string): boolean {
  if (!dateStr) return false
  const d = new Date(dateStr + 'T00:00:00')
  const now = new Date()
  const startOfWeek = new Date(now)
  startOfWeek.setDate(now.getDate() - now.getDay())
  startOfWeek.setHours(0, 0, 0, 0)
  const endOfWeek = new Date(startOfWeek)
  endOfWeek.setDate(startOfWeek.getDate() + 7)
  return d >= startOfWeek && d < endOfWeek
}

function isOverdue(dateStr: string): boolean {
  if (!dateStr) return false
  const today = getTodayStr()
  return dateStr < today
}

function getDaysUntil(dateStr: string): number {
  if (!dateStr) return Infinity
  const d = new Date(dateStr + 'T00:00:00')
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  return Math.ceil((d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
}

function priorityColor(p: string): string {
  if (p === 'high') return 'hsl(0 65% 50%)'
  if (p === 'medium') return 'hsl(15 60% 45%)'
  return 'hsl(180 35% 45%)'
}

function priorityLabel(p: string): string {
  if (p === 'high') return 'High'
  if (p === 'medium') return 'Medium'
  return 'Low'
}

function dateOffset(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// ─── Markdown Renderer ──────────────────────────────────────────────────────

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <strong key={i} className="font-semibold">
        {part}
      </strong>
    ) : (
      part
    )
  )
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-1.5">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### '))
          return (
            <h4 key={i} className="font-semibold text-sm mt-3 mb-1">
              {line.slice(4)}
            </h4>
          )
        if (line.startsWith('## '))
          return (
            <h3 key={i} className="font-semibold text-base mt-3 mb-1">
              {line.slice(3)}
            </h3>
          )
        if (line.startsWith('# '))
          return (
            <h2 key={i} className="font-bold text-lg mt-4 mb-2">
              {line.slice(2)}
            </h2>
          )
        if (line.startsWith('- ') || line.startsWith('* '))
          return (
            <li key={i} className="ml-4 list-disc text-sm leading-relaxed">
              {formatInline(line.slice(2))}
            </li>
          )
        if (/^\d+\.\s/.test(line))
          return (
            <li key={i} className="ml-4 list-decimal text-sm leading-relaxed">
              {formatInline(line.replace(/^\d+\.\s/, ''))}
            </li>
          )
        if (!line.trim()) return <div key={i} className="h-1" />
        return (
          <p key={i} className="text-sm leading-relaxed">
            {formatInline(line)}
          </p>
        )
      })}
    </div>
  )
}

// ─── Sample Data ─────────────────────────────────────────────────────────────

function getSampleTasks(): Task[] {
  const today = getTodayStr()
  const yesterday = dateOffset(-1)
  const tomorrow = dateOffset(1)
  const nextWeek = dateOffset(5)
  const threeDaysAgo = dateOffset(-3)

  return [
    { id: generateId(), title: 'Prepare quarterly report', description: 'Compile Q4 metrics and financial summary for stakeholders. Include charts and recommendations.', dueDate: today, priority: 'high', category: 'Work', completed: false, createdAt: threeDaysAgo },
    { id: generateId(), title: 'Morning yoga session', description: '30-minute yoga flow focusing on flexibility and mindfulness.', dueDate: today, priority: 'medium', category: 'Health', completed: false, createdAt: yesterday },
    { id: generateId(), title: 'Review investment portfolio', description: 'Check portfolio allocation and rebalance if needed. Review ETF performance.', dueDate: tomorrow, priority: 'medium', category: 'Finance', completed: false, createdAt: threeDaysAgo },
    { id: generateId(), title: 'Read "Atomic Habits" Chapter 5', description: 'Continue reading and take notes on habit stacking technique.', dueDate: nextWeek, priority: 'low', category: 'Learning', completed: false, createdAt: yesterday },
    { id: generateId(), title: 'Fix login page bug', description: 'The login button is not responsive on mobile Safari. Investigate CSS issue.', dueDate: yesterday, priority: 'high', category: 'Work', completed: false, createdAt: threeDaysAgo },
    { id: generateId(), title: 'Grocery shopping', description: 'Buy vegetables, fruits, chicken, and pantry essentials for the week.', dueDate: tomorrow, priority: 'low', category: 'Personal', completed: false, createdAt: today },
    { id: generateId(), title: 'Update resume', description: 'Add recent project experience and update skills section.', dueDate: nextWeek, priority: 'medium', category: 'Personal', completed: false, createdAt: threeDaysAgo },
    { id: generateId(), title: 'Team standup meeting notes', description: 'Document action items from the daily standup.', dueDate: threeDaysAgo, priority: 'medium', category: 'Work', completed: true, completedAt: threeDaysAgo, createdAt: threeDaysAgo },
    { id: generateId(), title: 'Complete Python tutorial', description: 'Finish sections on decorators and context managers.', dueDate: yesterday, priority: 'low', category: 'Learning', completed: true, completedAt: yesterday, createdAt: threeDaysAgo },
  ]
}

function getSampleMessages(): ChatMessage[] {
  return [
    { id: generateId(), role: 'user', content: 'What should I focus on today?', timestamp: new Date().toISOString() },
    { id: generateId(), role: 'assistant', content: "Based on your task list, I'd recommend focusing on these priorities today:\n\n**High Priority:**\n- **Prepare quarterly report** - This is due today and is high priority. Start with this first thing.\n- **Fix login page bug** - This is overdue! Address it immediately after the report.\n\n**Medium Priority:**\n- **Morning yoga session** - Due today. A quick session can boost your productivity.\n\n**Productivity Tip:** Try the 2-minute rule - if a task takes less than 2 minutes, do it right away rather than scheduling it.", timestamp: new Date().toISOString() },
  ]
}

// ─── ErrorBoundary ───────────────────────────────────────────────────────────

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button
              onClick={() => this.setState({ hasError: false, error: '' })}
              className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm"
            >
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ─── Sub-Components ──────────────────────────────────────────────────────────

function StatCard({
  icon,
  label,
  value,
  accent,
}: {
  icon: React.ReactNode
  label: string
  value: number
  accent: string
}) {
  return (
    <div className="bg-card border border-border rounded-lg p-5 flex items-center gap-4 shadow-sm hover:shadow-md transition-shadow duration-200">
      <div className="w-11 h-11 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: accent + '18', color: accent }}>
        {icon}
      </div>
      <div>
        <p className="text-2xl font-bold font-serif leading-tight" style={{ color: accent }}>
          {value}
        </p>
        <p className="text-xs text-muted-foreground mt-0.5 tracking-wide uppercase">{label}</p>
      </div>
    </div>
  )
}

function TaskModal({
  task,
  categories,
  onSave,
  onClose,
}: {
  task: Task | null
  categories: string[]
  onSave: (t: Task) => void
  onClose: () => void
}) {
  const isEdit = task !== null && task.id !== ''
  const [form, setForm] = useState<Task>(
    task || {
      id: '',
      title: '',
      description: '',
      dueDate: getTodayStr(),
      priority: 'medium',
      category: categories[0] || 'Work',
      completed: false,
      createdAt: new Date().toISOString(),
    }
  )

  const handleSave = () => {
    if (!form.title.trim()) return
    const saved: Task = {
      ...form,
      id: form.id || generateId(),
      createdAt: form.createdAt || new Date().toISOString(),
    }
    onSave(saved)
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-card border border-border rounded-xl p-6 w-full max-w-lg mx-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-lg font-serif font-bold">{isEdit ? 'Edit Task' : 'New Task'}</h2>
          <button onClick={onClose} className="p-1.5 rounded-md hover:bg-muted transition-colors">
            <FiX size={18} />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1.5 uppercase tracking-wider">Title *</label>
            <input
              type="text"
              placeholder="What needs to be done?"
              value={form.title}
              onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
              className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-ring/50 transition-all"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1.5 uppercase tracking-wider">Description</label>
            <textarea
              placeholder="Add details..."
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              rows={3}
              className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-ring/50 resize-none transition-all"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1.5 uppercase tracking-wider">Due Date</label>
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm((prev) => ({ ...prev, dueDate: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-ring/50 transition-all"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1.5 uppercase tracking-wider">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-lg border border-border bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-ring/50 transition-all"
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1.5 uppercase tracking-wider">Priority</label>
            <div className="flex gap-2">
              {(['low', 'medium', 'high'] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => setForm((prev) => ({ ...prev, priority: p }))}
                  className="flex-1 py-2 px-3 rounded-lg text-sm font-medium border transition-all duration-200"
                  style={{
                    backgroundColor: form.priority === p ? priorityColor(p) + '20' : 'transparent',
                    borderColor: form.priority === p ? priorityColor(p) : 'hsl(35 25% 82%)',
                    color: form.priority === p ? priorityColor(p) : 'hsl(30 15% 45%)',
                  }}
                >
                  {priorityLabel(p)}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex gap-3 mt-6">
          <button onClick={onClose} className="flex-1 py-2.5 rounded-lg border border-border text-sm font-medium text-muted-foreground hover:bg-muted transition-colors">
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={!form.title.trim()}
            className="flex-1 py-2.5 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-40"
          >
            {isEdit ? 'Save Changes' : 'Create Task'}
          </button>
        </div>
      </div>
    </div>
  )
}

function TaskCard({
  task,
  onToggle,
  onEdit,
  onDelete,
  onRestore,
}: {
  task: Task
  onToggle: () => void
  onEdit: () => void
  onDelete: () => void
  onRestore?: () => void
}) {
  const [menuOpen, setMenuOpen] = useState(false)
  const days = getDaysUntil(task.dueDate)
  const overdue = !task.completed && isOverdue(task.dueDate)
  const dueToday = !task.completed && isToday(task.dueDate)

  let dueBadgeStyle = 'bg-muted text-muted-foreground'
  if (overdue) dueBadgeStyle = 'bg-red-100 text-red-700'
  else if (dueToday) dueBadgeStyle = 'bg-amber-100 text-amber-700'

  return (
    <div className={`group bg-card border border-border rounded-lg p-4 hover:shadow-md transition-all duration-200 ${task.completed ? 'opacity-70' : ''}`}>
      <div className="flex items-start gap-3">
        <button
          onClick={onToggle}
          className="mt-0.5 flex-shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all duration-200"
          style={{
            borderColor: task.completed ? 'hsl(180 35% 45%)' : 'hsl(35 25% 82%)',
            backgroundColor: task.completed ? 'hsl(180 35% 45%)' : 'transparent',
          }}
        >
          {task.completed && <FiCheck size={12} color="white" />}
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h3 className={`text-sm font-medium leading-snug ${task.completed ? 'line-through text-muted-foreground' : 'text-foreground'}`}>
              {task.title}
            </h3>
            <span
              className="inline-block w-2 h-2 rounded-full flex-shrink-0"
              style={{ backgroundColor: priorityColor(task.priority) }}
              title={priorityLabel(task.priority) + ' priority'}
            />
          </div>

          {task.description && (
            <p className="text-xs text-muted-foreground mt-1 line-clamp-2 leading-relaxed">{task.description}</p>
          )}

          <div className="flex items-center gap-2 mt-2 flex-wrap">
            {task.dueDate && (
              <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full ${dueBadgeStyle}`}>
                <FiCalendar size={10} />
                {overdue ? `${Math.abs(days)}d overdue` : dueToday ? 'Today' : days === 1 ? 'Tomorrow' : formatDate(task.dueDate)}
              </span>
            )}
            <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground">
              <FiTag size={10} />
              {task.category}
            </span>
            {task.completed && task.completedAt && (
              <span className="text-xs text-muted-foreground">
                Done {formatDate(task.completedAt)}
              </span>
            )}
          </div>
        </div>

        <div className="relative flex-shrink-0">
          <button
            onClick={() => setMenuOpen(!menuOpen)}
            className="p-1.5 rounded-md hover:bg-muted transition-colors opacity-0 group-hover:opacity-100"
          >
            <FiMoreVertical size={14} />
          </button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 top-8 z-50 w-36 bg-card border border-border rounded-lg shadow-lg py-1">
                {!task.completed && (
                  <button onClick={() => { onEdit(); setMenuOpen(false) }} className="w-full px-3 py-2 text-left text-sm flex items-center gap-2 hover:bg-muted transition-colors">
                    <FiEdit2 size={13} /> Edit
                  </button>
                )}
                {task.completed && onRestore && (
                  <button onClick={() => { onRestore(); setMenuOpen(false) }} className="w-full px-3 py-2 text-left text-sm flex items-center gap-2 hover:bg-muted transition-colors">
                    <FiRefreshCw size={13} /> Restore
                  </button>
                )}
                <button onClick={() => { onDelete(); setMenuOpen(false) }} className="w-full px-3 py-2 text-left text-sm flex items-center gap-2 hover:bg-muted text-red-600 transition-colors">
                  <FiTrash2 size={13} /> Delete
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function AlertBanner({ tasks }: { tasks: Task[] }) {
  const overdueTasks = Array.isArray(tasks) ? tasks.filter((t) => !t.completed && isOverdue(t.dueDate)) : []
  const todayTasks = Array.isArray(tasks) ? tasks.filter((t) => !t.completed && isToday(t.dueDate)) : []
  const alertCount = overdueTasks.length + todayTasks.length

  if (alertCount === 0) return null

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 mb-4 flex items-start gap-3">
      <FiAlertTriangle className="text-amber-600 flex-shrink-0 mt-0.5" size={18} />
      <div className="text-sm">
        {overdueTasks.length > 0 && (
          <p className="text-amber-800 font-medium">
            {overdueTasks.length} overdue task{overdueTasks.length > 1 ? 's' : ''} need{overdueTasks.length === 1 ? 's' : ''} attention!
          </p>
        )}
        {todayTasks.length > 0 && (
          <p className="text-amber-700">
            {todayTasks.length} task{todayTasks.length > 1 ? 's' : ''} due today.
          </p>
        )}
      </div>
    </div>
  )
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function Page() {
  // ── State ──
  const [tasks, setTasks] = useState<Task[]>([])
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [categories, setCategories] = useState<string[]>(DEFAULT_CATEGORIES)
  const [currentView, setCurrentView] = useState<ViewType>('dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [chatOpen, setChatOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [filterType, setFilterType] = useState<FilterType>('all')
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all')
  const [modalTask, setModalTask] = useState<Task | null>(null)
  const [showModal, setShowModal] = useState(false)
  const [chatInput, setChatInput] = useState('')
  const [chatLoading, setChatLoading] = useState(false)
  const [sampleData, setSampleData] = useState(false)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [newCategoryInput, setNewCategoryInput] = useState('')
  const [showNewCategory, setShowNewCategory] = useState(false)
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null)
  const [mounted, setMounted] = useState(false)

  const chatEndRef = useRef<HTMLDivElement>(null)

  // ── Load from localStorage ──
  useEffect(() => {
    setMounted(true)
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (stored) {
        const parsed = JSON.parse(stored)
        if (Array.isArray(parsed)) setTasks(parsed)
      }
      const storedChat = localStorage.getItem(CHAT_STORAGE_KEY)
      if (storedChat) {
        const parsed = JSON.parse(storedChat)
        if (Array.isArray(parsed)) setChatMessages(parsed)
      }
      const storedCats = localStorage.getItem(CATEGORIES_STORAGE_KEY)
      if (storedCats) {
        const parsed = JSON.parse(storedCats)
        if (Array.isArray(parsed) && parsed.length > 0) setCategories(parsed)
      }
    } catch {
      // ignore parse errors
    }
  }, [])

  // ── Persist tasks ──
  useEffect(() => {
    if (!mounted) return
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks))
  }, [tasks, mounted])

  useEffect(() => {
    if (!mounted) return
    localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(chatMessages))
  }, [chatMessages, mounted])

  useEffect(() => {
    if (!mounted) return
    localStorage.setItem(CATEGORIES_STORAGE_KEY, JSON.stringify(categories))
  }, [categories, mounted])

  // ── Scroll chat ──
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMessages])

  // ── Sample data toggle ──
  useEffect(() => {
    if (!mounted) return
    if (sampleData) {
      setTasks(getSampleTasks())
      setChatMessages(getSampleMessages())
    } else {
      try {
        const stored = localStorage.getItem(STORAGE_KEY)
        if (stored) {
          const parsed = JSON.parse(stored)
          if (Array.isArray(parsed)) {
            setTasks(parsed)
          } else {
            setTasks([])
          }
        } else {
          setTasks([])
        }
        const storedChat = localStorage.getItem(CHAT_STORAGE_KEY)
        if (storedChat) {
          const parsed = JSON.parse(storedChat)
          if (Array.isArray(parsed)) {
            setChatMessages(parsed)
          } else {
            setChatMessages([])
          }
        } else {
          setChatMessages([])
        }
      } catch {
        setTasks([])
        setChatMessages([])
      }
    }
  }, [sampleData, mounted])

  // ── Task CRUD ──
  const saveTask = useCallback((task: Task) => {
    setTasks((prev) => {
      const idx = prev.findIndex((t) => t.id === task.id)
      if (idx >= 0) {
        const copy = [...prev]
        copy[idx] = task
        return copy
      }
      return [...prev, task]
    })
    setShowModal(false)
    setModalTask(null)
  }, [])

  const toggleTask = useCallback((id: string) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === id
          ? {
              ...t,
              completed: !t.completed,
              completedAt: !t.completed ? new Date().toISOString().split('T')[0] : undefined,
            }
          : t
      )
    )
  }, [])

  const deleteTask = useCallback((id: string) => {
    setTasks((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const restoreTask = useCallback((id: string) => {
    setTasks((prev) =>
      prev.map((t) =>
        t.id === id ? { ...t, completed: false, completedAt: undefined } : t
      )
    )
  }, [])

  const addCategory = useCallback(() => {
    const trimmed = newCategoryInput.trim()
    if (trimmed && !categories.includes(trimmed)) {
      setCategories((prev) => [...prev, trimmed])
      setNewCategoryInput('')
      setShowNewCategory(false)
    }
  }, [newCategoryInput, categories])

  // ── Filter tasks ──
  const activeTasks = Array.isArray(tasks) ? tasks.filter((t) => !t.completed) : []
  const completedTasks = Array.isArray(tasks) ? tasks.filter((t) => t.completed) : []

  const filteredTasks = activeTasks.filter((t) => {
    if (searchQuery) {
      const q = searchQuery.toLowerCase()
      if (!(t.title || '').toLowerCase().includes(q) && !(t.description || '').toLowerCase().includes(q)) return false
    }
    if (filterType === 'today' && !isToday(t.dueDate)) return false
    if (filterType === 'week' && !isThisWeek(t.dueDate)) return false
    if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false
    if (currentView === 'categories' && selectedCategory && t.category !== selectedCategory) return false
    return true
  })

  // ── Stats ──
  const dueTodayCount = activeTasks.filter((t) => isToday(t.dueDate)).length
  const overdueCount = activeTasks.filter((t) => isOverdue(t.dueDate)).length
  const completedThisWeekCount = completedTasks.filter((t) => t.completedAt && isThisWeek(t.completedAt)).length

  // ── Build task context for AI ──
  const buildTaskContext = useCallback(() => {
    if (activeTasks.length === 0) return 'The user currently has no active tasks.'
    const lines = activeTasks.map(
      (t) =>
        `- "${t.title}" | Priority: ${t.priority} | Due: ${t.dueDate ? formatDate(t.dueDate) : 'No date'} | Category: ${t.category}${isOverdue(t.dueDate) ? ' [OVERDUE]' : isToday(t.dueDate) ? ' [DUE TODAY]' : ''}`
    )
    return `Current task list (${activeTasks.length} active tasks):\n${lines.join('\n')}`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks])

  // ── Chat with AI ──
  const sendChatMessage = useCallback(async () => {
    const msg = chatInput.trim()
    if (!msg || chatLoading) return

    const userMsg: ChatMessage = {
      id: generateId(),
      role: 'user',
      content: msg,
      timestamp: new Date().toISOString(),
    }
    setChatMessages((prev) => [...prev, userMsg])
    setChatInput('')
    setChatLoading(true)
    setActiveAgentId(AGENT_ID)

    try {
      const context = buildTaskContext()
      const fullMessage = `${context}\n\nUser request: ${msg}`
      const result = await callAIAgent(fullMessage, AGENT_ID)

      let responseText = ''
      if (result.success) {
        responseText = result?.response?.result?.response || extractText(result.response) || 'I received your message but could not generate a detailed response.'
      } else {
        responseText = result.error || 'Sorry, something went wrong. Please try again.'
      }

      const assistantMsg: ChatMessage = {
        id: generateId(),
        role: 'assistant',
        content: responseText,
        timestamp: new Date().toISOString(),
      }
      setChatMessages((prev) => [...prev, assistantMsg])
    } catch {
      const errorMsg: ChatMessage = {
        id: generateId(),
        role: 'assistant',
        content: 'An unexpected error occurred. Please try again.',
        timestamp: new Date().toISOString(),
      }
      setChatMessages((prev) => [...prev, errorMsg])
    } finally {
      setChatLoading(false)
      setActiveAgentId(null)
    }
  }, [chatInput, chatLoading, buildTaskContext])

  // ── Open new task modal ──
  const openNewTask = useCallback(() => {
    setModalTask({
      id: '',
      title: '',
      description: '',
      dueDate: getTodayStr(),
      priority: 'medium',
      category: categories[0] || 'Work',
      completed: false,
      createdAt: new Date().toISOString(),
    })
    setShowModal(true)
  }, [categories])

  const openEditTask = useCallback((task: Task) => {
    setModalTask({ ...task })
    setShowModal(true)
  }, [])

  // ── Navigation items ──
  const navItems: { key: ViewType; label: string; icon: React.ReactNode }[] = [
    { key: 'dashboard', label: 'Dashboard', icon: <FiHome size={16} /> },
    { key: 'all', label: 'All Tasks', icon: <FiList size={16} /> },
    { key: 'completed', label: 'Completed', icon: <FiCheckCircle size={16} /> },
    { key: 'categories', label: 'Categories', icon: <FiFolder size={16} /> },
  ]

  // ── Category task counts ──
  const categoryTaskCounts = categories.reduce<Record<string, number>>((acc, cat) => {
    acc[cat] = activeTasks.filter((t) => t.category === cat).length
    return acc
  }, {})

  if (!mounted) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <FiLoader className="animate-spin text-primary" size={24} />
      </div>
    )
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground flex flex-col font-sans" style={{ lineHeight: '1.65' }}>
        {/* ── Header ── */}
        <header className="h-14 border-b border-border bg-card flex items-center px-4 gap-3 flex-shrink-0 z-30 relative">
          <button onClick={() => setSidebarOpen(!sidebarOpen)} className="p-1.5 rounded-md hover:bg-muted transition-colors lg:hidden">
            <FiMenu size={18} />
          </button>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center shadow-sm">
              <FiCheckCircle size={15} className="text-primary-foreground" />
            </div>
            <h1 className="text-base font-serif font-bold tracking-tight hidden sm:block">TaskFlow</h1>
          </div>

          <div className="flex-1 max-w-md mx-4">
            <div className="relative">
              <FiSearch size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search tasks..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring/50 transition-all"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <span className="text-xs text-muted-foreground hidden sm:inline whitespace-nowrap">Sample Data</span>
              <div className="relative inline-block">
                <input type="checkbox" checked={sampleData} onChange={() => setSampleData(!sampleData)} className="sr-only" />
                <div className={`w-9 h-5 rounded-full transition-colors duration-200 ${sampleData ? 'bg-primary' : 'bg-muted'}`} onClick={() => setSampleData(!sampleData)}>
                  <div className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200 ${sampleData ? 'translate-x-4' : ''}`} />
                </div>
              </div>
            </label>

            <button
              onClick={openNewTask}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition-opacity"
            >
              <FiPlus size={14} />
              <span className="hidden sm:inline">Add Task</span>
            </button>

            <button
              onClick={() => setChatOpen(!chatOpen)}
              className={`p-2 rounded-lg transition-colors ${chatOpen ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}
              title="AI Assistant"
            >
              <FiMessageSquare size={16} />
            </button>
          </div>
        </header>

        <div className="flex flex-1 overflow-hidden">
          {/* ── Sidebar ── */}
          {sidebarOpen && (
            <div className="fixed inset-0 bg-black/20 z-20 lg:hidden" onClick={() => setSidebarOpen(false)} />
          )}
          <aside
            className={`flex-shrink-0 border-r border-border bg-card flex flex-col transition-all duration-300 z-20 ${sidebarOpen ? 'w-56 fixed lg:relative inset-y-0 left-0 top-14 lg:top-0' : 'w-0 lg:w-0'} overflow-hidden`}
          >
            <nav className="p-3 space-y-1 flex-1">
              {navItems.map((item) => (
                <button
                  key={item.key}
                  onClick={() => {
                    setCurrentView(item.key)
                    setSelectedCategory(null)
                    setFilterType('all')
                    setPriorityFilter('all')
                    if (window.innerWidth < 1024) setSidebarOpen(false)
                  }}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${currentView === item.key ? 'bg-primary/10 text-primary' : 'text-foreground hover:bg-muted'}`}
                  title={item.label}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              ))}

              {currentView === 'categories' && (
                <div className="pt-3 mt-3 border-t border-border">
                  <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider mb-2 px-1">Categories</p>
                  <div className="space-y-0.5">
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        onClick={() => {
                          setSelectedCategory(selectedCategory === cat ? null : cat)
                          if (window.innerWidth < 1024) setSidebarOpen(false)
                        }}
                        className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm transition-colors ${selectedCategory === cat ? 'bg-primary/10 text-primary' : 'hover:bg-muted text-foreground'}`}
                      >
                        <span>{cat}</span>
                        <span className="text-xs text-muted-foreground">{categoryTaskCounts[cat] ?? 0}</span>
                      </button>
                    ))}
                  </div>
                  {showNewCategory ? (
                    <div className="flex gap-1 mt-2">
                      <input
                        type="text"
                        value={newCategoryInput}
                        onChange={(e) => setNewCategoryInput(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && addCategory()}
                        placeholder="New category"
                        className="flex-1 px-2 py-1.5 text-xs border border-border rounded-md bg-background focus:outline-none focus:ring-1 focus:ring-ring/50"
                        autoFocus
                      />
                      <button onClick={addCategory} className="p-1.5 rounded-md bg-primary text-primary-foreground">
                        <FiPlus size={12} />
                      </button>
                      <button onClick={() => { setShowNewCategory(false); setNewCategoryInput('') }} className="p-1.5 rounded-md hover:bg-muted">
                        <FiX size={12} />
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => setShowNewCategory(true)}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-muted-foreground hover:bg-muted transition-colors mt-1"
                    >
                      <FiPlus size={12} /> Add category
                    </button>
                  )}
                </div>
              )}
            </nav>

            {/* Agent Info */}
            <div className="px-3 pb-3">
              <div className="border-t border-border pt-3">
                <div className="flex items-center gap-2 px-2 py-1.5">
                  <div className={`w-2 h-2 rounded-full flex-shrink-0 ${activeAgentId ? 'bg-green-500 animate-pulse' : 'bg-muted-foreground/40'}`} />
                  <div className="min-w-0">
                    <p className="text-xs font-medium truncate">Task Assistant</p>
                    <p className="text-[10px] text-muted-foreground">
                      {activeAgentId ? 'Processing...' : 'Ready'}
                    </p>
                  </div>
                  <FiActivity size={12} className="text-muted-foreground ml-auto flex-shrink-0" />
                </div>
              </div>
            </div>
          </aside>

          {/* ── Main Content ── */}
          <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
            {/* Dashboard View */}
            {(currentView === 'dashboard' || currentView === 'all' || currentView === 'categories') && (
              <div className="max-w-4xl mx-auto">
                {currentView === 'dashboard' && (
                  <>
                    <div className="mb-6">
                      <h2 className="text-xl font-serif font-bold">Dashboard</h2>
                      <p className="text-sm text-muted-foreground mt-0.5">Your productivity overview at a glance.</p>
                    </div>

                    <AlertBanner tasks={tasks} />

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
                      <StatCard icon={<FiCalendar size={20} />} label="Due Today" value={dueTodayCount} accent="hsl(15 60% 45%)" />
                      <StatCard icon={<FiAlertTriangle size={20} />} label="Overdue" value={overdueCount} accent="hsl(0 65% 50%)" />
                      <StatCard icon={<FiCheckCircle size={20} />} label="Done This Week" value={completedThisWeekCount} accent="hsl(180 35% 45%)" />
                    </div>
                  </>
                )}

                {currentView === 'all' && (
                  <div className="mb-6">
                    <h2 className="text-xl font-serif font-bold">All Tasks</h2>
                    <p className="text-sm text-muted-foreground mt-0.5">{activeTasks.length} active task{activeTasks.length !== 1 ? 's' : ''}.</p>
                  </div>
                )}

                {currentView === 'categories' && (
                  <div className="mb-6">
                    <h2 className="text-xl font-serif font-bold">
                      {selectedCategory ? selectedCategory : 'Categories'}
                    </h2>
                    <p className="text-sm text-muted-foreground mt-0.5">
                      {selectedCategory
                        ? `${filteredTasks.length} task${filteredTasks.length !== 1 ? 's' : ''} in ${selectedCategory}`
                        : 'Browse tasks by category.'}
                    </p>
                  </div>
                )}

                {/* Filter Bar */}
                <div className="flex flex-wrap items-center gap-2 mb-4">
                  <div className="flex items-center gap-0.5 bg-card border border-border rounded-lg p-1">
                    {(['all', 'today', 'week'] as FilterType[]).map((f) => (
                      <button
                        key={f}
                        onClick={() => setFilterType(f)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${filterType === f ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                      >
                        {f === 'all' ? 'All' : f === 'today' ? 'Today' : 'This Week'}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-0.5 bg-card border border-border rounded-lg p-1">
                    <FiFilter size={12} className="text-muted-foreground ml-2 mr-1" />
                    {(['all', 'high', 'medium', 'low'] as PriorityFilter[]).map((p) => (
                      <button
                        key={p}
                        onClick={() => setPriorityFilter(p)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${priorityFilter === p ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                      >
                        {p === 'all' ? 'All' : priorityLabel(p)}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Category grid when no specific category selected */}
                {currentView === 'categories' && !selectedCategory && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-6">
                    {categories.map((cat) => {
                      const count = categoryTaskCounts[cat] ?? 0
                      return (
                        <button
                          key={cat}
                          onClick={() => setSelectedCategory(cat)}
                          className="bg-card border border-border rounded-lg p-4 text-left hover:shadow-md transition-all group"
                        >
                          <div className="flex items-center justify-between mb-2">
                            <FiFolder size={18} className="text-primary" />
                            <span className="text-xs text-muted-foreground">{count} task{count !== 1 ? 's' : ''}</span>
                          </div>
                          <h3 className="text-sm font-medium group-hover:text-primary transition-colors">{cat}</h3>
                        </button>
                      )
                    })}
                  </div>
                )}

                {/* Task List */}
                {(currentView !== 'categories' || selectedCategory) && (
                  <>
                    {filteredTasks.length === 0 ? (
                      <div className="bg-card border border-border rounded-lg p-12 text-center">
                        <FiList size={36} className="mx-auto text-muted-foreground/40 mb-3" />
                        <h3 className="text-sm font-medium text-muted-foreground mb-1">
                          {searchQuery ? 'No matching tasks' : activeTasks.length === 0 ? 'No tasks yet' : 'No tasks match these filters'}
                        </h3>
                        <p className="text-xs text-muted-foreground/70 mb-4">
                          {activeTasks.length === 0
                            ? 'Create your first task to get started, or toggle Sample Data to explore the app.'
                            : 'Try adjusting your filters or search query.'}
                        </p>
                        {activeTasks.length === 0 && (
                          <button
                            onClick={openNewTask}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:opacity-90 transition-opacity"
                          >
                            <FiPlus size={14} /> Create Task
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {filteredTasks
                          .sort((a, b) => {
                            const priorityOrder: Record<string, number> = { high: 0, medium: 1, low: 2 }
                            const pa = priorityOrder[a.priority] ?? 1
                            const pb = priorityOrder[b.priority] ?? 1
                            if (pa !== pb) return pa - pb
                            return getDaysUntil(a.dueDate) - getDaysUntil(b.dueDate)
                          })
                          .map((task) => (
                            <TaskCard
                              key={task.id}
                              task={task}
                              onToggle={() => toggleTask(task.id)}
                              onEdit={() => openEditTask(task)}
                              onDelete={() => deleteTask(task.id)}
                            />
                          ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* Completed View */}
            {currentView === 'completed' && (
              <div className="max-w-4xl mx-auto">
                <div className="mb-6">
                  <h2 className="text-xl font-serif font-bold">Completed Tasks</h2>
                  <p className="text-sm text-muted-foreground mt-0.5">{completedTasks.length} completed task{completedTasks.length !== 1 ? 's' : ''}.</p>
                </div>

                {completedTasks.length > 0 && (
                  <div className="bg-card border border-border rounded-lg p-4 mb-4 flex items-center gap-4">
                    <div className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0" style={{ backgroundColor: 'hsl(180 35% 45% / 0.12)', color: 'hsl(180 35% 45%)' }}>
                      <FiCheckCircle size={20} />
                    </div>
                    <div>
                      <p className="text-sm font-medium">{completedTasks.length} task{completedTasks.length !== 1 ? 's' : ''} completed</p>
                      <p className="text-xs text-muted-foreground">
                        {completedThisWeekCount} this week
                      </p>
                    </div>
                  </div>
                )}

                {completedTasks.length === 0 ? (
                  <div className="bg-card border border-border rounded-lg p-12 text-center">
                    <FiCheckCircle size={36} className="mx-auto text-muted-foreground/40 mb-3" />
                    <h3 className="text-sm font-medium text-muted-foreground mb-1">No completed tasks yet</h3>
                    <p className="text-xs text-muted-foreground/70">Complete tasks and they will appear here.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {completedTasks
                      .sort((a, b) => {
                        const aTime = a.completedAt ? new Date(a.completedAt + 'T00:00:00').getTime() : 0
                        const bTime = b.completedAt ? new Date(b.completedAt + 'T00:00:00').getTime() : 0
                        return bTime - aTime
                      })
                      .map((task) => (
                        <TaskCard
                          key={task.id}
                          task={task}
                          onToggle={() => toggleTask(task.id)}
                          onEdit={() => {}}
                          onDelete={() => deleteTask(task.id)}
                          onRestore={() => restoreTask(task.id)}
                        />
                      ))}
                  </div>
                )}
              </div>
            )}
          </main>

          {/* ── AI Chat Panel ── */}
          <div
            className={`flex-shrink-0 border-l border-border bg-card transition-all duration-300 flex flex-col ${chatOpen ? 'w-80 lg:w-96' : 'w-0'} overflow-hidden`}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-border flex-shrink-0 min-w-[320px] lg:min-w-[384px]">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center">
                  <FiMessageSquare size={13} className="text-primary" />
                </div>
                <div>
                  <h3 className="text-sm font-serif font-bold">AI Assistant</h3>
                  <p className="text-[10px] text-muted-foreground">Task prioritization & tips</p>
                </div>
              </div>
              <button onClick={() => setChatOpen(false)} className="p-1.5 rounded-md hover:bg-muted transition-colors">
                <FiChevronRight size={16} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 min-w-[320px] lg:min-w-[384px]">
              {chatMessages.length === 0 && (
                <div className="text-center pt-12 px-4">
                  <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-3">
                    <FiCornerDownRight size={20} className="text-primary" />
                  </div>
                  <h4 className="text-sm font-medium mb-1">How can I help?</h4>
                  <p className="text-xs text-muted-foreground leading-relaxed px-2 mb-4">
                    Ask me to prioritize your tasks, suggest reminders, break down complex tasks, or give productivity tips.
                  </p>
                  <div className="space-y-2">
                    {['What should I focus on today?', 'Help me prioritize my tasks', 'Give me a productivity tip'].map((suggestion) => (
                      <button
                        key={suggestion}
                        onClick={() => setChatInput(suggestion)}
                        className="block w-full text-left px-3 py-2 rounded-lg border border-border text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {Array.isArray(chatMessages) && chatMessages.map((msg) => (
                <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                  <div
                    className={`max-w-[85%] rounded-xl px-3.5 py-2.5 ${msg.role === 'user' ? 'bg-primary text-primary-foreground rounded-br-md' : 'bg-muted text-foreground rounded-bl-md'}`}
                  >
                    {msg.role === 'assistant' ? renderMarkdown(msg.content || '') : <p className="text-sm leading-relaxed">{msg.content}</p>}
                    <p className={`text-[10px] mt-1.5 ${msg.role === 'user' ? 'text-primary-foreground/60' : 'text-muted-foreground/60'}`}>
                      {msg.timestamp ? new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                    </p>
                  </div>
                </div>
              ))}

              {chatLoading && (
                <div className="flex justify-start">
                  <div className="bg-muted rounded-xl rounded-bl-md px-4 py-3 flex items-center gap-2">
                    <FiLoader size={14} className="animate-spin text-primary" />
                    <span className="text-xs text-muted-foreground">Thinking...</span>
                  </div>
                </div>
              )}

              <div ref={chatEndRef} />
            </div>

            <div className="p-3 border-t border-border flex-shrink-0 min-w-[320px] lg:min-w-[384px]">
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Ask about your tasks..."
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault()
                      sendChatMessage()
                    }
                  }}
                  className="flex-1 px-3 py-2.5 rounded-lg border border-border bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring/50 transition-all"
                  disabled={chatLoading}
                />
                <button
                  onClick={sendChatMessage}
                  disabled={chatLoading || !chatInput.trim()}
                  className="p-2.5 rounded-lg bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-40 flex-shrink-0"
                >
                  {chatLoading ? <FiLoader size={16} className="animate-spin" /> : <FiSend size={16} />}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* ── Task Modal ── */}
        {showModal && (
          <TaskModal
            task={modalTask}
            categories={categories}
            onSave={saveTask}
            onClose={() => {
              setShowModal(false)
              setModalTask(null)
            }}
          />
        )}
      </div>
    </ErrorBoundary>
  )
}
