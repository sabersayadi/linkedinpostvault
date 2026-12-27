import { describe, expect, it } from 'vitest';
import {
  SCREENSHOT_JPEG_QUALITY,
  SCREENSHOT_MAX_WIDTH,
  STITCH_MAX_VIEWPORTS,
  STITCH_OVERLAP,
  fitStitchDimensions,
  nextStitchOffset,
  stitchHeightCap,
} from '../../src/lib/screenshot';

describe('stitched screenshot planning', () => {
  it('caps tall posts at four viewport heights and keeps shorter posts unchanged', () => {
    expect(STITCH_MAX_VIEWPORTS).toBe(4);
    expect(stitchHeightCap(900, 5000)).toBe(3600);
    expect(stitchHeightCap(900, 1500)).toBe(1500);
    expect(stitchHeightCap(1080, 4320)).toBe(4320);
    expect(stitchHeightCap(900, 20)).toBe(20);
  });

  it('overlaps consecutive segments and stops when no forward progress is possible', () => {
    expect(STITCH_OVERLAP).toBe(96);
    expect(nextStitchOffset(892, 0)).toBe(796);
    expect(nextStitchOffset(1688, 796)).toBe(1592);
    expect(nextStitchOffset(80, 0)).toBeNull();
    expect(nextStitchOffset(96, 0)).toBeNull();
    expect(nextStitchOffset(500, 450)).toBeNull();
  });

  it('downscales to 800px wide at low JPEG quality without upscaling small captures', () => {
    expect(SCREENSHOT_MAX_WIDTH).toBe(800);
    expect(SCREENSHOT_JPEG_QUALITY).toBeLessThanOrEqual(0.7);
    expect(fitStitchDimensions(1600, 3000)).toEqual({ width: 800, height: 1500 });
    expect(fitStitchDimensions(1240, 7440)).toEqual({ width: 800, height: 4800 });
    expect(fitStitchDimensions(620, 1500)).toEqual({ width: 620, height: 1500 });
    expect(fitStitchDimensions(800, 2400)).toEqual({ width: 800, height: 2400 });
  });
});
