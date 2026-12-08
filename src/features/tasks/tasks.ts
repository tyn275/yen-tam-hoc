import { supabase } from '../../lib/supabase'

export type TaskFilter = 'all' | 'pending' | 'completed'

export interface TaskItem {
  id: string
  title: string
  due_at: string | null
  notify_at: string | null
  subject_name: string | null
  note: string | null
  completed_at: string | null
  important: boolean
  remind_minutes: number | null
  created_at: string
}

export interface TaskInput {
  title: string
  important: boolean
  notifyAt: string | null
  dueAtIso: string | null
  subjectName?: string
  note?: string
}

export interface TaskStatusResult {
  changed: boolean
  completedAt: string | null
  pointsDelta: number
  badgeEarned: boolean
}

const TASK_COLUMNS = 'id,title,due_at,subject_name,note,completed_at,created_at,important,remind_minutes,notify_at'

export async function listTasks(userId: string, selectedId?: string) {
  let query = supabase
    .from('tasks')
    .select(TASK_COLUMNS)
    .eq('user_id', userId)
    .is('deleted_at', null)
    .order('due_at', { ascending: true })
    .order('created_at', { ascending: false })
    .order('id')
  if (selectedId) query = query.eq('id', selectedId)
  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as TaskItem[]
}

export async function createTask(input: TaskInput) {
  const { data, error } = await supabase
    .from('tasks')
    .insert({
      title: input.title.trim(),
      due_at: input.dueAtIso,
      important: input.important,
      notify_at: input.notifyAt,
      remind_minutes: null,
      subject_name: input.subjectName?.trim() || null,
      note: input.note?.trim() || null,
    })
    .select(TASK_COLUMNS)
    .single()
  if (error) throw error
  return data as TaskItem
}

export async function updateTask(taskId: string, input: TaskInput) {
  const { data, error } = await supabase
    .from('tasks')
    .update({
      title: input.title.trim(),
      due_at: input.dueAtIso,
      important: input.important,
      notify_at: input.notifyAt,
      remind_minutes: null,
      subject_name: input.subjectName?.trim() || null,
      note: input.note?.trim() || null,
    })
    .eq('id', taskId)
    .is('completed_at', null)
    .is('deleted_at', null)
    .select(TASK_COLUMNS)
    .single()
  if (error) throw error
  return data as TaskItem
}

export async function deleteTask(taskId: string) {
  const { error } = await supabase.rpc('delete_task', { p_task_id: taskId })
  if (error) throw error
}

export async function setTaskCompleted(
  taskId: string,
  completed: boolean,
): Promise<TaskStatusResult> {
  const { data, error } = await supabase.rpc('set_task_completed', {
    p_task_id: taskId,
    p_completed: completed,
  })
  if (error) throw error

  if (data && typeof data === 'object' && 'changed' in data) {
    const payload = data as Record<string, unknown>
    return {
      changed: Boolean(payload.changed),
      completedAt: payload.completedAt ? String(payload.completedAt) : null,
      pointsDelta: Number(payload.pointsDelta ?? 0),
      badgeEarned: Boolean(payload.badgeEarned),
    }
  }

  return {
    changed: true,
    completedAt: completed ? new Date().toISOString() : null,
    pointsDelta: completed ? 20 : -20,
    badgeEarned: false,
  }
}
