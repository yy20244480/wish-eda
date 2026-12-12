const results = await eda.lib_Device.search('0603', undefined, undefined, undefined, 5, 1);
if (!Array.isArray(results)) throw new Error('器件搜索未返回列表');
return results;
