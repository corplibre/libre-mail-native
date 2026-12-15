// The RE-X apps directory behind the grid in the top bar (spec: design/rex-app-links.md v1.4 in cc-mdm-poc).
// The list is a copy of the single source of truth (assets/rex-apps.json, written by scripts/sync-rex-apps.mjs);
// this app keeps no list of its own. Everything here is pure so it can be tested without a device.

import directoryJson from '../../assets/rex-apps.json';

export interface RexAppRow {
  id: string;
  order: number;
  name: string;
  /** Null while the owner has not fixed the package: such a row is not shown. */
  package?: string | null;
  kind: 'android' | 'web' | 'group';
  icon: string;
  section?: string;
  thirdParty?: boolean;
  playOnly?: boolean;
  pending?: string;
  iconFile?: string;
  summary?: string;
  children?: RexAppRow[];
}

export interface RexSection {
  id: string;
  title: string;
  order: number;
  /** "same": only apps in the caller's own profile. "any": store-style apps. */
  profile: 'same' | 'any';
  /** "catalog": an app that is not installed is taken to Portal's company-apps screen. "store": to Play. */
  source: 'catalog' | 'store';
}

export interface RexAppsDirectory {
  revision: string;
  apps: RexAppRow[];
  sections: RexSection[];
}

export const rexAppsDirectory = directoryJson as unknown as RexAppsDirectory;

/** Portal: the package that owns the company-apps screen and its entry (spec §3). */
export const PORTAL_PACKAGE = 'info.re_x.libre.mdm';

/** A grid cell: an app, or a category that opens a smaller grid. */
export interface RexCell {
  row: RexAppRow;
  /** For a category, the apps inside it (already filtered and ordered). */
  children?: RexCell[];
}

export interface RexSectionView {
  section: RexSection;
  cells: RexCell[];
}

const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order;

function showable(row: RexAppRow): boolean {
  if (row.kind === 'group') return true;
  return typeof row.package === 'string' && row.package.length > 0;
}

function cellOf(row: RexAppRow): RexCell | null {
  if (!showable(row)) return null;
  if (row.kind !== 'group') return { row };
  const children = [...(row.children ?? [])].sort(byOrder).map(cellOf).filter((c): c is RexCell => c !== null);
  // A category with nothing in it is left out, header and all.
  return children.length ? { row, children } : null;
}

/**
 * The sections to draw, in the spec's fixed order. A row with no package yet
 * is left out, a category is kept only when it has an app to show, and a
 * section with no cells has no heading. `hide` names sections to leave out.
 */
export function sectionViews(directory: RexAppsDirectory = rexAppsDirectory, hide: readonly string[] = []): RexSectionView[] {
  return [...directory.sections]
    .sort(byOrder)
    .filter((section) => !hide.includes(section.id))
    .map((section) => ({
      section,
      cells: directory.apps
        .filter((row) => row.section === section.id)
        .sort(byOrder)
        .map(cellOf)
        .filter((c): c is RexCell => c !== null),
    }))
    .filter((view) => view.cells.length > 0);
}

/** Every package in the directory, categories included (what the manifest has to declare). */
export function allPackages(directory: RexAppsDirectory = rexAppsDirectory): string[] {
  const out = new Set<string>();
  const visit = (row: RexAppRow) => {
    if (row.package) out.add(row.package);
    row.children?.forEach(visit);
  };
  directory.apps.forEach(visit);
  return [...out].sort();
}

export type RexTapAction =
  | { type: 'none' }
  | { type: 'open'; package: string }
  /** Libre app that is not installed: Portal's company-apps screen, showing this row. */
  | { type: 'catalog'; package: string }
  /** General-use app that is not installed: its Play page. */
  | { type: 'store'; package: string }
  /** Work profile, general-use app not installed here: ask before opening Play (it may be installed on the personal side). */
  | { type: 'store-confirm'; package: string };

export interface RexTapContext {
  ownPackage: string;
  installed: ReadonlySet<string>;
  /** True when this app runs in a work profile. */
  inWorkProfile: boolean;
}

/** What a tap on an app does (spec §3 and v1.3 §B). Nothing crosses a profile. */
export function tapAction(row: RexAppRow, section: RexSection | undefined, ctx: RexTapContext): RexTapAction {
  const pkg = row.package;
  if (!pkg || row.kind !== 'android') return { type: 'none' };
  if (pkg === ctx.ownPackage) return { type: 'none' };
  if (ctx.installed.has(pkg)) return { type: 'open', package: pkg };
  if (section?.source === 'catalog') return { type: 'catalog', package: pkg };
  return ctx.inWorkProfile ? { type: 'store-confirm', package: pkg } : { type: 'store', package: pkg };
}

/** A cell is drawn faded, with "install", when its app is not here. A category never is. */
export function cellState(cell: RexCell, ctx: RexTapContext): 'self' | 'installed' | 'missing' | 'group' {
  if (cell.row.kind === 'group') return 'group';
  const pkg = cell.row.package;
  if (pkg === ctx.ownPackage) return 'self';
  return pkg && ctx.installed.has(pkg) ? 'installed' : 'missing';
}
