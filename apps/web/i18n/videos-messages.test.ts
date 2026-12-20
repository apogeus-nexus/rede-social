import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { assembleMessages, type MessageTree } from './messages';

/**
 * 12.12-16 (PWA-03, VID-39; EDGE-VID-29): the whole catalog surface Phase 12.12 added, held by ONE test over the
 * nine files it wrote. The per-area tests (`videos-player-messages`, `-member-`, `-blocks-`, `-home-`, `-import-`,
 * `-manage-`) pin the approved sentences; this one proves the SET: the nine files merge without a collision under
 * the real loader and carry the keys the screens read, no string or branch is empty, the raw files are literal
 * UTF-8 in NFC with no `\u` escape, the assembly does not depend on file order, and a key that is a leaf in one
 * file cannot be a branch in another (proved with a fixture pair, since the real files have none).
 */

const dir = join(process.cwd(), 'messages', 'pt-BR');

/** The nine files this phase wrote, one per plan area. */
const FILES = [
  'videos.player.json',
  'videos.member.json',
  'videos.blocks.json',
  'videos.home.json',
  'admin.videosImport.json',
  'admin.videosForm.json',
  'admin.videosManage.json',
  'app.videosRow.json',
  'profile.menuVideos.json',
] as const;

/** A file a cut plan would not have written is listed here and skipped; none of the sixteen plans was cut. */
const CUT_FILES: readonly string[] = [];
const PRESENT = FILES.filter((file) => !CUT_FILES.includes(file));

/** One key per screen the phase added, each read by a component: the merge must expose it. */
const EXPECTED_KEYS = [
  'videos.player.unavailable.title',
  'videos.player.facade.play',
  'videos.player.badge.short',
  'videos.member.card.nameUnavailable',
  'videos.blocks.linked.manage',
  'videos.home.filters.videos',
  'admin.videosImport.title',
  'admin.videosForm.title.label',
  'admin.videosForm.gated.notice',
  'admin.videosManage.title',
  'admin.videosManage.edit.save',
  'app.settings.rows.videos',
  'profile.menu.rows.videos.label',
] as const;

function lookup(tree: MessageTree, dotted: string): unknown {
  let node: unknown = tree;
  for (const part of dotted.split('.')) {
    node = (node as Record<string, unknown> | undefined)?.[part];
  }
  return node;
}

/** Every leaf string and every (possibly empty) branch of a subtree, with its dotted path. */
function walk(
  node: unknown,
  prefix: string,
  into: { leaves: [string, string][]; branches: [string, number][] },
): void {
  if (typeof node === 'string') {
    into.leaves.push([prefix, node]);
    return;
  }
  const entries = Object.entries(node as Record<string, unknown>);
  into.branches.push([prefix, entries.length]);
  for (const [key, value] of entries) walk(value, prefix ? `${prefix}.${key}` : key, into);
}

function inspect(tree: MessageTree) {
  const found = { leaves: [] as [string, string][], branches: [] as [string, number][] };
  walk(tree, '', found);
  return found;
}

describe('the Phase 12.12 catalog files (VID-39)', () => {
  it('merges the nine files without a collision and exposes the keys the screens read', () => {
    expect(PRESENT.length).toBe(FILES.length);
    const merged = assembleMessages(dir, PRESENT);
    for (const key of EXPECTED_KEYS) {
      expect(typeof lookup(merged, key), key).toBe('string');
    }
  });

  it('has no empty string and no empty object in any of them', () => {
    for (const file of PRESENT) {
      const tree = assembleMessages(dir, [file]);
      const { leaves, branches } = inspect(tree);
      expect(leaves.length, file).toBeGreaterThan(0);
      for (const [key, value] of leaves)
        expect(value.trim().length, `${file} ${key}`).toBeGreaterThan(0);
      for (const [key, size] of branches)
        expect(size, `${file} ${key || '(root)'}`).toBeGreaterThan(0);
    }
  });

  it('is literal UTF-8 in NFC: no \\u escape in the raw text, no replacement character, no decomposed accent', () => {
    for (const file of PRESENT) {
      const bytes = readFileSync(join(dir, file));
      const text = bytes.toString('utf8');
      expect(Buffer.from(text, 'utf8').equals(bytes), `${file} round-trips as UTF-8`).toBe(true);
      expect(text, `${file} replacement character`).not.toContain(String.fromCharCode(0xfffd));
      expect(text, `${file} escape`).not.toMatch(/\\u[0-9a-fA-F]{4}/);
      expect(text.normalize('NFC') === text, `${file} is NFC`).toBe(true);
    }
  });

  it('assembles to the same catalog whatever order the files are listed in', () => {
    const forward = assembleMessages(dir, PRESENT);
    const backward = assembleMessages(dir, [...PRESENT].reverse());
    expect(backward).toEqual(forward);
    expect(JSON.stringify(backward)).toBe(JSON.stringify(forward));
  });

  it('reads a fixture word with a combining accent and an emoji back unchanged (verbatim, never normalised)', () => {
    const fixtures = mkdtempSync(join(tmpdir(), 'rede-social-videos-encoding-'));
    const combining = 'cafe\u0301';
    const emoji = 'ola \u{1F44B}';
    writeFileSync(
      join(fixtures, 'videos.enc.json'),
      JSON.stringify({ videos: { word: combining, wave: emoji } }),
    );
    const merged = assembleMessages(fixtures, ['videos.enc.json']);
    expect(lookup(merged, 'videos.word')).toBe(combining);
    expect(lookup(merged, 'videos.wave')).toBe(emoji);
    expect((lookup(merged, 'videos.word') as string).normalize('NFC')).not.toBe(combining);
  });

  it('refuses a key that is a string in one file and a branch in another, in either file order', () => {
    const fixtures = mkdtempSync(join(tmpdir(), 'rede-social-videos-prefix-'));
    mkdirSync(fixtures, { recursive: true });
    writeFileSync(join(fixtures, 'videos.a.json'), JSON.stringify({ videos: { x: 'folha' } }));
    writeFileSync(
      join(fixtures, 'videos.b.json'),
      JSON.stringify({ videos: { x: { y: 'galho' } } }),
    );
    const message = /Duplicate message key "videos\.x"/;
    expect(() => assembleMessages(fixtures, ['videos.a.json', 'videos.b.json'])).toThrow(message);
    expect(() => assembleMessages(fixtures, ['videos.b.json', 'videos.a.json'])).toThrow(message);
  });
});
