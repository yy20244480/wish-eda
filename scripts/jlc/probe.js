return {
  client: eda.sys_Environment.isClient(),
  version: eda.sys_Environment.getEditorCurrentVersion(),
  halfOffline: eda.sys_Environment.isHalfOfflineMode(),
  projectRoots: await eda.sys_FileSystem.getProjectsPaths(),
  sourceAvailable: typeof eda.sch_SourcePrimitiveComponent?.add === 'function'
};
