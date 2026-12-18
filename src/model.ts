export type Query = Record<string, string | number | boolean | null | undefined>;
export type RequestMethod = 'GET' | 'PATCH' | 'POST' | 'DELETE' | 'PUT';

export interface Page<T> {
  data: T[];
  meta: { page: number; total: number; totalPages: number };
}

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: 'ROOT' | 'PROJECT_COORDINATOR' | 'MEMBER' | 'VIEWER';
  organization: { id: string; name: string; timezone: string; weekStartsOn: number } | null;
  permissions: string[];
}

export interface Lookup {
  id: string;
  name: string;
  color: string;
  type?: string;
  category?: string;
}

export interface ProjectRef {
  id: string;
  key: string;
  name: string;
  color: string | null;
}

export interface Project extends ProjectRef {
  description: string | null;
  status: Lookup;
  endDate: string | null;
  isArchived: boolean;
  stats: { progress: number; openTasks: number; overdueTasks: number; totalTasks: number };
  isFavorite?: boolean;
  access?: { canEdit: boolean; canManage: boolean };
}

export interface TaskPreview {
  id: string;
  projectId: string;
  title: string;
  dueDate: string | null;
  status: Lookup;
  priority: Lookup;
  project: ProjectRef;
}

export interface Task extends TaskPreview {
  description: string | null;
  startDate: string | null;
  progress: number;
  estimatedHours: number | null;
  canEdit?: boolean;
  assignees: Pick<User, 'id' | 'firstName' | 'lastName'>[];
  taskList: { id: string; name: string; color: string | null } | null;
}

export interface Dashboard {
  counts: {
    activeProjects: number;
    myOpenTasks: number;
    overdueTasks: number;
    completedThisWeek: number;
  };
  myTasks: TaskPreview[];
  projects: Project[];
  upcomingMilestones: { id: string; name: string; dueDate: string; project: ProjectRef }[];
}

export interface Notice {
  id: string;
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export function displayDate(value: string | null | undefined): string {
  if (!value) return 'No date';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'No date' : date.toLocaleDateString(undefined, {
    month: 'short', day: 'numeric', timeZone: 'UTC',
  });
}

export function dateKey(date = new Date(), timeZone?: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(date);
    const part = (type: string) => parts.find((item) => item.type === type)?.value;
    return `${part('year')}-${part('month')}-${part('day')}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export const workBuckets = ['Past dates', 'Today', 'This week', 'Next week', 'Later', 'Without a date'] as const;

export function workBucket(dueDate: string | null, today: string, weekStart: number) {
  if (!dueDate) return 'Without a date';
  const start = Date.parse(today);
  const days = Math.round((Date.parse(dueDate.slice(0, 10)) - start) / 86_400_000);
  if (days < 0) return 'Past dates';
  if (days === 0) return 'Today';
  const daysLeft = (weekStart + 13 - new Date(start).getUTCDay()) % 7;
  if (days <= daysLeft) return 'This week';
  if (days <= daysLeft + 7) return 'Next week';
  return 'Later';
}
