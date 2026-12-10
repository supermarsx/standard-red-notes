import type { Request } from 'express'

export interface CaldavDiscoveryCopy {
  principals: string
  calendars: string
  todos: string
  dueDates: string
  todosDescription: string
  dueDatesDescription: string
}

const english: CaldavDiscoveryCopy = {
  principals: 'Principals',
  calendars: 'Calendars',
  todos: 'Published Todos',
  dueDates: 'Task Due Dates',
  todosDescription: 'Explicitly published Standard Red Notes todos',
  dueDatesDescription: 'Due dates of published Standard Red Notes tasks',
}

const copyByLanguage: Record<string, CaldavDiscoveryCopy> = {
  'en-US': english,
  'en-GB': english,
  ar: {
    principals: 'المستخدمون',
    calendars: 'التقاويم',
    todos: 'المهام المنشورة',
    dueDates: 'مواعيد استحقاق المهام',
    todosDescription: 'مهام Standard Red Notes المنشورة صراحةً',
    dueDatesDescription: 'مواعيد استحقاق مهام Standard Red Notes المنشورة',
  },
  de: {
    principals: 'Benutzer',
    calendars: 'Kalender',
    todos: 'Veröffentlichte Aufgaben',
    dueDates: 'Fälligkeitstermine für Aufgaben',
    todosDescription: 'Ausdrücklich veröffentlichte Aufgaben aus Standard Red Notes',
    dueDatesDescription: 'Fälligkeitstermine veröffentlichter Aufgaben aus Standard Red Notes',
  },
  es: {
    principals: 'Usuarios',
    calendars: 'Calendarios',
    todos: 'Tareas publicadas',
    dueDates: 'Vencimientos de tareas',
    todosDescription: 'Tareas de Standard Red Notes publicadas explícitamente',
    dueDatesDescription: 'Fechas de vencimiento de las tareas publicadas de Standard Red Notes',
  },
  fr: {
    principals: 'Utilisateurs',
    calendars: 'Calendriers',
    todos: 'Tâches publiées',
    dueDates: 'Échéances des tâches',
    todosDescription: 'Tâches de Standard Red Notes publiées explicitement',
    dueDatesDescription: 'Dates d’échéance des tâches publiées dans Standard Red Notes',
  },
  it: {
    principals: 'Utenti',
    calendars: 'Calendari',
    todos: 'Attività pubblicate',
    dueDates: 'Scadenze delle attività',
    todosDescription: 'Attività di Standard Red Notes pubblicate esplicitamente',
    dueDatesDescription: 'Scadenze delle attività pubblicate di Standard Red Notes',
  },
  ja: {
    principals: 'ユーザー',
    calendars: 'カレンダー',
    todos: '公開済みのタスク',
    dueDates: 'タスクの期限',
    todosDescription: '明示的に公開された Standard Red Notes のタスク',
    dueDatesDescription: '公開された Standard Red Notes のタスクの期限',
  },
  ko: {
    principals: '사용자',
    calendars: '캘린더',
    todos: '게시된 작업',
    dueDates: '작업 마감일',
    todosDescription: '명시적으로 게시된 Standard Red Notes 작업',
    dueDatesDescription: '게시된 Standard Red Notes 작업의 마감일',
  },
  nl: {
    principals: 'Gebruikers',
    calendars: 'Agenda’s',
    todos: 'Gepubliceerde taken',
    dueDates: 'Vervaldata van taken',
    todosDescription: 'Expliciet gepubliceerde taken uit Standard Red Notes',
    dueDatesDescription: 'Vervaldata van gepubliceerde taken uit Standard Red Notes',
  },
  pl: {
    principals: 'Użytkownicy',
    calendars: 'Kalendarze',
    todos: 'Opublikowane zadania',
    dueDates: 'Terminy zadań',
    todosDescription: 'Jawnie opublikowane zadania ze Standard Red Notes',
    dueDatesDescription: 'Terminy opublikowanych zadań ze Standard Red Notes',
  },
  'pt-BR': {
    principals: 'Usuários',
    calendars: 'Calendários',
    todos: 'Tarefas publicadas',
    dueDates: 'Prazos das tarefas',
    todosDescription: 'Tarefas do Standard Red Notes publicadas explicitamente',
    dueDatesDescription: 'Prazos das tarefas publicadas do Standard Red Notes',
  },
  'pt-PT': {
    principals: 'Utilizadores',
    calendars: 'Calendários',
    todos: 'Tarefas publicadas',
    dueDates: 'Prazos das tarefas',
    todosDescription: 'Tarefas do Standard Red Notes publicadas explicitamente',
    dueDatesDescription: 'Prazos das tarefas publicadas do Standard Red Notes',
  },
  ru: {
    principals: 'Пользователи',
    calendars: 'Календари',
    todos: 'Опубликованные задачи',
    dueDates: 'Сроки выполнения задач',
    todosDescription: 'Явно опубликованные задачи из Standard Red Notes',
    dueDatesDescription: 'Сроки выполнения опубликованных задач из Standard Red Notes',
  },
  tr: {
    principals: 'Kullanıcılar',
    calendars: 'Takvimler',
    todos: 'Yayımlanan görevler',
    dueDates: 'Görev bitiş tarihleri',
    todosDescription: 'Standard Red Notes’ta açıkça yayımlanan görevler',
    dueDatesDescription: 'Standard Red Notes’ta yayımlanan görevlerin bitiş tarihleri',
  },
  uk: {
    principals: 'Користувачі',
    calendars: 'Календарі',
    todos: 'Опубліковані завдання',
    dueDates: 'Терміни виконання завдань',
    todosDescription: 'Явно опубліковані завдання зі Standard Red Notes',
    dueDatesDescription: 'Терміни виконання опублікованих завдань зі Standard Red Notes',
  },
  'zh-CN': {
    principals: '用户',
    calendars: '日历',
    todos: '已发布的任务',
    dueDates: '任务截止日期',
    todosDescription: '明确发布的 Standard Red Notes 任务',
    dueDatesDescription: '已发布的 Standard Red Notes 任务的截止日期',
  },
}

const languages = Object.keys(copyByLanguage)

export function caldavDiscoveryCopy(request: Request): { language: string; copy: CaldavDiscoveryCopy } {
  const language = request.acceptsLanguages(...languages) || 'en-US'
  return { language, copy: copyByLanguage[language] }
}
