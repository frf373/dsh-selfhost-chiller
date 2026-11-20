window.__ModuleLoader__.load({id:"dsh-selfhost-chiller",factory:function(require){var module={exports:{}};var exports=module.exports;
"use strict";
// dsh-selfhost-chiller client 半侧 —— 骨架期最小可加载实现（面板 UI 留待后续会话）。
// 形状取证自本机实包（pet-probe/lib/client.js ← school-workbench-dsh/lib/client.js）：
// banner = window.__ModuleLoader__.load({id:"<npm包名>",factory:function(require){...}})，
// footer = ;return module.exports;}});  导出 name/apply 让宿主加载器拿到合法模块即可。
module.exports = {
  name: 'selfhost-chiller',
  inject: [],
  apply: function () {
    // 有意留空：骨架期无渲染层行为。后续在此接
    // slots.inject('sidebar.panellist', …) 或 better-sidebar registerTab 开面板。
  },
};
;return module.exports;}});
