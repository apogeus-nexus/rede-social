import { describe, expect, it } from 'vitest';
import {
  SHORT_REEL,
  shortReelClearance,
  shortReelGeometry,
} from '@/components/reels/short-reel-layout';

/**
 * 12.12-15 task 2 (VID-27, D-1002): the numbers of the owner-approved frame
 * (`reels-b-estrito.html`), asserted frame by frame. Every expected value below is read from the
 * frame's own tables, so a changed constant fails here before it reaches a screen.
 */
describe('SHORT_REEL: the approved numbers, line by line', () => {
  it("holds the frame's table", () => {
    expect(SHORT_REEL).toMatchObject({
      stripPx: 52,
      minSideMarginPx: 16,
      barCollapsedPx: 92,
      barMaxPx: 132,
      barReservePx: 132,
      bottomClearanceTabPx: 96,
      bottomClearanceOverlayPx: 32,
      bottomClearanceDesktopBarPx: 16,
      minPlayerPx: 200,
      aspectWidth: 9,
      aspectHeight: 16,
      desktopTopPx: 8,
      desktopBottomBesidePx: 28,
      desktopInfoMarginPx: 24,
      desktopInfoMinPx: 240,
      desktopInfoMaxPx: 360,
      desktopSideRoomPx: 80,
    });
  });

  it('the collapsed bar is 4 + 44 + 40 + 4 and the reserve is the maximum', () => {
    expect(SHORT_REEL.barCollapsedPx).toBe(4 + 44 + 40 + 4);
    expect(SHORT_REEL.barReservePx).toBe(SHORT_REEL.barMaxPx);
  });
});

describe('shortReelClearance', () => {
  it('is 96 on the tab, 32 in the overlay and 16 for a desktop bar', () => {
    expect(shortReelClearance('tab', false)).toBe(96);
    expect(shortReelClearance('overlay', false)).toBe(32);
    expect(shortReelClearance('tab', true)).toBe(16);
    expect(shortReelClearance('overlay', true)).toBe(16);
  });
});

describe('shortReelGeometry: the phone, tab (the frame section 1)', () => {
  const cases: [string, number, number, number, number, number, number][] = [
    // label, screen w, screen h, box w, box h, box left, bar top
    ['360 x 740', 360, 740, 258, 459, 51, 511],
    ['390 x 844', 390, 844, 317, 564, 36, 616],
    ['430 x 932', 430, 932, 366, 651, 32, 703],
    ['360 x 640 (the tightest)', 360, 640, 202, 359, 79, 411],
  ];
  it.each(cases)('%s', (_label, w, h, boxW, boxH, left, barTop) => {
    const g = shortReelGeometry({ width: w, height: h, desktop: false }, 'tab');
    expect(g.box).toEqual({ left, top: 52, width: boxW, height: boxH });
    expect(g.bar).toEqual({ left: 0, top: barTop, width: w, height: 92, maxHeight: 132 });
  });
});

describe('shortReelGeometry: the phone, overlay with no navigation bar (the frame section 2)', () => {
  const cases: [string, number, number, number, number, number, number][] = [
    ['360 x 740', 360, 740, 294, 523, 33, 575],
    ['390 x 844', 390, 844, 353, 628, 18, 680],
    ['430 x 932 (the 16 px margin decides)', 430, 932, 398, 708, 16, 760],
  ];
  it.each(cases)('%s', (_label, w, h, boxW, boxH, left, barTop) => {
    const g = shortReelGeometry({ width: w, height: h, desktop: false }, 'overlay');
    expect(g.box).toEqual({ left, top: 52, width: boxW, height: boxH });
    expect(g.bar.top).toBe(barTop);
  });
});

describe('shortReelGeometry: the rules around the numbers', () => {
  it('the width never passes the screen minus 32 and never goes under 200', () => {
    const wide = shortReelGeometry({ width: 430, height: 2000, desktop: false }, 'tab');
    expect(wide.box.width).toBe(430 - 32);
    const short = shortReelGeometry({ width: 360, height: 400, desktop: false }, 'tab');
    expect(short.box.width).toBe(200);
    expect(short.box.height).toBe(356);
  });

  it('the box is 9:16 (height follows the width) and stays centred', () => {
    const g = shortReelGeometry({ width: 390, height: 844, desktop: false }, 'tab');
    expect(Math.abs(g.box.height - (g.box.width * 16) / 9)).toBeLessThan(1);
    expect(Math.abs(g.box.left + g.box.width / 2 - 195)).toBeLessThanOrEqual(1);
  });

  it("a measured strip and a measured clearance replace the frame's own, a bad one does not", () => {
    const measured = shortReelGeometry(
      { width: 390, height: 844, desktop: false, stripPx: 91, clearancePx: 122 },
      'tab',
    );
    expect(measured.box.top).toBe(91);
    expect(measured.box.width).toBe(Math.floor(((844 - 91 - 132 - 122) * 9) / 16));
    const bad = shortReelGeometry(
      { width: 390, height: 844, desktop: false, stripPx: 0, clearancePx: Number.NaN },
      'tab',
    );
    expect(bad.box).toEqual({ left: 36, top: 52, width: 317, height: 564 });
  });

  it('a desktop bar under the box uses the 16 px clearance', () => {
    const g = shortReelGeometry({ width: 536, height: 953, desktop: true }, 'tab');
    expect(g.box.width).toBe(Math.floor(((953 - 52 - 132 - 16) * 9) / 16));
    expect(g.bar.top).toBe(52 + g.box.height);
  });
});
