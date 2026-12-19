/**
 * The geometry of a Short's Reels page (Phase 12.12 plan 15, VID-27; D-1002, UI-D-1028..1030): the ONE
 * module that holds the numbers of the owner-approved frame. A later change of any of them is a change
 * to this file and to nothing else.
 *
 * Source: `.planning/sketches/032-phase-12.12-designed-screens/reels-b-estrito.html` (70950 bytes,
 * saved 2026-12-19 11:18), approved by the owner on 2026-12-19 ("Aprovar como desenhado"). Its table
 * "Os numeros que o modulo de layout vai guardar" is `SHORT_REEL` below, line by line.
 *
 * What the frame draws, in one paragraph: the YouTube player keeps a box of its own with nothing in
 * front of it. On a phone the box sits under a strip (the lanes row and, in the overlay, the return
 * arrow) and above a bar (the author, the three actions and the caption); on a desktop with room left
 * of the box, the caption and the actions go to the stage's own slots beside it (that layout already
 * exists for a hosted Reel and is not computed here); on a desktop without that room the bar goes
 * under the box, as on the phone. The box is 9:16, its width decides and its height follows, and it is
 * never narrower than the 200 px YouTube asks for.
 */

/** The approved numbers, in pixels unless the name says otherwise. */
export const SHORT_REEL = {
  /** The strip above the box: 12 of room + the 32 px lanes row + 8 (with or without tabs). */
  stripPx: 52,
  /** The least room on each side of the box on a phone: the width never passes the screen - 32. */
  minSideMarginPx: 16,
  /** The bar, collapsed: 4 + the author and actions row (44) + a two-line caption (40) + 4. */
  barCollapsedPx: 92,
  /** The bar, expanded to its maximum: the caption grows to 80 and then scrolls INSIDE the bar. */
  barMaxPx: 132,
  /** What the layout reserves for the bar, so the box never resizes while the caption opens. */
  barReservePx: 132,
  /** Room kept under the reserve on the tab: the floating BottomNav (88) + the safe area (8). */
  bottomClearanceTabPx: 96,
  /** Room kept under the reserve in the overlay a shared link opens (24 + the safe area 8). */
  bottomClearanceOverlayPx: 32,
  /** Room kept under the reserve on a desktop whose bar goes under the box (new in this frame). */
  bottomClearanceDesktopBarPx: 16,
  /** The smallest player box, on both axes: YouTube's own minimum. */
  minPlayerPx: 200,
  /** The box's proportion: the width decides and the height follows (9:16). */
  aspectWidth: 9,
  aspectHeight: 16,
  /** Desktop, side by side: where the box sits and what the stage keeps under it (already shipped). */
  desktopTopPx: 8,
  desktopBottomBesidePx: 28,
  /** Desktop, caption beside the box: its margin, the least room it needs and its widest block. */
  desktopInfoMarginPx: 24,
  desktopInfoMinPx: 240,
  desktopInfoMaxPx: 360,
  /** Desktop: the room each side of the box keeps for the actions and the arrows (80 each side). */
  desktopSideRoomPx: 80,
} as const;

export type ShortReelVariant = 'tab' | 'overlay';

/** What the pager measures of the stage it draws a page in. */
export interface ShortReelStageInput {
  /** The page's width and height in pixels (a phone's whole stage; a desktop's player column). */
  width: number;
  height: number;
  /** From md: the bar's clearance is the desktop one. */
  desktop: boolean;
  /** Measured safe-area-aware values; absent, the frame's own numbers hold. */
  stripPx?: number;
  clearancePx?: number;
}

export interface ShortReelRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ShortReelGeometry {
  /** The player box, in page coordinates. */
  box: ShortReelRect;
  /** The bar, in page coordinates: it starts under the box and grows to `maxHeight`, never above. */
  bar: { left: number; top: number; width: number; height: number; maxHeight: number };
}

/** The bottom clearance of a stage variant, in pixels (the frame's two numbers). */
export function shortReelClearance(variant: ShortReelVariant, desktop: boolean): number {
  if (desktop) return SHORT_REEL.bottomClearanceDesktopBarPx;
  return variant === 'overlay'
    ? SHORT_REEL.bottomClearanceOverlayPx
    : SHORT_REEL.bottomClearanceTabPx;
}

/**
 * The box and the bar of a Short page: width = min(stage width - 32, floor((stage height - strip -
 * reserve - clearance) x 9/16)), never under 200; height = round(width x 16/9); the box is centred, its
 * top is the strip and the bar starts at its bottom. Below 640 px of height the 200 px floor wins.
 */
export function shortReelGeometry(
  stage: ShortReelStageInput,
  variant: ShortReelVariant,
): ShortReelGeometry {
  const strip = positive(stage.stripPx) ?? SHORT_REEL.stripPx;
  const clearance = positive(stage.clearancePx) ?? shortReelClearance(variant, stage.desktop);
  const byHeight = Math.floor(
    ((stage.height - strip - SHORT_REEL.barReservePx - clearance) * SHORT_REEL.aspectWidth) /
      SHORT_REEL.aspectHeight,
  );
  const bySide = stage.width - SHORT_REEL.minSideMarginPx * 2;
  const width = Math.max(SHORT_REEL.minPlayerPx, Math.min(bySide, byHeight));
  const height = Math.round((width * SHORT_REEL.aspectHeight) / SHORT_REEL.aspectWidth);
  const left = Math.floor((stage.width - width) / 2);
  return {
    box: { left, top: strip, width, height },
    bar: {
      left: 0,
      top: strip + height,
      width: stage.width,
      height: SHORT_REEL.barCollapsedPx,
      maxHeight: SHORT_REEL.barMaxPx,
    },
  };
}

function positive(value: number | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}
