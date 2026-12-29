/* 测试共用：启动系统 Chrome / Edge。默认真 GPU，RG_SOFT=1 时用软件渲染。 */
'use strict';
const { chromium } = require('playwright-core');
exports.launch = extra => chromium.launch({
  channel: process.env.RG_CHANNEL || 'chrome',
  args: (process.env.RG_SOFT ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--enable-gpu', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : [])]).concat('--autoplay-policy=user-gesture-required', extra || [])
});
