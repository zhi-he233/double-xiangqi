// Start `pnpm dev` first, then run `node scripts/smoke-online.mjs`.
import { chromium } from 'playwright-core';

const browser=await chromium.launch({executablePath:process.env.EDGE_PATH||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',headless:true});
const contexts=[];
try {
  const proxy=process.env.XIANGQI_PROXY ? {server:process.env.XIANGQI_PROXY} : undefined;
  const hostContext=await browser.newContext({proxy});const guestContext=await browser.newContext({proxy});contexts.push(hostContext,guestContext);
  const host=await hostContext.newPage();const guest=await guestContext.newPage();
  const errors=[];for(const page of [host,guest])page.on('pageerror',error=>errors.push(error.message));
  await host.goto(process.env.XIANGQI_BASE_URL||'http://127.0.0.1:5173/');
  if(await host.getByText('Enter site',{exact:true}).isVisible())await host.getByText('Enter site',{exact:true}).click();
  await host.getByLabel('昵称').fill('房主');
  await host.getByRole('button',{name:'创建房间'}).click();
  await host.getByRole('button',{name:'开始对局'}).waitFor();
  await host.waitForURL(/\/room\/[A-Z2-9]{6}$/);
  await guest.goto(host.url());
  if(await guest.getByText('Enter site',{exact:true}).isVisible())await guest.getByText('Enter site',{exact:true}).click();
  await guest.getByLabel('昵称').fill('棋友');
  await guest.getByRole('button',{name:'加入房间'}).click();
  await host.getByText('棋友 · 在线').waitFor();
  await host.getByRole('button',{name:'开始对局'}).click();
  await guest.getByText('轮到南方').waitFor();
  await host.getByRole('button',{name:'南方马，2,10'}).click();
  await host.getByRole('button',{name:'落点 1,8'}).click();
  await guest.getByText('轮到北方').waitFor();
  await guest.reload();
  await guest.getByText('轮到北方').waitFor();
  await guest.getByRole('button',{name:'提议和棋'}).click();
  await host.getByText('有玩家提议和棋').waitFor();
  await host.getByRole('button',{name:'同意'}).click();
  await host.getByText('本局和棋').waitFor();
  await guest.getByText('本局和棋').waitFor();
  if(errors.length)throw new Error(errors.join('\n'));
  console.log('Online smoke test passed: create, join, start, move, reload/reconnect, and draw.');
} finally {for(const context of contexts)await context.close();await browser.close()}
