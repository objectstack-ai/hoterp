const dlg=()=>page.getByRole('dialog').last();
const newRec=async(o)=>{ await go(o); const b=page.locator('button:visible').filter({hasText:/^\s*New/}).or(page.getByRole('button',{name:/^New/})); await b.first().click(); await dlg().waitFor(); await wait(1500); return dlg(); };
const gridCols=async(d)=>(await d.getByRole('table').last().getByRole('columnheader').allInnerTexts()).map(x=>x.replace(/\s*\*?\s*$/,'').trim());
const addLine=async(d)=>{ await d.getByRole('button',{name:'Add line'}).last().click(); await wait(400); };
const cell=async(d,i,col)=>{ const cs=await gridCols(d); const k=cs.indexOf(col); if(k<0) throw new Error('no column '+col+' in '+cs.join('|')); return d.getByRole('table').last().locator('tbody').first().getByRole('row').nth(i).getByRole('cell').nth(k); };
const typeIn=async(d,i,col,text)=>{ const c=(await cell(d,i,col)).locator('input,textarea').first(); await c.click(); await page.keyboard.press('Control+a'); await page.keyboard.press('Delete'); for(const ch of text) await page.keyboard.type(ch,{delay:35}); await wait(80); return c; };
const pickCell=async(d,i,col,text)=>{ const c=await cell(d,i,col); await c.getByRole('button').first().click(); await wait(400); await page.keyboard.type(text); await wait(900); await page.getByRole('option').filter({hasText:text}).first().click(); await wait(500); };

const setUnit=async(d,i,code)=>{ const c=await cell(d,i,'Unit'); if(await c.locator('input').count()) return typeIn(d,i,'Unit',code); await c.getByRole('button').first().click(); await wait(500); await page.keyboard.type(code); await wait(700); await page.getByRole('option').filter({hasText:code}).first().click(); await wait(400); };
