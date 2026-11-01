import { describe, expect, it } from 'vitest';
import { videoSize } from './capture';

describe('video sizes', () => {
  it('turns 1080p and 720p on their side for 9:16', () => {
    expect(videoSize('1080p', '16:9')).toEqual({ width: 1920, height: 1080 });
    expect(videoSize('1080p', '9:16')).toEqual({ width: 1080, height: 1920 });
    expect(videoSize('720p', '9:16')).toEqual({ width: 720, height: 1280 });
    expect(videoSize('1080p', '4:5')).toEqual({ width: 1080, height: 1350 });
    expect(videoSize('1080p', '1:1')).toEqual({ width: 1080, height: 1080 });
    expect(videoSize('2160p', '16:9')).toEqual({ width: 3840, height: 2160 });
    expect(videoSize('2160p', '9:16')).toEqual({ width: 2160, height: 3840 });
  });
});
