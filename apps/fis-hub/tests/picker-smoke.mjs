import { createServer } from 'vite';
import puppeteer from 'puppeteer';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const server = await createServer({
  server:{host:'127.0.0.1',port:0,open:false},
  plugins:[{
    name:'picker-fixture',
    resolveId(id){ if(id==='/picker-entry.js') return id; },
    load(id){ if(id==='/picker-entry.js') return `
      import React from 'react';
      import { createRoot } from 'react-dom/client';
      import { LangContext } from '/src/i18n/langCore.js';
      import Picker from '/src/components/modals/FundCatalogPickerModal.jsx';
      import Advisory from '/src/components/AdvisoryView.jsx';
      import Catalog from '/src/components/FundQuantView.jsx';
      import Create from '/src/components/modals/CreatePortfolioModal.jsx';
      import Lab from '/src/components/StrategyLabView.jsx';
      import { useStrategyLab } from '/src/hooks/useStrategyLab.js';
      import '/src/index.css';
      import '/src/App.css';
      const h = React.createElement;
      const funds = Array.from({length:101},(_,i)=>({
        slug:'f'+i,code:'F'+i,name:'环球基金 '+i,isin:'ISIN'+i,currency:i%2?'USD':'HKD',
        asset_class:'股票',manager:'Manager '+i,quant_score:101-i,fee_pct:i%2?0.18:1.2,
        ilas_platform:'非投连险-国际股票',quant_grade:'A',vol_3y:0.15,ret_3y_ann:0.06,sharpe_3y:0.8
      }));
      function Demo(){
        const [open,setOpen]=React.useState(true);
        const [pf,setNewPf]=React.useState({name:'Test',date:'2026-12-14',budget:10000,base_currency:'USD',allocations:[]});
        const lab=useStrategyLab({activeTab:'lab'});
        const view=location.hash;
        const lang={lang:'zh',t:key=>key};
        if(view==='#advisory')return h(LangContext.Provider,{value:lang},h(Advisory));
        if(view==='#funds')return h(LangContext.Provider,{value:lang},h(Catalog,{funds,compareSlugs:[]}));
        if(view==='#portfolio')return h(LangContext.Provider,{value:lang},h(Create,{showModal:true,newPf:pf,setNewPf,quantFunds:funds,totalWeight:0}));
        if(view==='#lab')return h(LangContext.Provider,{value:lang},h(Lab,{...lab,quantFunds:funds}));
        return h(LangContext.Provider,{value:lang},
          h('button',{id:'launch',onClick:()=>setOpen(true)},'Open'),
          h(Picker,{open,funds,existingIds:['ISIN0'],onClose:()=>setOpen(false),onConfirm:ids=>document.title=ids.join(',')}));
      }
      createRoot(document.querySelector('#root')).render(h(Demo));
    `; },
    transformIndexHtml: { order:'pre', handler: () => '<html><head><meta charset="utf-8"><link rel="icon" href="data:,"></head><body><div id="root"></div><script type="module" src="/picker-entry.js"></script></body></html>' }
  }]
});
let browser;
try {
  await server.listen();
  browser = await puppeteer.launch({headless:true,executablePath:process.env.CHROME_PATH || undefined});
  for(const [width,height] of [[1440,900],[390,844]]) {
    const p=await browser.newPage();
    const errors=[];
    p.on('console',m=>{if(m.type()==='error')console.error(m.text())});
    p.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
    await p.setViewport({width,height});
    await p.goto(server.resolvedUrls.local[0]+'picker-check');
    await p.waitForSelector('.fp-item',{timeout:4500});
    assert(await p.$eval('.fp-item input',el=>el.disabled));
    await p.click('.fp-item:nth-child(2)');
    for(let i=0;i<3;i++)await p.click('.fund-picker nav button:last-child');
    await p.click('.fp-item:last-child');
    await p.click('.fp-search button');
    await p.select('select[aria-label="费率上限"]','0.2');
    assert.match(await p.$eval('.fund-picker nav',el=>el.innerText),/匹配 50/);
    await p.click('.fp-search input');
    await p.keyboard.type('F99');
    assert.equal(await p.$$eval('.fp-item',els=>els.length),1);
    for(let i=0;i<5;i++)await p.keyboard.press('Backspace');
    assert(await p.$eval('dialog',el=>el.open && el.scrollWidth <= el.clientWidth+1));
    assert(await p.$eval('.fp-results',el=>el.clientHeight>115 && el.scrollWidth<=el.clientWidth+1));
    await p.screenshot({path:join(tmpdir(),'fis-picker-'+width+'.png')});
    await p.click('.fund-picker footer button:first-child');
    assert.equal(await p.$$eval('.fp-item',els=>els.length),2);
    await p.click('.fp-add');
    assert.equal(await p.title(),'F1,F100');
    await p.click('#launch');
    await p.click('.fp-item:nth-child(2)');
    await p.keyboard.press('Escape');
    await p.waitForSelector('dialog',{hidden:true});
    await p.click('#launch');
    assert(await p.$eval('.fp-add',el=>el.disabled));
    for (const name of ['funds','portfolio','lab']) {
      await p.goto(server.resolvedUrls.local[0]+'picker-check?view='+name+'#'+name);
      if (name!=='funds') {
        await p.waitForFunction(()=>[...document.querySelectorAll('button')].some(b=>b.textContent.includes('基金库选基')),{timeout:5000});
        await p.evaluate(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes('基金库选基')).click());
      }
      const input=name==='funds'?'input[placeholder*="ISIN"]':'.fp-search input';
      await p.waitForSelector(input,{timeout:5000});
      await p.click(input);
      await p.keyboard.type('F99');
      for(let i=0;i<6;i++)await p.keyboard.press('Backspace');
      assert(await p.$eval(input,el=>el.value==='' && document.activeElement===el));
      assert(p.url().endsWith('#'+name));
      if(name!=='funds'){
        await p.click('.fp-item:nth-child(2)');
        await p.click('.fp-add');
        assert(await p.evaluate(()=>[...document.querySelectorAll('input')].some(el=>el.value==='F1') || document.body.innerText.includes('F1')));
      }
    }
    await p.setRequestInterception(true);
    let submitted;
    p.on('request',req=>{
      if(!req.url().includes('/api/quant/recommend'))return req.continue();
      submitted=JSON.parse(req.postData());
      return req.respond({status:200,contentType:'application/json',body:JSON.stringify({
        normalized_profile:submitted,target_envelope:{risk_score:50},custom_fund_baskets:[],
        existing_portfolio_matches:[],classic_template_matches:[]
      })});
    });
    await p.goto(server.resolvedUrls.local[0]+'picker-check?view=advisory#advisory');
    await p.waitForSelector('input[placeholder="实际金额或演示金额"]',{timeout:5000});
    await p.type('input[placeholder="实际金额或演示金额"]','2000');
    await p.evaluate(()=>document.querySelector('form button[type=submit]').click());
    await p.waitForFunction(()=>document.body.innerText.includes('尚未确认客户适配性'),{timeout:5000});
    assert.equal(submitted.initial_capital,2000);
    assert.equal(submitted.age,null);
    assert.equal(submitted.preliminary,true);
    assert.deepEqual(errors,[]);
    console.log('Passed',width);
    await p.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
