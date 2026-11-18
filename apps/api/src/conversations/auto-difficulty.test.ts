import { describe, expect, it } from 'vitest';
import { autoDifficultySuggestion } from './auto-difficulty.js';

const turn = (input: string, status = 'replied') => ({ input, status });
const short = (status = 'replied') => turn('Yes please', status);
const long = () => turn('I usually practice English with my friends after work because it is fun and useful for my job');
const medium = () => turn('I went to the market with my mother yesterday');

describe('autoDifficultySuggestion', () => {
  it('chưa đủ ba lượt thì không gợi ý', () => {
    expect(autoDifficultySuggestion([short(), short()], 'standard')).toBeNull();
  });

  it('ba trong năm lượt rất ngắn thì giảm một bậc', () => {
    expect(autoDifficultySuggestion([short(), short(), short(), medium(), medium()], 'standard')).toBe('easier');
    expect(autoDifficultySuggestion([short(), short(), medium(), medium(), short()], 'harder')).toBe('standard');
  });

  it('đã ở mức dễ nhất thì không giảm thêm', () => {
    expect(autoDifficultySuggestion([short(), short(), short()], 'easier')).toBeNull();
  });

  it('một lượt lỗi cũng coi là quá khó', () => {
    expect(autoDifficultySuggestion([short('failed'), medium(), medium()], 'standard')).toBe('easier');
    expect(autoDifficultySuggestion([turn('hello', 'unknown'), long(), long(), long(), long()], 'harder')).toBe('standard');
  });

  it('bốn trong năm lượt dài và không lỗi thì tăng một bậc', () => {
    expect(autoDifficultySuggestion([long(), long(), long(), long(), short()], 'standard')).toBe('harder');
    expect(autoDifficultySuggestion([long(), long(), long(), long(), medium()], 'easier')).toBe('standard');
  });

  it('đã ở mức khó nhất thì không tăng thêm', () => {
    expect(autoDifficultySuggestion([long(), long(), long(), long(), long()], 'harder')).toBeNull();
  });

  it('chỉ xét năm lượt gần nhất', () => {
    const old = [short(), short(), short(), short(), short()];
    expect(autoDifficultySuggestion([...old, long(), long(), long(), long(), long()], 'standard')).toBe('harder');
  });

  it('tín hiệu lẫn lộn thì giữ nguyên', () => {
    expect(autoDifficultySuggestion([short(), short(), long(), medium(), medium()], 'standard')).toBeNull();
    expect(autoDifficultySuggestion([long(), long(), long(), short(), medium()], 'standard')).toBeNull();
  });

  it('đúng ngưỡng biên của số từ', () => {
    expect(autoDifficultySuggestion([turn('ok'), turn('yes'), turn('no'), medium(), medium()], 'standard')).toBe('easier');
    expect(autoDifficultySuggestion([
      turn('one two three four five six seven eight nine ten eleven twelve'),
      long(), long(), long(), medium(),
    ], 'standard')).toBe('harder');
  });
});
