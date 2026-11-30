// 用本机已经登录的命令行工具来跑模型，走的是你的订阅额度，不需要 API 密钥。
// 现在支持 Claude Code 的无界面模式（claude -p）。前提是这台机器上装了它并且登录过。
import { spawn } from 'node:child_process';
import { z } from 'zod';
import { LlmError, validate } from './index.js';

export function run(cmd, args, input, timeoutMs, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['pipe', 'pipe', 'pipe'], ...options });
    let out = '';
    let err = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new LlmError('命令行工具超时没有返回')); }, timeoutMs);
    child.stdout.on('data', (c) => { out += c; if (out.length > 4 * 1024 * 1024) child.kill('SIGKILL'); });
    child.stderr.on('data', (c) => { err = (err + c).slice(-2000); });
    child.stdin.on('error', () => {});
    child.on('error', (e) => { clearTimeout(timer); reject(new LlmError(e.code === 'ENOENT' ? `找不到命令 ${cmd}。先安装并登录，或者填它的完整路径` : `命令行工具启动失败：${e.message}`)); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out, err }); });
    child.stdin.end(input);
  });
}

export function createCliLlm(config, { runImpl = run } = {}) {
  const cmd = config.llm.cliCommand || 'claude';
  return {
    name: 'cli',
    live: true,
    async json({ step, model, system, shared = '', user, schema, jsonSchema: remoteSchema }) {
      // 命令行工具不认结构定义里的 $schema 声明，带着会被整个拒掉。
      const { $schema: _drop, ...jsonSchema } = schema ? z.toJSONSchema(schema) : remoteSchema;
      const args = ['-p', '--output-format', 'json', '--tools', '', '--system-prompt', system, '--json-schema', JSON.stringify(jsonSchema)];
      if (model) args.push('--model', model);
      const { code, out, err } = await runImpl(cmd, args, [shared, user].filter(Boolean).join('\n\n'), 15 * 60 * 1000);
      if (code !== 0) {
        if (/not logged in/i.test(out + err)) throw new LlmError('命令行工具还没登录。在终端里运行它并登录一次');
        throw new LlmError('订阅工具调用失败，请检查登录状态和剩余额度');
      }
      let res;
      try {
        res = JSON.parse(out);
      } catch {
        throw new LlmError(`命令行工具没有返回可读的结果（退出码 ${code}）`);
      }
      if (res.is_error) {
        const msg = String(res.result || '').slice(0, 160);
        throw new LlmError(/not logged in/i.test(msg) ? '命令行工具还没登录。在终端里运行它并登录一次' : '命令行工具调用失败，请检查登录状态、模型权限和额度');
      }
      let raw = res.structured_output;
      if (raw === undefined) {
        const text = String(res.result || '');
        const a = text.indexOf('{');
        const b = text.lastIndexOf('}');
        try {
          raw = JSON.parse(text.slice(a, b + 1));
        } catch {
          throw new LlmError(`命令行工具返回的不是 JSON（${step}）`);
        }
      }
      const u = res.usage || {};
      return { data: schema ? validate(schema, raw, step) : raw, usage: { input: u.input_tokens ?? 0, output: u.output_tokens ?? 0, cacheRead: u.cache_read_input_tokens ?? 0, cacheWrite: 0 }, model: model || cmd };
    },
  };
}
