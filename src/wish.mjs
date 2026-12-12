import fs from 'node:fs/promises';
import {runDesign,readState}from './agent.mjs';
const [command,...args]=process.argv.slice(2);const opts={};
for(let i=0;i<args.length;i+=2){if(!['--project','--text','--spec','--patch'].includes(args[i])||args[i+1]===undefined||opts[args[i]])throw new Error('参数无效');opts[args[i]]=args[i+1];}
try{
  if(command==='--help'||!command)console.log('Wish EDA\nnode src/wish.mjs request --project out/my-board --text "5V、5mA红色LED板，40×30mm"\nnode src/wish.mjs build --project out/my-board --spec examples/circuits/led.json\nnode src/wish.mjs change --project out/my-board --patch examples/change.json\nnode src/wish.mjs inspect --project out/my-board');
  else{if(!opts['--project'])throw new Error('缺少 --project');let result;
    if(command==='inspect')result=await readState(opts['--project']);
    else if(command==='request'){if(!opts['--text'])throw new Error('缺少 --text');result=await runDesign(opts['--project'],undefined,{text:opts['--text']});}
    else if(['build','change'].includes(command)){const f=opts[command==='build'?'--spec':'--patch'];if(!f)throw new Error('缺少需求文件');result=await runDesign(opts['--project'],JSON.parse(await fs.readFile(f,'utf8')));}
    else throw new Error('不支持的命令');console.log(JSON.stringify(result,null,2));}
}catch(e){console.error('错误: '+e.message);process.exitCode=1;}
