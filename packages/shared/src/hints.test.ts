import { describe, expect, it } from 'vitest';
import { hintLevels, hintsByTopicId, topics } from './index.js';

describe('gợi ý tĩnh theo chủ đề', () => {
  it('mỗi chủ đề có đủ từ vựng, cấu trúc câu và câu trả lời mẫu', () => {
    for (const topic of topics) {
      const hints = hintsByTopicId(topic.id);
      expect(hints).toBeDefined();
      for (const level of hintLevels) {
        expect(hints![level].trim().length).toBeGreaterThan(0);
        expect(hints![level].length).toBeLessThanOrEqual(240);
      }
    }
  });

  it('thứ tự mức tăng dần từ từ vựng tới câu trả lời mẫu', () => {
    expect(hintLevels).toEqual(['vocabulary', 'sentenceStructure', 'sampleAnswer']);
  });

  it('bỏ qua chủ đề rỗng, chủ đề lạ và khóa kế thừa của object', () => {
    expect(hintsByTopicId(null)).toBeUndefined();
    expect(hintsByTopicId(undefined)).toBeUndefined();
    expect(hintsByTopicId('')).toBeUndefined();
    expect(hintsByTopicId('missing')).toBeUndefined();
    expect(hintsByTopicId('toString')).toBeUndefined();
  });
});
