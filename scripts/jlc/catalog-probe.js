const libraryUuid = await eda.lib_LibrariesList.getSystemLibraryUuid();
const out = { libraryUuid, exact: {} };
for (const supplierId of ['C21190', 'C25804', 'C2286']) out.exact[supplierId] = await eda.lib_Device.searchByProperties({ supplierId }, undefined, undefined, undefined, 2, 1);
out.connectors = (await eda.lib_Device.search('HDR-M-2.54_1x2', undefined, undefined, undefined, 5, 1));
return out;
