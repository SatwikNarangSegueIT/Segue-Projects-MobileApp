import { View } from 'react-native';
import { URL } from 'react-native-url-polyfill';
import { AppearanceSettings, Automations, CustomFields, Feedback, Organization, Organizations, PlatformAdmins, PlatformOrganization, PlatformOverview, Workflow } from './admin';
import { origin, projectPath } from './links';
import { Collection, labelize, line, person, showDate, val } from './native-data';
import { Calendar, Board, Gantt, Issues, IssueDetails, Milestones, ProjectsEditor, ProjectSettings, Reports, Summary, TaskEditor, TaskGroups, type Context } from './planning';
import { Discussion, GoalHistory, Invitations, Messages, People, PersonDetails, Profile, TimeReview, WorkspaceSearch } from './people';
import { Goals, Timesheets } from './productivity';
import { ProjectScreen, Scroll } from './screens';
import { Button, Heading, Info, styles } from './ui';

export function Workspace({ path, ...props }: Context & { path: string }) {
  const url = new URL(path, origin);
  const route = url.pathname.replace(/\/$/, '') || '/';
  const project = /^\/projects\/([\w-]+)(?:\/([\w-]+))?$/.exec(route);
  const issueId = url.searchParams.get('issueId');
  const taskId = url.searchParams.get('taskId');
  if (project) {
    const [, projectId, section] = project;
    const scoped = { ...props, projectId };
    if (issueId && /^[\w-]+$/.test(issueId)) return <IssueDetails {...scoped} issueId={issueId} />;
    if (taskId && /^[\w-]+$/.test(taskId)) return <TaskEditor {...scoped} taskId={taskId} />;
    if (!section || section === 'tasks') return <ProjectScreen {...scoped} id={projectId} />;
    switch (section) {
      case 'overview': return <Summary {...scoped} />;
      case 'board': return <Board {...scoped} />;
      case 'gantt': return <Gantt {...scoped} />;
      case 'calendar': return <Calendar {...scoped} initialDate={url.searchParams.get('date') ?? undefined} />;
      case 'milestones': return <Milestones {...scoped} />;
      case 'issues': return <Issues {...scoped} />;
      case 'workload': return <Reports {...scoped} />;
      case 'timesheets': return <TimeReview {...scoped} />;
      case 'activity': return <Activity {...scoped} />;
      case 'automations': return <Automations {...scoped} />;
      case 'settings': return <ProjectSettings {...scoped} />;
      case 'groups': return <TaskGroups {...scoped} />;
      case 'custom-fields': return <CustomFields {...scoped} />;
    }
  }

  const entity = /^\/(tasks|issues|people|messages|platform\/organizations)\/([\w-]+)(?:\/([\w-]+))?$/.exec(route);
  if (entity) {
    const [, type, id, section] = entity;
    if (section === 'comments' && (type === 'tasks' || type === 'issues')) {
      return <Discussion {...props} id={id} target={type === 'tasks' ? 'task' : 'issue'} />;
    }
    if (type === 'issues') return <IssueDetails {...props} issueId={id} />;
    if (type === 'people') return <PersonDetails {...props} id={id} />;
    if (type === 'messages') return <Discussion {...props} id={id} target="conversation" name={url.searchParams.get('name') ?? undefined} />;
    if (type === 'platform/organizations') return <PlatformOrganization {...props} id={id} />;
    const projectId = url.searchParams.get('projectId');
    if (type === 'tasks' && projectId && /^[\w-]+$/.test(projectId)) {
      if (section === 'custom-fields') return <CustomFields {...props} projectId={projectId} taskId={id} />;
      return <TaskEditor {...props} projectId={projectId} taskId={id} />;
    }
  }

  switch (route) {
    case '/': case '/home': return <Summary {...props} />;
    case '/projects': return <ProjectsEditor {...props} />;
    case '/my-work': return <MyWorkViews {...props} />;
    case '/calendar': return <Calendar {...props} initialDate={url.searchParams.get('date') ?? undefined} />;
    case '/messages': {
      const c = url.searchParams.get('c');
      return c && /^[\w-]+$/.test(c) ? <Discussion {...props} id={c} target="conversation" /> : <Messages {...props} />;
    }
    case '/people': return <People {...props} />;
    case '/search': return <WorkspaceSearch {...props} />;
    case '/timesheets': return <TimeReview {...props} />;
    case '/timesheets/mine': return <Timesheets {...props} />;
    case '/daily-goals': return <GoalHistory {...props} />;
    case '/daily-goals/today': return <Goals {...props} />;
    case '/reports': return <Reports {...props} />;
    case '/feedback': return <Feedback {...props} />;
    case '/profile': case '/platform/profile': return <Profile {...props} />;
    case '/settings': case '/settings/organization': return <Organization {...props} />;
    case '/settings/workflow': return <Workflow {...props} />;
    case '/settings/users': return <People {...props} settings />;
    case '/settings/invitations': case '/platform/invitations': return <Invitations {...props} />;
    case '/settings/appearance': case '/platform/appearance': return <AppearanceSettings />;
    case '/platform': return <PlatformOverview {...props} />;
    case '/platform/organizations': return <Organizations {...props} />;
    case '/platform/admins': return <PlatformAdmins {...props} />;
    case '/platform/feedback': return <Feedback {...props} admin />;
    case '/my-work/issues': return <Issues {...props} mine />;
    case '/my-work/calendar': return <Calendar {...props} mine />;
  }
  return <Scroll><Info text="This link couldn’t be opened in Segue Project." /></Scroll>;
}

function MyWorkViews({ go, open }: Context) {
  return <Scroll>
    <Heading>My work</Heading>
    <View style={styles.buttons}>
      <Button label="Tasks" onPress={() => open({ kind: 'work' })} />
      <Button label="Issues" onPress={() => go('/my-work/issues')} />
      <Button label="My calendar" onPress={() => go('/my-work/calendar')} />
    </View>
  </Scroll>;
}

function Activity({ request, projectId, go }: Context) {
  return <Collection title="Activity" path="/activities" request={request} paged query={{ projectId }}
    itemTitle={(row) => val(row, 'summary') || val(row, 'description') || labelize(val(row, 'action'))}
    itemSummary={(row) => line(person(row.actor), showDate(row, 'createdAt'), val(row, 'project.name'))}
    open={(row) => {
      const id = val(row, 'entityId');
      if (!/^[\w-]+$/.test(id)) return;
      if (row.entityType === 'TASK') go(projectPath(projectId!) + '?taskId=' + id);
      else if (row.entityType === 'ISSUE') go('/issues/' + id);
    }} />;
}
