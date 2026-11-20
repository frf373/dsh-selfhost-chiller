// dsh-selfhost-chiller —— 自部署冷静器（Host 半侧，CJS，零构建手写）
//
// 定位一句话：盘点全部 DSH 会话的时长与速度，折算自部署运行时长与回本周期，
// 在上硬件之前先把你制冷。
//
// 本文件目前是**骨架**：只保证「装得上、加载不炸、能探到活口」，业务逻辑留待后续会话。
// 纪律（承 pet-probe 先例）：任何一步失败只记进内存 errors 并把结论写进诊断路由响应，
// 绝不向宿主抛异常 —— 一个观测插件不能把宿主搞崩。
'use strict';

var PLUGIN_ID = 'selfhost-chiller';
var ROUTE_PREFIX = '/selfhost-chiller';

// 模块级单例：宿主热重载/重复 apply 时旧定时器先清，不叠、不漏
var state = {
  errors: [],
  startedAt: null,
  applyCount: 0,
  timer: null,
  lastScanAt: null,
  lastScanResult: null,
};

var SCAN_INTERVAL_MS = 60000; // 骨架期：每 60s 做一次空转心跳，后续替换为真实盘点

function recordError(step, err) {
  var entry = {
    step: String(step),
    message: err && err.message ? String(err.message) : String(err),
    at: new Date().toISOString(),
  };
  if (state.errors.length < 50) state.errors.push(entry);
  try {
    console.warn('[selfhost-chiller]', entry.step + ':', entry.message);
  } catch (_e) {
    /* 连 console 都不许炸 */
  }
  return entry;
}

function nowIso() {
  try {
    return new Date().toISOString();
  } catch (_e) {
    return null;
  }
}

function dispose() {
  try {
    if (state.timer) {
      clearInterval(state.timer);
      state.timer = null;
    }
  } catch (e) {
    recordError('dispose.clearInterval', e);
  }
}

// 骨架期的「盘点」：只报告自己活着。真实实现将读
// ctx.sessionQuery.listSessions() / ctx.tokenMeter.measure() / SessionStore 的 sessionStats 投影。
function scanOnce() {
  state.lastScanAt = nowIso();
  state.lastScanResult = { ok: true, implemented: false, reason: 'skeleton' };
  return state.lastScanResult;
}

// 诊断快照：/selfhost-chiller/ping 的响应体。每个读数独立 try/catch。
function snapshot() {
  var snap = {
    ok: true,
    plugin: PLUGIN_ID,
    version: '0.0.1',
    skeleton: true,
    startedAt: state.startedAt,
    applyCount: state.applyCount,
    processType: process.type || null,
    electronVersion: (process.versions && process.versions.electron) || null,
    nodeVersion: (process.versions && process.versions.node) || null,
    lastScanAt: state.lastScanAt,
    lastScanResult: state.lastScanResult,
    errors: state.errors.slice(),
  };
  return snap;
}

exports.name = PLUGIN_ID;
exports.inject = ['webServer'];
exports.apply = function apply(ctx) {
  state.applyCount += 1;
  state.startedAt = state.startedAt || nowIso();

  // 重复 apply：先清旧定时器，避免叠心跳
  dispose();

  // 1) 诊断路由：GET /selfhost-chiller/ping
  //    注意：宿主 webServer 对**外部** HTTP 一律 403（渲染层密钥头），
  //    这个路由只对宿主自身渲染层可达 —— 验收要用面板 iframe 或 CDP，不能 curl。
  try {
    var register =
      ctx && ctx.webServer && typeof ctx.webServer.register === 'function'
        ? ctx.webServer.register.bind(ctx.webServer)
        : null;
    if (register) {
      register({
        method: 'GET',
        path: ROUTE_PREFIX + '/ping',
        handler: function (req, res) {
          var body;
          try {
            body = JSON.stringify(snapshot());
          } catch (e) {
            recordError('ping.serialize', e);
            body = JSON.stringify({ ok: false, plugin: PLUGIN_ID, errors: state.errors.slice() });
          }
          try {
            res.writeHead(200, {
              'content-type': 'application/json; charset=utf-8',
              'cache-control': 'no-store',
            });
            res.end(body);
          } catch (e) {
            recordError('ping.write', e);
          }
        },
      });
    } else {
      recordError('register-route', new Error('ctx.webServer 不可用（inject=["webServer"] 未生效？）'));
    }
  } catch (e) {
    recordError('register-route', e);
  }

  // 2) 心跳占位：真实盘点接进来之前，先证明插件在自己的生命周期里能按时被唤醒
  try {
    scanOnce();
    state.timer = setInterval(function () {
      try {
        scanOnce();
      } catch (e) {
        recordError('scan-interval', e);
      }
    }, SCAN_INTERVAL_MS);
  } catch (e) {
    recordError('setInterval', e);
  }

  // 3) 卸载清理
  if (ctx && typeof ctx.effect === 'function') {
    try {
      ctx.effect(dispose);
    } catch (e) {
      recordError('effect', e);
    }
  }

  try {
    console.log('[selfhost-chiller] applied, process.type=' + (process.type || 'unknown'));
  } catch (_e2) {
    /* console 不存在也不炸 */
  }
};
