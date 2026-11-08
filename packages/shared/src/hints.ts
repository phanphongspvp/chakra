import type { TopicId } from './topics.js';

// Ba mức gợi ý tăng dần theo blueprint 2.4. Thứ tự mảng là thứ tự hiện cho người học.
export const hintLevels = ['vocabulary', 'sentenceStructure', 'sampleAnswer'] as const;

export type HintLevel = (typeof hintLevels)[number];
export type TopicHints = Record<HintLevel, string>;

// Kho gợi ý tĩnh theo chủ đề, không gọi AI và không phát sinh phí.
// Nội dung là tiếng Anh để người học dùng trực tiếp, không đi qua từ điển giao diện.
const hints: Record<TopicId, TopicHints> = {
  'morning-routines': {
    vocabulary: 'wake up, get dressed, brush my teeth, have breakfast',
    sentenceStructure: 'I usually ___ at ___.',
    sampleAnswer: 'I usually wake up at six thirty and have breakfast at home.',
  },
  'food-and-drinks': {
    vocabulary: 'favourite, sweet, salty, vegetables, noodles',
    sentenceStructure: 'I like ___ because ___.',
    sampleAnswer: 'I like noodles because they are warm and tasty.',
  },
  'weekend-plans': {
    vocabulary: 'relax, meet friends, go hiking, stay home',
    sentenceStructure: 'This weekend, I am going to ___ with ___.',
    sampleAnswer: 'This weekend, I am going to visit my parents with my sister.',
  },
  'your-hometown': {
    vocabulary: 'quiet, busy, market, river, friendly',
    sentenceStructure: 'My hometown is ___ and it has ___.',
    sampleAnswer: 'My hometown is small and quiet. It has a lovely river and a busy market.',
  },
  'ordering-coffee': {
    vocabulary: 'iced latte, oat milk, please, how much',
    sentenceStructure: 'Could I have ___, please?',
    sampleAnswer: 'Could I have an iced latte with oat milk, please?',
  },
  'travel-plans': {
    vocabulary: 'book a ticket, pack, stay, sightseeing',
    sentenceStructure: 'I am planning to ___ next ___.',
    sampleAnswer: 'I am planning to visit Da Nang next summer and stay for five days.',
  },
  'work-and-study': {
    vocabulary: 'colleague, deadline, project, course',
    sentenceStructure: 'I work as ___ and I enjoy ___.',
    sampleAnswer: 'I work as a designer and I enjoy working with my team.',
  },
  hobbies: {
    vocabulary: 'once a week, photography, hiking, relaxing',
    sentenceStructure: 'In my free time, I often ___ because ___.',
    sampleAnswer: 'In my free time, I often take photos because it helps me relax.',
  },
};

/** Lấy gợi ý của chủ đề đã lưu; trả `undefined` cho chủ đề rỗng, đã bỏ hoặc mã lạ. */
export function hintsByTopicId(id: string | null | undefined): TopicHints | undefined {
  return id && Object.hasOwn(hints, id) ? hints[id as TopicId] : undefined;
}
