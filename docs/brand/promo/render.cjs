const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch();
  const specs = [
    { out: 'small-promo-tile-440x280.png', w: 440, h: 280, vars: '--icon:120px;--gap:24px;--pad:30px;--title:30px;--sub:17px;--pgap:12px' },
    { out: 'marquee-promo-tile-1400x560.png', w: 1400, h: 560, vars: '--icon:300px;--gap:72px;--pad:130px;--title:84px;--sub:42px;--pgap:28px' },
  ];
  for (const s of specs) {
    const p = await b.newPage({ viewport: { width: s.w, height: s.h }, deviceScaleFactor: 1 });
    await p.goto('file://' + __dirname + '/tile.html');
    await p.evaluate(([w, h, v]) => { document.body.setAttribute('style', `--w:${w}px;--h:${h}px;${v}`); }, [s.w, s.h, s.vars]);
    await p.evaluate(() => document.fonts.ready);
    await p.screenshot({ path: __dirname + '/' + s.out });
  }
  await b.close();
})();
