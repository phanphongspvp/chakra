// Plugin OpenCode 2.x: chạy ESLint sau khi agent ghi/sửa file và đưa lỗi vào kết quả tool,
// tương đương hook PostToolUse của Claude. Logic lint nằm ở script dùng chung.
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const lintFile = fileURLToPath(new URL('../../scripts/agent-hooks/lint-file.sh', import.meta.url));

export default {
  id: 'chakra-lint',
  setup: async (ctx) => {
    ctx.tool.hook('execute.after', async (event) => {
      if (!['write', 'edit'].includes(event.tool) || event.status !== 'completed' || !event.input?.path) return;
      const output = await new Promise((done) => {
        execFile(lintFile, [event.input.path], { timeout: 60_000 }, (error, stdout) => done(error ? stdout : ''));
      });
      if (output) event.result.content.push({ type: 'text', text: output });
    });
  },
};
