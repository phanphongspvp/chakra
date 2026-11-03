import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

export const skillNames = [
  'chakra-shape-issue',
  'chakra-deliver-issue',
  'chakra-fix-bug',
  'chakra-systematic-debug',
  'chakra-verify-change',
  'chakra-github-delivery',
  'chakra-code-review',
  'chakra-writing-skills',
];

// Các hướng dẫn từng bị bỏ sót trong thực tế; giữ lại để lần sửa skill sau không vô tình xóa.
const requiredGuidance = {
  'chakra-deliver-issue': ['hành vi đã gộp', 'Dấu hiệu dừng'],
  'chakra-github-delivery': ['Nhận feedback review', 'Xác minh feedback'],
  'chakra-verify-change': ['320/390/1280', 'bảo mật/quyền riêng tư', 'Dấu hiệu dừng'],
};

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
      for (const phrase of requiredGuidance[file.split('/').at(-2)] ?? []) {
        if (!content.includes(phrase)) {
          errors.push(`${file}: thiếu hướng dẫn bắt buộc "${phrase}".`);
        }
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

  // Mọi thư mục skill phải được khai báo để kiểm tra lệnh OpenCode và tài liệu tương ứng.
  const declared = new Set(skillNames);
  for (const entry of readdirSync(resolve(root, '.agents/skills'), { withFileTypes: true })) {
    if (!entry.isDirectory() || !existsSync(resolve(root, '.agents/skills', entry.name, 'SKILL.md'))) continue;
    if (!declared.has(entry.name)) {
      errors.push(`.agents/skills/${entry.name}: skill chưa khai báo trong skillNames (scripts/check-agent-workflow.mjs).`);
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

  // Cấu hình harness của Claude Code và OpenCode phải khớp nhau để mọi agent có cùng quy tắc.
  const readJson = (file, filter) => JSON.parse(execFileSync('jq', ['-c', filter, resolve(root, file)], { encoding: 'utf8' }));
  const claude = readJson('.claude/settings.json', '{permissions, plugins: (.enabledPlugins // {} | keys)}');
  const opencode = readJson('opencode.json', '{instructions, permission, plugin}');
  const rules = readdirSync(resolve(root, '.claude/rules')).filter((file) => file.endsWith('.md')).map((file) => `.claude/rules/${file}`);
  for (const file of ['AGENTS.md', ...rules]) {
    if (!opencode.instructions?.includes(file)) errors.push(`opencode.json: instructions thiếu ${file}.`);
  }
  const toolMap = { Bash: 'bash', Read: 'read', Edit: 'edit', Write: 'edit' };
  for (const action of ['ask', 'deny']) {
    for (const rule of claude.permissions?.[action] ?? []) {
      const [, tool, pattern] = rule.match(/^(\w+)\((.+)\)$/) ?? [];
      const key = toolMap[tool];
      if (!key) {
        errors.push(`.claude/settings.json: chưa có ánh xạ sang OpenCode cho ${rule}.`);
      } else if (opencode.permission?.[key]?.[pattern] !== action) {
        errors.push(`opencode.json: permission.${key}["${pattern}"] phải là "${action}" như ${rule} của Claude.`);
      }
    }
  }
  const hasSafetyNet = (names) => (names ?? []).some((name) => name.startsWith('cc-safety-net@'));
  if (!hasSafetyNet(claude.plugins) || !hasSafetyNet(opencode.plugin)) {
    errors.push('cc-safety-net: phải bật ở cả .claude/settings.json (enabledPlugins) và opencode.json (plugin).');
  }
  for (const file of ['.claude/hooks/lint-file.sh', '.opencode/plugins/chakra-lint.js']) {
    const path = resolve(root, file);
    if (!existsSync(path) || !readFileSync(path, 'utf8').includes('scripts/agent-hooks/lint-file.sh')) {
      errors.push(`${file}: phải tồn tại và gọi script lint dùng chung scripts/agent-hooks/lint-file.sh.`);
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
      console.log(`Đạt: khai báo ${skillNames.length} skill, hướng dẫn bắt buộc, liên kết file, tên script, symlink skill, lệnh OpenCode và cấu hình khớp giữa Claude/OpenCode.`);
    }
  } catch (error) {
    console.error(`Không kiểm tra được quy trình: ${error.message}`);
    process.exitCode = 1;
  }
}
