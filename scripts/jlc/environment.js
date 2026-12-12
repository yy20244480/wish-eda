return {
  client: eda.sys_Environment.isClient(),
  version: eda.sys_Environment.getEditorCurrentVersion(),
  halfOffline: eda.sys_Environment.isHalfOfflineMode(),
  sourceAvailable: typeof eda.sch_SourcePrimitiveComponent?.add === 'function'
};
