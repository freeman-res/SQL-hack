import { sections } from './sections';
import type { Section } from './sections';
import { subsections } from './subsections';
import type { Subsection } from './subsections';

export type Route = { section: Section; subsection: Subsection; fieldId: number | null };

export function readRoute(pathname: string): Route {
  const field = /^\/fields\/(\d+)(?:\/(ndvi|timeline))?\/?$/.exec(pathname);
  if (field) return { section: sections[1], fieldId: Number(field[1]),
    subsection: field[2] === 'ndvi' ? subsections[sections[1]][2]
      : field[2] === 'timeline' ? subsections[sections[1]][3] : subsections[sections[1]][1] };
  const path = pathname.replace(/\/$/, '') || '/';
  if (path === '/fields') return { section: sections[1], subsection: subsections[sections[1]][0], fieldId: null };
  if (path === '/analytics/risks') return { section: sections[7], subsection: subsections[sections[7]][0], fieldId: null };
  if (path === '/analytics/comparison') return { section: sections[7], subsection: subsections[sections[7]][1], fieldId: null };
  if (path === '/recommendations') return { section: sections[0], subsection: subsections[sections[0]][2], fieldId: null };
  const operations: Record<string, number> = { '/flights': 2, '/observations': 3, '/tasks': 4, '/inspections': 5, '/drones': 6 };
  const base = '/' + path.split('/')[1];
  const index = operations[base];
  if (index !== undefined) return { section: sections[index], subsection: subsections[sections[index]][0], fieldId: null };
  return { section: sections[0], subsection: subsections[sections[0]][0], fieldId: null };
}

export function routeFor(section: Section, subsection: Subsection, fieldId: number | null = null): string {
  if (section === sections[1]) {
    if (fieldId === null || subsection === subsections[sections[1]][0]) return '/fields';
    const tail = subsection === subsections[sections[1]][2] ? '/ndvi'
      : subsection === subsections[sections[1]][3] ? '/timeline' : '';
    return `/fields/${fieldId}${tail}`;
  }
  if (section === sections[0]) return subsection === subsections[sections[0]][2] ? '/recommendations'
    : subsection === subsections[sections[0]][1] ? '/analytics/risks' : '/';
  if (section === sections[7]) return subsection === subsections[sections[7]][1] ? '/analytics/comparison' : '/analytics/risks';
  return ({ [sections[2]]: '/flights', [sections[3]]: '/observations', [sections[4]]: '/tasks',
    [sections[5]]: '/inspections', [sections[6]]: '/drones' } as Partial<Record<Section, string>>)[section] ?? '/';
}

export function recordFromRoute(pathname: string): { kind: 'flights' | 'tasks' | 'observations'; id: number } | null {
  const match = /^\/(flights|tasks|observations)\/(\d+)\/?$/.exec(pathname);
  return match ? { kind: match[1] as 'flights' | 'tasks' | 'observations', id: Number(match[2]) } : null;
}
