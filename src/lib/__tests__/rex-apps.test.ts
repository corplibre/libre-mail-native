import { describe, it, expect } from 'vitest';
import {
  allPackages, cellState, rexAppsDirectory, sectionViews, tapAction, PORTAL_PACKAGE,
  type RexAppsDirectory, type RexTapContext,
} from '../rex-apps';

const libre = rexAppsDirectory.sections.find((s) => s.id === 'libre')!;
const other = rexAppsDirectory.sections.find((s) => s.id === 'rex-other')!;
const row = (id: string) => {
  for (const r of rexAppsDirectory.apps) {
    if (r.id === id) return r;
    const child = r.children?.find((x) => x.id === id);
    if (child) return child;
  }
  throw new Error(id);
};
const ctx = (installed: string[], inWorkProfile = true): RexTapContext => ({ ownPackage: 'info.re_x.libre.mail', installed: new Set(installed), inWorkProfile });

describe('sectionViews', () => {
  const views = sectionViews();

  it('puts Libre apps above the other RE-X apps, each in the directory order', () => {
    expect(views.map((v) => v.section.id)).toEqual(['libre', 'rex-other']);
    const libreIds = views[0].cells.map((c) => c.row.id);
    expect(libreIds).toEqual(['portal', 'mail', 'vault', 'brave', 'wallet', 'phone', 'ptt', 'vpn', 'fax', 'tapsign', 'viewer', 'scanner']);
  });

  it('leaves out a row whose package is not fixed yet (files, badge, primo, orude)', () => {
    const ids = views.flatMap((v) => v.cells.map((c) => c.row.id));
    for (const id of ['files', 'badge', 'primo', 'orude']) expect(ids).not.toContain(id);
  });

  it('draws the map apps as one GIS category, in the order the user gave, without the unconfirmed ones', () => {
    const gis = views[1].cells.find((c) => c.row.id === 'gis')!;
    expect(gis.children!.map((c) => c.row.id)).toEqual(['medical', 'pet', 'onsen', 'hydrogen', 'michinoeki']);
    // 代行運転 has no package yet, so it is absent until the owner confirms it.
    expect(gis.children!.map((c) => c.row.id)).not.toContain('driver');
    expect(views[1].cells.map((c) => c.row.id)).toEqual(['gis', 'photousb', 'cleaner']);
  });

  it('drops a category with nothing to show, and a section with no cells', () => {
    const dir: RexAppsDirectory = {
      revision: 'x',
      sections: rexAppsDirectory.sections,
      apps: [{ id: 'g', order: 1, name: 'G', kind: 'group', icon: 'gis', section: 'rex-other', children: [{ id: 'a', order: 1, name: 'A', kind: 'android', icon: 'a', package: null }] }],
    };
    expect(sectionViews(dir)).toEqual([]);
  });

  it('can hide a whole section', () => {
    expect(sectionViews(rexAppsDirectory, ['libre']).map((v) => v.section.id)).toEqual(['rex-other']);
  });
});

describe('allPackages', () => {
  it('lists every package once, categories included, and none that are null', () => {
    const all = allPackages();
    expect(all).toContain('info.re_x.medical_sight');
    expect(all).toContain(PORTAL_PACKAGE);
    expect(all.every((p) => typeof p === 'string' && p.length > 0)).toBe(true);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe('tapAction', () => {
  it('opens an installed app in this profile', () => {
    expect(tapAction(row('phone'), libre, ctx(['info.re_x.libre.rcs']))).toEqual({ type: 'open', package: 'info.re_x.libre.rcs' });
  });

  it('sends a missing Libre app to the company-apps screen', () => {
    expect(tapAction(row('phone'), libre, ctx([]))).toEqual({ type: 'catalog', package: 'info.re_x.libre.rcs' });
  });

  it('sends a missing general app to the store, asking first in a work profile', () => {
    expect(tapAction(row('photousb'), other, ctx([], false))).toEqual({ type: 'store', package: 'info.re_x.photo_usb' });
    expect(tapAction(row('photousb'), other, ctx([], true))).toEqual({ type: 'store-confirm', package: 'info.re_x.photo_usb' });
  });

  it('does nothing for this app itself, a category, or a row with no package', () => {
    expect(tapAction(row('mail'), libre, ctx(['info.re_x.libre.mail']))).toEqual({ type: 'none' });
    expect(tapAction(row('gis'), other, ctx([]))).toEqual({ type: 'none' });
    expect(tapAction(row('files'), libre, ctx([]))).toEqual({ type: 'none' });
  });
});

describe('cellState', () => {
  it('says which cells are faded', () => {
    const c = ctx(['info.re_x.libre.rcs']);
    expect(cellState({ row: row('mail') }, c)).toBe('self');
    expect(cellState({ row: row('phone') }, c)).toBe('installed');
    expect(cellState({ row: row('fax') }, c)).toBe('missing');
    expect(cellState({ row: row('gis'), children: [] }, c)).toBe('group');
  });
});
