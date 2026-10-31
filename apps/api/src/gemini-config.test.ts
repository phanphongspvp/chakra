import { describe, expect, it } from 'vitest';
import { geminiAllowsTemperature, geminiThinkingConfig } from './gemini-config.js';

describe('cấu hình model Gemini', () => {
  it('dùng thinkingBudget cho dòng 2.5', () => {
    expect(geminiThinkingConfig('gemini-2.5-flash')).toEqual({ thinkingBudget: 0 });
    expect(geminiThinkingConfig('gemini-2.5-flash-lite')).toEqual({ thinkingBudget: 0 });
    expect(geminiAllowsTemperature('gemini-2.5-flash')).toBe(true);
  });

  it('dùng thinkingLevel minimal cho dòng 3.5 và low cho 3.8', () => {
    expect(geminiThinkingConfig('gemini-3.5-flash-lite')).toEqual({ thinkingLevel: 'minimal' });
    expect(geminiThinkingConfig('gemini-3.8-flash')).toEqual({ thinkingLevel: 'low' });
    expect(geminiThinkingConfig('gemini-3.1-pro')).toEqual({ thinkingLevel: 'low' });
    expect(geminiAllowsTemperature('gemini-3.5-flash-lite')).toBe(false);
    expect(geminiAllowsTemperature('gemini-3.8-flash')).toBe(false);
  });
});
