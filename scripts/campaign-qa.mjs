import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const base=process.env.QA_URL||'http://localhost:4187/';
fs.mkdirSync('test-results',{recursive:true});
const browser=await chromium.launch({
  ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'msedge'}),
  headless:true,args:['--enable-webgl','--ignore-gpu-blocklist','--enable-unsafe-swiftshader']
});
const errors=[],reports=[];
try{
  for(const phone of [false,true]){
    const label=phone?'phone':'desktop';
    const page=await browser.newPage({viewport:phone?{width:844,height:390}:{width:1280,height:720},isMobile:phone,hasTouch:phone});
    const press=async selector=>{
      const button=page.locator(selector);
      if(phone)await button.tap();else await button.click();
    };
    const objectives=async()=>{
      if(!await page.locator('#objective-body').isVisible())await press('[data-action=objectives-expand]');
      await page.locator('#objective-body').waitFor();
    };
    page.setDefaultTimeout(60000);
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>localStorage.setItem('crowns-settings',JSON.stringify({quality:'low',autoQuality:false,music:false,volume:0})));
    await page.addInitScript(()=>localStorage.setItem('crowns-progress',JSON.stringify({
      campaign1:{won:true,difficulty:'brutal',seconds:330,byDifficulty:{story:{seconds:330},brutal:{seconds:720}}}
    })));
    await page.goto(base,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.frontier?.view);
    await page.evaluate(()=>frontier.action('campaign'));
    if(phone){
      await page.setViewportSize({width:568,height:320});
      await page.evaluate(()=>document.fonts.ready.then(()=>true));
      const acts=page.locator('.atlas-acts');
      assert.ok(await acts.evaluate(el=>el.scrollWidth<=el.clientWidth),'all acts fit a small phone');
      await press('[data-atlas-act="act5"]');
      assert.equal(await page.locator('[data-atlas-act="act5"]').getAttribute('aria-pressed'),'true');
      await press('[data-atlas-act="all"]');
      await page.setViewportSize({width:844,height:390});
    }
    const selectChapter=id=>phone?page.locator('#atlas-chapter').selectOption(id):press(`[data-atlas-node="${id}"]`);
    await selectChapter('campaign1');
    await press('.atlas-records summary');
    assert.equal(await page.locator('.atlas-records[open] li').count(),4);
    assert.match(await page.locator('.atlas-records summary').textContent(),/5%/);
    await press('.atlas-records summary');
    assert.match(await page.locator('.brief-medal').textContent(),/Overall best 05:30/);
    assert.match(await page.locator('#atlas-difficulty option[value=brutal]').textContent(),/12:00/);
    await page.locator('#atlas-faction').selectOption('sun');
    await page.locator('#atlas-difficulty').selectOption('hard');
    await page.locator('#atlas-relic').selectOption('iron-vanguard');
    assert.match(await page.locator('.brief-relic-desc').textContent(),/12% maximum health/);
    await press('.atlas-chip[data-action=atlas-free-select]');
    await selectChapter('campaign2');
    assert.equal(await page.locator('#atlas-faction').inputValue(),'sun');
    assert.equal(await page.locator('#atlas-difficulty').inputValue(),'hard');
    assert.equal(await page.locator('#atlas-relic').inputValue(),'iron-vanguard');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.evaluate(()=>frontier.action('close'));
    // Keep the real worker, HUD and inputs. Limit expensive software GPU draws.
    await page.evaluate(async()=>{
      const view=frontier.view,draw=view.render.bind(view);
      let last=-Infinity;
      view.render=(...args)=>{if(performance.now()-last<1500)return;last=performance.now();return draw(...args);};
      await frontier.start({mode:'campaign2',seed:4302,difficulty:'story'});
    });
    console.log(label,'objectives');
    await objectives();
    await press('[data-action=quest-unit]');
    await page.waitForFunction(()=>frontier.selection.includes(frontier.sim.campaignState.cartId));
    await objectives();
    await press('#objective-body [data-action=journal]');
    await page.locator('.campaign-journal').waitFor();
    assert.match(await page.locator('.campaign-journal').textContent(),/eastern garrison/);
    const tip=page.locator('.journal-current details');
    assert.equal(await tip.locator('p').isVisible(),false);
    await press('.journal-current summary');
    await tip.locator('p').waitFor();
    assert.match(await tip.textContent(),/bridge/);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await press('.modal-close');
    await objectives();
    await press('[data-action=mission-goal]');
    await page.waitForFunction(()=>Math.abs(frontier.view.target.x-20)<.1);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    console.log(label,'escort');
    await page.evaluate(async()=>{
      const s=frontier.sim,cart=s.get(s.campaignState.cartId);
      s.guard(s.owned(0,'unit').filter(e=>['spearman','archer'].includes(e.type)).map(e=>e.id),cart.id);
      s.smartCommand([cart.id],null,20,-8);
      await frontier.fastForward(100);
    });
    await page.waitForFunction(()=>frontier.sim.campaignState.stage>=1&&frontier.sim.campaignCheckpoint);
    await page.screenshot({path:`test-results/campaign-escort-${label}.png`});
    console.log(label,'checkpoint');
    await page.evaluate(()=>frontier.fastForward(700));
    await page.waitForFunction(()=>frontier.sim.ended?.won===false);
    const checkpoint='#modal-root [data-action=checkpoint]';
    await page.locator(checkpoint).waitFor();
    await press('.retry-tip summary');
    assert.ok(await page.locator('.retry-tip p').isVisible());
    await press('[data-summary-tab="timeline"]');
    for(const metric of ['population','ages','gathered']){
      await press(`[data-summary-metric="${metric}"]`);
      assert.equal(await page.evaluate(()=>document.activeElement?.dataset?.summaryMetric),metric);
      assert.match(await page.locator('.timeline-legend').textContent(),/peak/);
    }
    await press('[data-summary-tab="overview"]');
    await page.locator(checkpoint).scrollIntoViewIfNeeded();
    const box=await page.locator(checkpoint).boundingBox();
    assert.ok(box&&box.y>=0&&box.y+box.height<=page.viewportSize().height+1);
    await press(checkpoint);
    await page.waitForFunction(()=>!frontier.sim.ended&&frontier.sim.get(frontier.sim.campaignState.cartId));
    await page.evaluate(()=>frontier.action('pause'));
    await press(checkpoint);
    await page.waitForFunction(()=>!frontier.paused&&!frontier.sim.ended);
    assert.equal(await page.evaluate(()=>frontier.save()),true);
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.frontier?.view);
    await page.evaluate(()=>frontier.action('saves'));
    await page.locator('.save-slot-card .holdings-map').first().waitFor();
    await press('#modal-root .modal-close');
    await press('#resume');
    await page.waitForFunction(()=>frontier.playing&&frontier.sim.campaignState?.stage>=1);
    reports.push({label,escort:true,journal:true,goalNavigation:true,charts:true,retryTip:true,savePreview:true,checkpointRecovery:true,saveResume:true});
    await page.close();
  }
  assert.deepEqual(errors,[]);
}finally{
  fs.writeFileSync('test-results/campaign-qa.json',JSON.stringify({reports,errors},null,2));
  await browser.close();
}
