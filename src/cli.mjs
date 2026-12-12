import path from 'node:path';
import { init, change, load, readJson, json } from './workflow.mjs';
import { interpret } from './model.mjs';
import { check, exportManufacturing } from './verify.mjs';

const help = `Wish EDA v0.1 — 红色 LED 指示板工作流
  node src/cli.mjs init --project out/led --spec examples/led.json
  node src/cli.mjs change --project out/led --patch examples/change.json
  node src/cli.mjs request --project out/led --text "改成 3.3V，保持板框不变"
  node src/cli.mjs inspect --project out/led
  node src/cli.mjs check --project out/led
  node src/cli.mjs export --project out/led
request 自动依据 state.json 是否存在选择创建/变更，需要配置模型环境变量。
check 在 KiCad 缺失或检查未通过时以退出码 2 结束。`;
async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === '--help') return console.log(help);
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    if (!['--project', '--spec', '--patch', '--text'].includes(args[i]) || args[i + 1] === undefined || args[i] in options) throw new Error('参数无效或重复；使用 --help 查看用法');
    options[args[i]] = args[i + 1];
  }
  if (!options['--project']) throw new Error('缺少 --project');
  const root = path.resolve(options['--project']);
  let result;
  switch (command) {
    case 'init': if (!options['--spec']) throw new Error('缺少 --spec'); result = await init(root, await readJson(options['--spec'])); break;
    case 'change': if (!options['--patch']) throw new Error('缺少 --patch'); result = await change(root, await readJson(options['--patch'])); break;
    case 'request': {
      if (!options['--text']) throw new Error('缺少 --text');
      let current;
      try { current = await load(root); } catch (e) { if (e.code !== 'ENOENT' || !String(e.path).endsWith('state.json')) throw e; }
      const proposal = await interpret(options['--text'], current);
      result = current ? await change(root, proposal.value, proposal.source, current.revision) : await init(root, proposal.value, proposal.source);
      break;
    }
    case 'inspect': result = await load(root); break;
    case 'check': result = await check(root); if (result.status !== 'passed') process.exitCode = 2; break;
    case 'export': result = await exportManufacturing(root); break;
    default: throw new Error('未知命令；使用 --help 查看用法');
  }
  console.log(json(result));
}
main().catch(e => { console.error(`错误: ${e.message}`); process.exitCode = 1; });
