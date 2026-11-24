import { z } from 'zod';

// Dải mức CEFR dùng chung cho chủ đề và buổi luyện (CHAKRA-149). Blueprint chỉ
// hướng tới B1 nên không có B2.
export const topicLevels = ['A1', 'A2', 'B1'] as const;
export const topicLevelSchema = z.enum(topicLevels);
export type TopicLevel = (typeof topicLevels)[number];

export type Topic = {
  id: string;
  title: string;
  description: string;
  level: TopicLevel;
};

// Danh sách tĩnh, không gọi AI để chọn. Tiêu đề/mô tả là nội dung luyện tiếng Anh
// nên giữ nguyên tiếng Anh, không đi qua từ điển giao diện.
export const topics = [
  { id: 'morning-routines', level: 'A1', title: 'Morning routines', description: 'Talk about what you usually do before school or work.' },
  { id: 'food-and-drinks', level: 'A1', title: 'Food and drinks', description: 'Describe meals you like and what you often eat or drink.' },
  { id: 'weekend-plans', level: 'A1', title: 'Weekend plans', description: 'Say what you want to do this weekend and who you go with.' },
  { id: 'your-hometown', level: 'A2', title: 'Your hometown', description: 'Describe your town, your favourite places and what people do there.' },
  { id: 'ordering-coffee', level: 'A2', title: 'Ordering coffee', description: 'Practise polite requests and simple choices at a café.' },
  { id: 'travel-plans', level: 'A2', title: 'Travel plans', description: 'Talk about a trip you want to take and what you need for it.' },
  { id: 'work-and-study', level: 'B1', title: 'Work and study', description: 'Explain your job or studies and what you enjoy about them.' },
  { id: 'hobbies', level: 'B1', title: 'Free-time hobbies', description: 'Describe your hobbies, how often you do them and why you like them.' },
] as const satisfies readonly Topic[];

export type TopicId = (typeof topics)[number]['id'];

export const topicIds = topics.map((topic) => topic.id) as [TopicId, ...TopicId[]];
export const topicIdSchema = z.enum(topicIds);
export const dailyTopicResponseSchema = z.object({
  date: z.iso.date(),
  topicId: topicIdSchema,
}).strict();

export function topicById(id: string | null | undefined): Topic | undefined {
  return topics.find((topic) => topic.id === id);
}

// Chọn chủ đề ổn định trong ngày (UTC): cùng người dùng và cùng ngày luôn ra cùng chủ đề,
// nên không cần lưu thêm trạng thái hay gọi AI. Khác ngày hoặc khác người dùng có thể đổi chủ đề.
export function dailyTopicId(seed: string, date: string): TopicId {
  let hash = 2166136261;
  const value = `${seed}:${date}`;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return topicIds[(hash >>> 0) % topics.length]!;
}
