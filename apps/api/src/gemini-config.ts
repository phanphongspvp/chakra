export type GeminiThinkingConfig =
  | { thinkingBudget: number }
  | { thinkingLevel: 'minimal' | 'low' | 'medium' | 'high' };

// Gemini 2.5 dùng thinkingBudget; dòng 3.x dùng thinkingLevel. 3.8 không nhận "minimal".
// 2.5 còn nhận temperature; dòng 3.x đã bỏ tham số này.
export function geminiThinkingConfig(model: string): GeminiThinkingConfig {
  if (model.startsWith('gemini-2.5')) return { thinkingBudget: 0 };
  // 3.8 và 3.1 Pro không nhận "minimal"; các dòng 3.x còn lại mặc định minimal.
  if (model.startsWith('gemini-3.8') || model.startsWith('gemini-3.1-pro')) return { thinkingLevel: 'low' };
  return { thinkingLevel: 'minimal' };
}

export function geminiAllowsTemperature(model: string) {
  return model.startsWith('gemini-2.5');
}
