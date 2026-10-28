import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const skillNames = ['chakra-deliver-issue', 'chakra-fix-bug', 'chakra-verify-change', 'chakra-github-delivery', 'chakra-code-review'];

export function checkWorkflow(root) {
  const errors = [];
  const files = [
    'AGENTS.md', 'README.md', 'docs/issues/README.md',
    '.github/pull_request_template.md',
    ...skillNames.map((name) => `.agents/skills/${name}/SKILL.md`),
  ];
  // Dùng jq theo quy ước repo; không đọc cấu hình hay thông tin đăng nhập của máy.
  const scripts = new Set(execFileSync('jq', ['-r', '.scripts | keys[]', resolve(root, 'package.json')], { encoding: 'utf8' }).trim().split('\n'));

  for (const file of files) {
    const path = resolve(root, file);
    if (!existsSync(path)) {
      errors.push(`${file}: thiếu file.`);
      continue;
    }
    const content = readFileSync(path, 'utf8');
    if (file.endsWith('/SKILL.md')) {
      const header = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)?.[1];
      const name = header?.match(/^name: ([a-z0-9-]{1,64})$/m)?.[1];
      const description = header?.match(/^description: (.+)$/m)?.[1];
      if (name !== file.split('/').at(-2) || !description?.trim() || description.length > 1024) {
        errors.push(`${file}: name/description không hợp lệ; dùng giá trị một dòng, name khớp thư mục.`);
      }
    }

    // Chỉ kiểm tra liên kết Markdown nội bộ; bỏ khối mã để ví dụ không thành tham chiếu thật.
    const prose = content.replace(/^```[^\n]*\n[\s\S]*?^```[^\n]*$/gm, '');
    for (const match of prose.matchAll(/\[[^\]]*\]\(([^\s)]+)\)/g)) {
      const target = match[1];
      if (/^(?:[a-z]+:|#)/i.test(target)) continue;
      const destination = resolve(dirname(path), decodeURIComponent(target.split('#')[0]));
      if (!destination.startsWith(`${resolve(root)}${sep}`) || !existsSync(destination)) {
        errors.push(`${file}: tham chiếu không tồn tại hoặc ngoài repo: ${target}`);
      }
    }
    for (const match of content.matchAll(/(?:`|^)pnpm ([a-z][a-z0-9:-]*)(?=[\s`]|$)/gm)) {
      if (!['install', 'run', 'exec'].includes(match[1]) && !scripts.has(match[1])) {
        errors.push(`${file}: script gốc không tồn tại: ${match[1]}`);
      }
    }
  }

  // Claude Code đọc skill qua symlink `.claude/skills`; OpenCode gọi skill qua lệnh trong `.opencode/commands`.
  const claudeSkills = resolve(root, '.claude/skills');
  if (!existsSync(claudeSkills) || realpathSync(claudeSkills) !== realpathSync(resolve(root, '.agents/skills'))) {
    errors.push('.claude/skills: phải là symlink trỏ tới .agents/skills.');
  }
  for (const name of skillNames) {
    const file = `.opencode/commands/${name}.md`;
    const path = resolve(root, file);
    if (!existsSync(path)) {
      errors.push(`${file}: thiếu lệnh OpenCode cho skill.`);
    } else if (!readFileSync(path, 'utf8').includes(`\`${name}\``)) {
      errors.push(`${file}: không nạp đúng skill ${name}.`);
    }
  }
  return errors;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const errors = checkWorkflow(resolve(import.meta.dirname, '..'));
    if (errors.length) {
      console.error(errors.join('\n'));
      process.exitCode = 1;
    } else {
      console.log('Đạt: khai báo 5 skill, liên kết file, tên script, symlink skill và lệnh OpenCode của quy trình.');
    }
  } catch (error) {
    console.error(`Không kiểm tra được quy trình: ${error.message}`);
    process.exitCode = 1;
  }
}
