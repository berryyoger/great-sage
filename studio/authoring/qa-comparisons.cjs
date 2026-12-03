const assert = require('node:assert/strict');

async function checkComparisonFrames(page) {
  const result = await page.evaluate(async () => {
    const {mountStage} = await import('/stage.js');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.style.cssText = 'position:fixed;inset:0;width:100vw;height:90vh;pointer-events:none';
    document.body.append(svg);
    const stage = mountStage(svg);
    try {
      const chart = {type:'quantity',unit:'°C',cueCount:2,shots:[{index:0},{index:2}],entries:[
        {label:'밤',value:-3},{label:'이른 아침',value:0},{label:'한낮',value:7},
      ]};
      const views = [];
      for (const progress of [.08,.36,.72]) {
        stage.show(chart,progress,progress,progress < .5 ? 0 : 1);
        const chartGroup = svg.querySelector('[data-quantity-view]');
        views.push(chartGroup.dataset.quantityView);
        const selected = chartGroup.querySelector('[data-measurement][display="inline"],[data-quantity][display="inline"]');
        if (!selected) throw Error('Missing visual material for the current measurement');
      }
      stage.show(chart,1,1,1);
      const bars = [...svg.querySelectorAll('[data-entry] rect')].map(rect=>({
        x:Number(rect.getAttribute('x')), width:Number(rect.getAttribute('width')),
      }));
      const active = Number(svg.querySelector('[data-quantity]').dataset.active);
      const terms = {type:'contrast',cueCount:2,shots:[{index:0},{index:1}],entries:[
        {label:'직유',example:'눈처럼 하얗다.'},{label:'은유',example:'시간은 금이다.'},
      ]};
      stage.show(terms,1,1,1);
      const rows = [...svg.querySelectorAll('[data-excerpt]')];
      const box = svg.getBoundingClientRect();
      const fits = [...svg.querySelectorAll('text')].every(text => {
        const rect=text.getBoundingClientRect();
        return rect.width > 0 && rect.left >= box.left-1 && rect.right <= box.right+1 &&
          rect.top >= box.top-1 && rect.bottom <= box.bottom+1;
      });
      return {views, bars, active, fits, rows:rows.map(row=>[row.textContent,row.getAttribute('opacity')])};
    } finally {stage.destroy();svg.remove();}
  });
  const [negative, zero, positive] = result.bars;
  assert.deepEqual(result.views,['reading','scale','comparison']);
  assert.equal(result.active,2);
  assert.equal(zero.width,0);
  assert.equal(zero.x,positive.x);
  assert.ok(Math.abs(negative.x + negative.width - zero.x)<1e-7);
  assert.ok(Math.abs(negative.width/positive.width-3/7)<1e-7);
  assert.ok(result.fits);
  assert.match(result.rows[0][0],/직유눈처럼 하얗다/);
  assert.match(result.rows[1][0],/은유시간은 금이다/);
  assert.ok(Number(result.rows[1][1])>Number(result.rows[0][1]));
}

module.exports={checkComparisonFrames};
