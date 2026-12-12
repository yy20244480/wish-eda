if (!eda.sys_Environment.isHalfOfflineMode()) throw new Error('需要半离线模式，本脚本不创建云端工程');
const suffix = Date.now();
const friendlyName=__CLI__.args?.friendlyName||'Wish EDA 联调 '+suffix;
if(typeof friendlyName!=='string'||!/^[-A-Za-z0-9_\u4e00-\u9fff ]{1,100}$/.test(friendlyName))throw new Error('工程名称含无效字符');
const projectId = await eda.dmt_Project.createProject(friendlyName, 'wish-eda-' + suffix, undefined, undefined, 'Wish EDA：通过模型与确定性执行器创建的本地硬件工程');
if (!projectId) throw new Error('创建工程未返回 UUID');
let opened=false;const openDeadline=Date.now()+10000;
do{opened=await eda.dmt_Project.openProject(projectId);if(opened)break;await new Promise(resolve=>setTimeout(resolve,250));}while(Date.now()<openDeadline);
if (!opened) throw new Error('打开新工程失败: ' + projectId);
if (!await eda.dmt_Project.waitForReady(projectId, 15000)) throw new Error('新工程未就绪: ' + projectId);
// 4.1.93 initializes default documents asynchronously, despite createProject's help text.
// Poll the actual document tree; do not create a second default board while it loads.
const deadline = Date.now() + 15000;
let info, boards;
while (Date.now() < deadline) {
  info = await eda.dmt_Project.getCurrentProjectInfo();
  boards = (info.data || []).filter(item => item.itemType === 'Board');
  if (boards.length === 1 && boards[0].schematic?.page?.length && boards[0].pcb?.uuid) break;
  if (boards.length > 1) throw new Error('出现重复板子，停止写入: ' + projectId);
  await new Promise(resolve => setTimeout(resolve, 250));
}
if (boards?.length !== 1 || !boards[0].schematic?.page?.length || !boards[0].pcb?.uuid) throw new Error('默认文档未就绪: ' + projectId);
return { projectId, board: boards[0], project: info };
