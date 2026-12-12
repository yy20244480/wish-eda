const args = __CLI__.args;
// open returns a session before the editor has selected its project. In 4.1.93,
// waitForReady() returns false immediately during that interval; poll identity first.
let project, boards;
const deadline = Date.now() + 15000;
while (Date.now() < deadline) {
  project = await eda.dmt_Project.getCurrentProjectInfo();
  boards = (project?.data || []).filter(item => item.itemType === 'Board');
  if (project?.uuid && (!args.projectFriendlyName || project.friendlyName === args.projectFriendlyName) && boards.length === 1 && boards[0].schematic?.page?.length && boards[0].pcb?.uuid) break;
  await new Promise(resolve => setTimeout(resolve, 250));
}
if (!project?.uuid || !await eda.dmt_Project.waitForReady(project.uuid, 10000)) throw new Error('重开后的工程未就绪');
project = await eda.dmt_Project.getCurrentProjectInfo();
if (!project || (args.projectId && project.uuid !== args.projectId) || (args.projectFriendlyName && project.friendlyName !== args.projectFriendlyName)) throw new Error('工程已切换，停止检查');
boards = project.data.filter(item => item.itemType === 'Board');
if (boards.length !== 1) throw new Error('工程不是单板结构');
const identity = { projectId: project.uuid, schematicName: boards[0].schematic.name, pageName: boards[0].schematic.page[0].name };
const component = await eda.sch_SourcePrimitiveComponent.get({ ...identity, designator: 'R_LED' });
if (!component.ok || component.value.x !== 500 || component.value.y !== 400) throw new Error('回读器件或位置验证失败');
const tab = await eda.dmt_EditorControl.openDocument(boards[0].schematic.page[0].uuid);
if (!tab || !await eda.dmt_EditorControl.waitForDocumentReady(tab, 15000)) throw new Error('图页未就绪');
const violations = await eda.sch_Drc.check(true, false, true);
if (!Array.isArray(violations)) throw new Error('原理图检查未返回明细数组');
const png = await eda.sch_ManufactureData.getPngFile('wish-eda-integration', { width: 1400 });
if (!png?.size) throw new Error('未生成截图');
const b64 = await new Promise((resolve, reject) => {
  const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = () => reject(new Error('截图读取失败')); reader.readAsDataURL(png);
});
return { projectId: project.uuid, component: component.value, schematic_check: { executed: true, passed: violations.length === 0, violations }, screenshot: { name: png.name, type: png.type, size: png.size, b64 }, circuit_complete: false, pcb_complete: false };
